// Round betting (round 7e, docs/ux/BRIEF13.md): pure helpers. Stakes are in-game money (never X-Coins) and fixed by the game (`maxBet`).
// The game wants a pick for EVERY match of the round, once per round. The BFF (POST /api/bet/place) is the authority; this file only
// builds the exact body, counts the progress and reads the answers (percentages, results, winners, deadline) without trusting their shape.
import type { BetChoice, BetGame, BetRoundModel, BetWinner, PlaceBetBody } from '../api/types';

export const HOME: BetChoice = 1;
export const DRAW: BetChoice = 2;
export const AWAY: BetChoice = 3;
export const CHOICES: BetChoice[] = [HOME, DRAW, AWAY];

/** My picks of the round being filled in: gameId -> 1 | 2 | 3 (a game without an entry is not chosen yet). */
export type Picks = Record<number, BetChoice>;

export const isChoice = (v: unknown): v is BetChoice => v === 1 || v === 2 || v === 3;
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Defaults for everything the UI reads, so a thin answer never crashes the screen. */
export function normRound(raw: BetRoundModel | null | undefined): BetRoundModel {
  const r: Partial<BetRoundModel> = raw ?? {};
  return {
    betRoundID: num(r.betRoundID),
    league: r.league,
    betStop: typeof r.betStop === 'string' ? r.betStop : '',
    round: num(r.round),
    betable: r.betable === true,
    roundPlayed: r.roundPlayed === true,
    pot: num(r.pot),
    maxWin: num(r.maxWin),
    maxBet: num(r.maxBet),
    betCount: num(r.betCount),
    games: Array.isArray(r.games) ? r.games : [],
    winners: Array.isArray(r.winners) ? r.winners : undefined,
  };
}

/** No round at all: `betRoundID: 0` or no games (the game's answer to lastBetRound when there is none). */
export const isEmptyRound = (r: BetRoundModel): boolean => r.betRoundID <= 0 || r.games.length === 0;

/** The "year 1" date the game sends when there is no deadline is not a deadline. */
export function deadlineMs(betStop: string): number | null {
  const t = new Date(betStop).getTime();
  if (!Number.isFinite(t) || new Date(t).getUTCFullYear() < 2000) return null;
  return t;
}

export type DeadlineState = 'unknown' | 'open' | 'soon' | 'closed';
export const SOON_MS = 60 * 60 * 1000;
/** open: more than 1 h left; soon: less than 1 h; closed: the moment has passed. */
export function deadlineState(betStop: string, now: number): { state: DeadlineState; ms: number } {
  const t = deadlineMs(betStop);
  if (t === null) return { state: 'unknown', ms: 0 };
  const ms = t - now;
  if (ms <= 0) return { state: 'closed', ms: 0 };
  return { state: ms <= SOON_MS ? 'soon' : 'open', ms };
}

/** Time left as days / hours / minutes / seconds. */
export function timeLeft(ms: number): { d: number; h: number; m: number; s: number } {
  const total = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(total / 86400), h: Math.floor((total % 86400) / 3600), m: Math.floor((total % 3600) / 60), s: total % 60 };
}

/** I have bet when every game carries one of my picks (after a bet the game sets yourBet on all games). */
export const hasBet = (games: BetGame[]): boolean => games.length > 0 && games.every((g) => isChoice(g.yourBet));

export type RoundState = 'none' | 'open' | 'bet' | 'closed' | 'played';
/**
 * none: no round; played: results are in; bet: I already bet (read only); open: I can still bet;
 * closed: not open any more and I did not bet (deadline passed or the game says betable = false).
 */
export function roundState(r: BetRoundModel, now: number): RoundState {
  if (isEmptyRound(r)) return 'none';
  if (r.roundPlayed || (r.games.length > 0 && r.games.every((g) => g.played === true))) return 'played';
  if (hasBet(r.games)) return 'bet';
  if (!r.betable || deadlineState(r.betStop, now).state === 'closed') return 'closed';
  return 'open';
}

export interface Progress {
  chosen: number;
  total: number;
  complete: boolean;
}
/** "3 of 5 matches chosen": only picks that belong to a game of the round count. */
export function pickProgress(games: BetGame[], picks: Picks): Progress {
  const chosen = games.filter((g) => isChoice(picks[g.gameId])).length;
  return { chosen, total: games.length, complete: games.length > 0 && chosen === games.length };
}

/** The exact body of POST /api/bet/place: every game of the round, keyed by the gameId as a string. Null while a game has no pick. */
export function placeBody(r: BetRoundModel, picks: Picks): PlaceBetBody | null {
  if (!pickProgress(r.games, picks).complete) return null;
  const choices: Record<string, BetChoice> = {};
  for (const g of r.games) choices[String(g.gameId)] = picks[g.gameId];
  return { roundId: r.betRoundID, choices };
}

/** Picks taken from the games of a round (what the game says I bet). Games with yourBet 0 get no entry. */
export function picksOf(games: BetGame[]): Picks {
  const out: Picks = {};
  for (const g of games) if (isChoice(g.yourBet)) out[g.gameId] = g.yourBet;
  return out;
}

