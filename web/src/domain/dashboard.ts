// Season dashboard (round 7): everything is derived from data the app already fetches (standings, fixture, squad, economy,
// sponsor, youth, bids, watchlist). Pure functions; the screens decide when to load what.
import type { FixtureModel, Player, StandingsModel } from '../api/types';
import { isInXI } from './lineup';

export interface SeasonRow {
  position: number;
  points: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalDiff: number;
  teams: number;
}

/** The team's row of the league table; null when the table or the team is missing. */
export function seasonRow(standings: StandingsModel | null | undefined, teamId: number): SeasonRow | null {
  const entries = standings?.standings?.entries;
  if (!Array.isArray(entries)) return null;
  const e = entries.find((x) => x.teamId === teamId);
  if (!e) return null;
  return { position: e.position, points: e.points, played: e.gamesPlayed, won: e.gamesWon, drawn: e.gamesDrawn, lost: e.gamesLost, goalDiff: e.goalsDiff, teams: entries.length };
}

export interface NextFixture {
  gameId: number;
  date: string;
  home: boolean;
  opponent: { id: number; name: string };
}

/** The next `n` unplayed games of the team, soonest first. */
export function nextFixtures(fixture: FixtureModel | null | undefined, teamId: number, n = 3): NextFixture[] {
  const out: NextFixture[] = [];
  for (const r of fixture?.rounds ?? []) {
    for (const g of r.games) {
      if (g.played) continue;
      const home = g.homeTeam.id === teamId;
      if (!home && g.awayTeam.id !== teamId) continue;
      const opp = home ? g.awayTeam : g.homeTeam;
      out.push({ gameId: g.gameId, date: g.date, home, opponent: { id: opp.id, name: opp.name } });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.gameId - b.gameId).slice(0, n);
}

export interface XiForm {
  count: number;
  avg: number | null;
  /** the three XI players with the best / worst current form (ties: higher skill first for best, lower for worst) */
  best: Player[];
  worst: Player[];
}

/** Form of the starting eleven. */
export function xiForm(players: Player[]): XiForm {
  const xi = players.filter(isInXI);
  if (xi.length === 0) return { count: 0, avg: null, best: [], worst: [] };
  const sorted = [...xi].sort((a, b) => b.form - a.form || b.skill - a.skill || a.playerId - b.playerId);
  const avg = Math.round((xi.reduce((a, p) => a + p.form, 0) / xi.length) * 10) / 10;
  return { count: xi.length, avg, best: sorted.slice(0, 3), worst: [...sorted].reverse().slice(0, 3) };
}

export type TaskKind = 'lineup' | 'unfitXI' | 'bidsEnding' | 'watchEnding' | 'sponsor' | 'youth' | 'bets';
export interface Task {
  kind: TaskKind;
  /** a number for the text (how many) */
  n: number;
  to: string;
}

export interface TaskInput {
  /** problems found by validateLineup */
  lineupIssues: number;
  /** players in the XI that the game marks as not fit */
  unfitInXI: number;
  /** pending bids whose auction ends within `BID_SOON_MS` */
  bidsEndingSoon: number;
  /** watched auctions ending in < 1 h */
  watchDue: number;
  sponsorReady: boolean;
  /** youth players waiting to be promoted */
  youthWaiting: number;
  /** a bet round is open and I have not bet (from the light hint the bets screen leaves in localStorage: no api call) */
  betsOpen: boolean;
}

export const BID_SOON_MS = 3 * 60 * 60 * 1000;

/** At most three "things to do today", most urgent first. Empty when there is nothing to do. */
export function todayTasks(i: Partial<TaskInput>): Task[] {
  const all: Task[] = [];
  if ((i.lineupIssues ?? 0) > 0) all.push({ kind: 'lineup', n: i.lineupIssues as number, to: '/squad' });
  if ((i.bidsEndingSoon ?? 0) > 0) all.push({ kind: 'bidsEnding', n: i.bidsEndingSoon as number, to: '/market#bids' });
  if ((i.watchDue ?? 0) > 0) all.push({ kind: 'watchEnding', n: i.watchDue as number, to: '/market/watchlist' });
  if ((i.unfitInXI ?? 0) > 0) all.push({ kind: 'unfitXI', n: i.unfitInXI as number, to: '/squad' });
  if (i.sponsorReady) all.push({ kind: 'sponsor', n: 1, to: '/office/sponsor' });
  if ((i.youthWaiting ?? 0) > 0) all.push({ kind: 'youth', n: i.youthWaiting as number, to: '/youth' });
  if (i.betsOpen) all.push({ kind: 'bets', n: 1, to: '/league/bets' });
  return all.slice(0, 3);
}

/** Players in the XI that the game marks as not fit to play. */
export const unfitInXI = (players: Player[]): number => players.filter((p) => isInXI(p) && p.status.type !== 10).length;

/** Count of pending bids whose deadline falls in (now, now + windowMs]. */
export function bidsEndingSoon(bids: { deadline?: string }[], now: number, windowMs: number = BID_SOON_MS): number {
  return bids.filter((b) => {
    const t = b.deadline ? new Date(b.deadline).getTime() : NaN;
    return !Number.isNaN(t) && t > now && t - now <= windowMs;
  }).length;
}
