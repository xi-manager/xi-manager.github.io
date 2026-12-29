import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, type Game } from '../api';
import { loadSeen, markSeen as storeSeen, saveSeen, unseenGames } from '../domain/seen';
import { useI18n } from '../i18n';

export const POLL_MS = 30_000;
export type NotifState = 'unsupported' | 'default' | 'granted' | 'denied';

interface WatchCtx {
  lastGames: Game[];
  unseen: Game[]; // played games whose report was not watched yet, newest first
  playedIds: Set<number>;
  version: number; // bumps when a game becomes "played" (screens reload their data)
  notif: NotifState;
  requestNotifications: () => Promise<void>;
  markSeen: (gameId: number) => void;
  pollNow: () => Promise<void>;
}

const Ctx = createContext<WatchCtx | null>(null);

const notifState = (): NotifState => (typeof Notification === 'undefined' ? 'unsupported' : (Notification.permission as NotifState));

/** Polls myLastGames + newGames every 30 s (and when the tab becomes visible). No push server exists. */
export function MatchWatchProvider({ teamId, enabled = true, children }: { teamId: number; /** false for an account without a team: no polling at all */ enabled?: boolean; children: ReactNode }) {
  const { t } = useI18n();
  const [lastGames, setLastGames] = useState<Game[]>([]);
  const [unseen, setUnseen] = useState<Game[]>([]);
  const [playedIds, setPlayedIds] = useState<Set<number>>(new Set());
  const [version, setVersion] = useState(0);
  const [notif, setNotif] = useState<NotifState>(notifState());
  const prevPlayed = useRef<Set<number> | null>(null);
  const prevUnseen = useRef<Set<number> | null>(null);
  const notifRef = useRef(notif);
  notifRef.current = notif;
  const tRef = useRef(t);
  tRef.current = t;

  const pollNow = useCallback(async () => {
    if (!enabled) return;
    const [lg, ng] = await Promise.allSettled([api.myLastGames(), api.newGames()]);
    if (lg.status === 'rejected' && ng.status === 'rejected') return; // keep previous state; try again next tick
    const last = lg.status === 'fulfilled' ? lg.value.games.filter((g) => g.played !== false) : [];
    const fresh = ng.status === 'fulfilled' ? (ng.value.gameList ?? []) : [];
    const byId = new Map<number, Game>();
    for (const g of [...last, ...fresh]) byId.set(g.gameId, g);
    const played = [...byId.values()].sort((a, b) => b.date.localeCompare(a.date));

    let seen = loadSeen(teamId);
    if (seen === null) {
      // First run for this team: everything already in myLastGames counts as seen (no banner flood);
      // games reported by newGames stay "new" so the banner shows once.
      const freshIds = new Set(fresh.map((g) => g.gameId));
      seen = new Set(last.map((g) => g.gameId).filter((id) => !freshIds.has(id)));
      saveSeen(teamId, seen);
    }
    const nowUnseen = unseenGames(played, seen);
    const ids = new Set(played.map((g) => g.gameId));

    if (prevPlayed.current && [...ids].some((id) => !prevPlayed.current!.has(id))) setVersion((v) => v + 1);
    prevPlayed.current = ids;

    if (prevUnseen.current && notifRef.current === 'granted') {
      for (const g of nowUnseen) {
        if (!prevUnseen.current.has(g.gameId)) {
          const hs = g.homeTeamScore?.FulltimeScore ?? '';
          const aws = g.awayTeamScore?.FulltimeScore ?? '';
          try {
            new Notification(tRef.current('notifTitle'), { body: `${g.homeTeam.name} ${hs} - ${aws} ${g.awayTeam.name}`, tag: `game-${g.gameId}` });
          } catch {
            /* some browsers only allow notifications from a service worker */
          }
        }
      }
    }
    prevUnseen.current = new Set(nowUnseen.map((g) => g.gameId));

    setLastGames(last);
    setPlayedIds(ids);
    setUnseen(nowUnseen);
  }, [teamId, enabled]);

  useEffect(() => {
    prevPlayed.current = null;
    prevUnseen.current = null;
    void pollNow();
    const id = setInterval(() => { if (document.visibilityState !== 'hidden') void pollNow(); }, POLL_MS); // a hidden tab does not poll the game
    const onVisible = () => {
      if (document.visibilityState === 'visible') void pollNow();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [pollNow]);

  const markSeen = useCallback(
    (gameId: number) => {
      storeSeen(teamId, gameId);
      setUnseen((u) => u.filter((g) => g.gameId !== gameId));
      prevUnseen.current?.delete(gameId);
    },
    [teamId],
  );

  const requestNotifications = useCallback(async () => {
    if (typeof Notification === 'undefined') return;
    try {
      await Notification.requestPermission();
    } finally {
      setNotif(notifState());
    }
  }, []);

  const value = useMemo<WatchCtx>(
    () => ({ lastGames, unseen, playedIds, version, notif, requestNotifications, markSeen, pollNow }),
    [lastGames, unseen, playedIds, version, notif, requestNotifications, markSeen, pollNow],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMatchWatch(): WatchCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('MatchWatchProvider missing');
  return v;
}