export interface Shares {
  home: number;
  draw: number;
  away: number;
}
/** Community split as whole percentages of `betCount` (like the original app). Null while nobody has bet (never divide by 0). */
export function percentages(totals: BetGame['totalBets'], betCount: number): Shares | null {
  if (!(betCount > 0) || !totals) return null;
  const pct = (n: unknown) => Math.min(100, Math.max(0, Math.round((num(n) / betCount) * 100)));
  return { home: pct(totals.Home), draw: pct(totals.Draw), away: pct(totals.Away) };
}

/** Full-time score from either a bare number or the game's Score object ({FulltimeScore, ...}). */
export function scoreNum(s: unknown): number | null {
  if (typeof s === 'number' && Number.isFinite(s)) return s;
  const f = (s as { FulltimeScore?: unknown } | null | undefined)?.FulltimeScore;
  return typeof f === 'number' && Number.isFinite(f) ? f : null;
}
export function scoreOf(g: BetGame): { home: number; away: number } | null {
  if (g.played !== true) return null;
  const home = scoreNum(g.homeTeamScore);
  const away = scoreNum(g.awayTeamScore);
  return home === null || away === null ? null : { home, away };
}
/** What really happened: 1 home win, 2 draw, 3 away win; null while not played or when the game gives no score. */
export function resultOf(g: BetGame): BetChoice | null {
  const s = scoreOf(g);
  if (!s) return null;
  return s.home > s.away ? HOME : s.home < s.away ? AWAY : DRAW;
}

export type PickOutcome = 'hit' | 'miss' | 'pending' | 'nopick';
export function pickOutcome(g: BetGame): PickOutcome {
  if (!isChoice(g.yourBet)) return 'nopick';
  const r = resultOf(g);
  if (r === null) return 'pending';
  return r === g.yourBet ? 'hit' : 'miss';
}
/** How many of my picks were right, out of the games whose result is known. */
export function hitCount(games: BetGame[]): { hits: number; known: number } {
  let hits = 0;
  let known = 0;
  for (const g of games) {
    const o = pickOutcome(g);
    if (o === 'hit') hits++;
    if (o === 'hit' || o === 'miss') known++;
  }
  return { hits, known };
}

export interface WinnerRow {
  place: number;
  name: string;
  amount: number;
  mine: boolean;
}
function winnerTeam(w: BetWinner): { id: number | null; name: string } {
  const t = w.team;
  if (t && typeof t === 'object') return { id: typeof t.id === 'number' ? t.id : null, name: typeof t.name === 'string' ? t.name : '' };
  if (typeof t === 'number') return { id: t, name: '' };
  return { id: null, name: typeof t === 'string' ? t : '' };
}
/** The winners table, best place first; `mine` marks my team (by id, or by exact name when the game sends only a name). */
export function winnerRows(winners: BetWinner[] | undefined, myTeamId: number | null, myTeamName?: string): WinnerRow[] {
  return (winners ?? [])
    .map((w) => {
      const t = winnerTeam(w);
      const mine = (myTeamId !== null && t.id === myTeamId) || (t.id === null && !!myTeamName && t.name === myTeamName);
      return { place: num(w.place), name: t.name, amount: num(w.amount), mine };
    })
    .sort((a, b) => a.place - b.place);
}
/** What my team won in the round (sum of its rows; 0 when it is not among the winners). */
export const myWinnings = (rows: WinnerRow[]): number => rows.filter((r) => r.mine).reduce((a, r) => a + r.amount, 0);

export interface StakePlan {
  stake: number;
  before: number | null;
  after: number | null;
  /** false when the balance is known and lower than the stake */
  enough: boolean;
}
/** Balance before -> after the stake, in game money. An unknown balance does not block (the game checks it). */
export function stakePlan(balance: number | null, stake: number): StakePlan {
  if (balance === null || !Number.isFinite(balance)) return { stake, before: null, after: null, enough: true };
  return { stake, before: balance, after: balance - stake, enough: balance >= stake };
}

/** Can the "Apostar" button open the confirmation? Every game picked, a stake the game gave, and the round still open. */
export function canBet(r: BetRoundModel, picks: Picks, now: number): boolean {
  return roundState(r, now) === 'open' && r.maxBet > 0 && pickProgress(r.games, picks).complete;
}

/* ---- a light hint for Home: no api call, only what the bets screen saw last ---- */
export const HINT_KEY = 'xi-manager.bets.hint';
export interface BetHint {
  teamId: number;
  roundId: number;
  /** ISO deadline */
  deadline: string;
  /** true once I have bet in that round */
  bet: boolean;
}
export function saveHint(h: BetHint): void {
  try {
    localStorage.setItem(HINT_KEY, JSON.stringify(h));
  } catch {
    /* storage unavailable: the hint is only a nicety */
  }
}
export function readHint(): BetHint | null {
  try {
    const raw = localStorage.getItem(HINT_KEY);
    if (!raw) return null;
    const h = JSON.parse(raw) as Partial<BetHint>;
    if (typeof h.teamId !== 'number' || typeof h.roundId !== 'number' || typeof h.deadline !== 'string' || typeof h.bet !== 'boolean') return null;
    return { teamId: h.teamId, roundId: h.roundId, deadline: h.deadline, bet: h.bet };
  } catch {
    return null;
  }
}
/** The Home task shows only for my active team, a round I have not bet in, and a deadline still in the future. */
export function hintOpen(h: BetHint | null, teamId: number | undefined, now: number): boolean {
  if (!h || teamId === undefined || h.teamId !== teamId || h.bet) return false;
  const t = deadlineMs(h.deadline);
  return t !== null && t > now;
}
