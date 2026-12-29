// Log entries of the game: leagueLog (league news) and teamLog?group= (notifications).
// Entry: {type, date, header, body, team?, player?, data:[{data:{"[TEAM]":{id,value}, "[PLAYER]":{id,value}, "SKILL":{..}, "PRICE":{..}}}], read?}
// Texts carry placeholders in square brackets ([TEAM], [USER], [PLAYER], [PLAYER1]...) that are filled from `data`.
// Real answers: a captured sample (43 KB), R_teamLog_group_310.txt. Everything is plain text (never HTML).
import { dayKey } from './finance';

export type RefKind = 'team' | 'player' | 'user' | 'other';
export interface Ref {
  key: string;
  kind: RefKind;
  id: number;
  value: string;
}
export type Piece = { text: string } | { ref: Ref };

export interface LogEntry {
  type: number;
  date: string;
  header: string;
  body: string;
  refs: Record<string, Ref>;
  /** extra values keyed without brackets (SKILL, PRICE) */
  extras: Record<string, { id: number; value: string }>;
  read: boolean;
  /** the team the entry is about (from `team`), when present */
  team: { id: number; name: string } | null;
  /** the player the entry is about (leagueLog types 7 and 8), when present */
  player: LogPlayer | null;
}

export interface LogPlayer {
  playerId: number;
  name: { fullName: string; lastName?: string };
  age?: number;
  skill?: number;
  prefPlayPosition?: { id: number };
  specialSkills: number[];
}

function logPlayer(v: unknown): LogPlayer | null {
  if (!isObj(v) || !isObj(v.name) || typeof v.name.fullName !== 'string') return null;
  const pos = isObj(v.prefPlayPosition) && typeof v.prefPlayPosition.id === 'number' ? { id: v.prefPlayPosition.id } : undefined;
  return {
    playerId: num(v.playerId),
    name: { fullName: v.name.fullName, lastName: typeof v.name.lastName === 'string' ? v.name.lastName : undefined },
    age: typeof v.age === 'number' ? v.age : undefined,
    skill: typeof v.skill === 'number' ? v.skill : undefined,
    prefPlayPosition: pos,
    specialSkills: Array.isArray(v.specialSkills) ? v.specialSkills.filter((s): s is number => typeof s === 'number') : [],
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function refKind(key: string): RefKind {
  const k = key.toUpperCase();
  if (k.startsWith('[TEAM')) return 'team';
  if (k.startsWith('[PLAYER')) return 'player';
  if (k.startsWith('[USER')) return 'user';
  return 'other';
}

export function parseLog(raw: unknown): LogEntry[] | null {
  if (!isObj(raw) || !Array.isArray(raw.entries)) return null;
  const out: LogEntry[] = [];
  for (const e of raw.entries) {
    if (!isObj(e)) continue;
    const refs: Record<string, Ref> = {};
    const extras: Record<string, { id: number; value: string }> = {};
    for (const wrap of Array.isArray(e.data) ? e.data : []) {
      const d = isObj(wrap) && isObj(wrap.data) ? wrap.data : null;
      if (!d) continue;
      for (const [key, v] of Object.entries(d)) {
        if (!isObj(v)) continue;
        const value = str(v.value);
        if (key.startsWith('[')) refs[key] = { key, kind: refKind(key), id: num(v.id), value };
        else extras[key] = { id: num(v.id), value };
      }
    }
    const team = isObj(e.team) && typeof e.team.id === 'number' && typeof e.team.name === 'string' ? { id: e.team.id, name: e.team.name } : null;
    out.push({ type: num(e.type), date: str(e.date), header: str(e.header), body: str(e.body), refs, extras, read: e.read === true, team, player: logPlayer(e.player) });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** Splits a text at its [PLACEHOLDERS]; the ones found in `refs` become refs, unknown ones stay as text. */
export function fillPlaceholders(text: string, refs: Record<string, Ref>): Piece[] {
  const pieces: Piece[] = [];
  const re = /\[[A-Z0-9_]+\]/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) pieces.push({ text: text.slice(last, at) });
    const ref = refs[m[0]];
    pieces.push(ref ? { ref } : { text: m[0] });
    last = at + m[0].length;
  }
  if (last < text.length) pieces.push({ text: text.slice(last) });
  return pieces;
}

/** Plain-text version (for tests, titles and aria labels). */
export const piecesText = (pieces: Piece[]): string => pieces.map((p) => ('text' in p ? p.text : p.ref.value)).join('');

/** League log types seen in the real answer: 6 = new manager, 7 = player signed, 8 = player left (PRICE = "Sacked"/"Quit"). Others are shown as the game's own text. */
export type LeagueLogKind = 'manager' | 'signing' | 'departure' | 'other';
export const leagueKind = (type: number): LeagueLogKind => (type === 6 ? 'manager' : type === 7 ? 'signing' : type === 8 ? 'departure' : 'other');

/** PRICE is either a number ("478000") or the game's own word ("Sacked", "Quit", "From youth academy"). */
export function priceOf(e: LogEntry): { amount: number | null; word: string | null } {
  const raw = e.extras.PRICE?.value;
  if (raw === undefined || raw === '') return { amount: null, word: null };
  const v = Number(raw);
  if (Number.isFinite(v)) return { amount: v > 0 ? v : null, word: null };
  return { amount: null, word: raw };
}

export interface FeedDay {
  day: string;
  entries: LogEntry[];
}

/** Entries grouped by local day, newest first. */
export function groupFeed(entries: LogEntry[]): FeedDay[] {
  const map = new Map<string, FeedDay>();
  for (const e of entries) {
    const day = dayKey(e.date);
    let g = map.get(day);
    if (!g) {
      g = { day, entries: [] };
      map.set(day, g);
    }
    g.entries.push(e);
  }
  return [...map.values()];
}

/* ---------------------------- notification groups ---------------------------- */

/** Groups listed in the bell (brief): 500 squad, 700 press, 1400 (type not identified), 310 market tips. */
export const NOTIFICATION_GROUPS = [500, 700, 310, 1400] as const;
export type NotificationGroup = (typeof NOTIFICATION_GROUPS)[number];

/** `notifications.entries` of GET teamMenuItems: {"200":1,"310":1,...}; -1 and 0 are not groups. */
export function parseNotificationCounts(raw: unknown): Record<number, number> {
  const out: Record<number, number> = {};
  if (!isObj(raw) || !isObj(raw.notifications) || !isObj(raw.notifications.entries)) return out;
  for (const [k, v] of Object.entries(raw.notifications.entries)) {
    const id = Number(k);
    if (Number.isInteger(id) && id > 0 && typeof v === 'number' && v > 0) out[id] = v;
  }
  return out;
}

export const totalNotifications = (counts: Record<number, number>): number => Object.values(counts).reduce((a, b) => a + b, 0);

/**
 * POST readNotifications (bare integer = the group id) was VERIFIED on the real game on 2026-12-29 (docs/API_NOTES.md 2i:
 * teams[].notifications dropped 5 -> 2): the "Marcar como lido" button is shown.
 */
export const READ_NOTIFICATIONS_VERIFIED = true;

/** Body of POST readNotifications: the BARE integer group id (500, 310, 700, 1400...). Throws for anything else. */
export function readNotificationsBody(group: number): number {
  if (!Number.isInteger(group) || group <= 0) throw new Error(`Invalid notification group: ${group}`);
  return group;
}
