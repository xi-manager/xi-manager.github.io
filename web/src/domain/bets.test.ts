// Round 7e: pure betting helpers (pick progress, exact body, percentages, results, winners, deadline state, Home hint).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BetGame, BetRoundModel } from '../api/types';
import {
  HINT_KEY,
  canBet,
  deadlineMs,
  deadlineState,
  hasBet,
  hintOpen,
  hitCount,
  isEmptyRound,
  myWinnings,
  normRound,
  percentages,
  pickOutcome,
  pickProgress,
  picksOf,
  placeBody,
  readHint,
  resultOf,
  roundState,
  saveHint,
  scoreOf,
  stakePlan,
  timeLeft,
  winnerRows,
} from './bets';
import { todayTasks } from './dashboard';

const NOW = new Date('2026-12-29T12:00:00+01:00').getTime();
const team = (id: number, name: string) => ({ id, name });
const score = (n: number) => ({ FulltimeScore: n, HalftimeScore: 0, FulltimeChance: 0, HalftimeChance: 0, FulltimePossession: 50, HalftimePossession: 50 });
const game = (gameId: number, over: Partial<BetGame> = {}): BetGame => ({ gameId, yourBet: 0, homeTeam: team(gameId * 10, `H${gameId}`), awayTeam: team(gameId * 10 + 1, `A${gameId}`), date: '2026-12-29T20:00:00+01:00', played: false, totalBets: { Home: 0, Draw: 0, Away: 0 }, ...over });
const round = (over: Partial<BetRoundModel> = {}): BetRoundModel => ({
  betRoundID: 20807,
  betStop: '2026-12-29T20:00:00+01:00',
  round: 1,
  betable: true,
  roundPlayed: false,
  pot: 0,
  maxWin: 400000,
  maxBet: 100000,
  betCount: 0,
  games: [game(1), game(2), game(3), game(4), game(5)],
  ...over,
});

describe('pick progress and the exact body', () => {
  it('counts only picks that belong to a game of the round', () => {
    const r = round();
    expect(pickProgress(r.games, {})).toEqual({ chosen: 0, total: 5, complete: false });
    expect(pickProgress(r.games, { 1: 1, 2: 2, 3: 3 })).toEqual({ chosen: 3, total: 5, complete: false });
    expect(pickProgress(r.games, { 1: 1, 99: 2 }).chosen).toBe(1); // a pick for a game that is not in the round does not count
    expect(pickProgress(r.games, { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 })).toEqual({ chosen: 5, total: 5, complete: true });
    expect(pickProgress([], {}).complete).toBe(false);
  });
  it('placeBody is null until every game has a pick, then {roundId, choices} for EVERY game keyed by the gameId string', () => {
    const r = round();
    expect(placeBody(r, { 1: 1, 2: 2 })).toBeNull();
    expect(placeBody(r, { 1: 1, 2: 2, 3: 3, 4: 1, 5: 2 })).toEqual({ roundId: 20807, choices: { '1': 1, '2': 2, '3': 3, '4': 1, '5': 2 } });
  });
  it('picksOf reads what the game says I bet; yourBet 0 gives no entry', () => {
    expect(picksOf([game(1, { yourBet: 3 }), game(2)])).toEqual({ 1: 3 });
    expect(hasBet([game(1, { yourBet: 1 }), game(2, { yourBet: 2 })])).toBe(true);
    expect(hasBet([game(1, { yourBet: 1 }), game(2)])).toBe(false);
    expect(hasBet([])).toBe(false);
  });
});

describe('community percentages', () => {
  it('are counts / betCount, whole numbers, only when betCount > 0', () => {
    expect(percentages({ Home: 1, Draw: 0, Away: 3 }, 4)).toEqual({ home: 25, draw: 0, away: 75 });
    expect(percentages({ Home: 1, Draw: 1, Away: 1 }, 3)).toEqual({ home: 33, draw: 33, away: 33 });
    expect(percentages({ Home: 0, Draw: 0, Away: 0 }, 0)).toBeNull(); // never divide by 0
    expect(percentages(undefined, 5)).toBeNull();
    expect(percentages({ Home: 9 }, 3)).toEqual({ home: 100, draw: 0, away: 0 }); // clamped, missing keys are 0
  });
});

describe('results and winners', () => {
  it('score is read from a Score object or a bare number; result needs a played game with both scores', () => {
    expect(scoreOf(game(1, { played: true, homeTeamScore: score(2), awayTeamScore: score(1) }))).toEqual({ home: 2, away: 1 });
    expect(scoreOf(game(1, { played: true, homeTeamScore: 0, awayTeamScore: 0 }))).toEqual({ home: 0, away: 0 });
    expect(scoreOf(game(1, { played: false, homeTeamScore: score(2), awayTeamScore: score(1) }))).toBeNull();
    expect(scoreOf(game(1, { played: true }))).toBeNull();
    expect(resultOf(game(1, { played: true, homeTeamScore: 2, awayTeamScore: 1 }))).toBe(1);
    expect(resultOf(game(1, { played: true, homeTeamScore: 1, awayTeamScore: 1 }))).toBe(2);
    expect(resultOf(game(1, { played: true, homeTeamScore: 0, awayTeamScore: 3 }))).toBe(3);
  });
  it('a pick is a hit, a miss, pending (not played) or missing', () => {
    const played = { played: true, homeTeamScore: 2, awayTeamScore: 1 };
    expect(pickOutcome(game(1, { ...played, yourBet: 1 }))).toBe('hit');
    expect(pickOutcome(game(1, { ...played, yourBet: 2 }))).toBe('miss');
    expect(pickOutcome(game(1, { yourBet: 1 }))).toBe('pending');
    expect(pickOutcome(game(1, played))).toBe('nopick');
    expect(hitCount([game(1, { ...played, yourBet: 1 }), game(2, { ...played, yourBet: 3 }), game(3, { yourBet: 1 })])).toEqual({ hits: 1, known: 2 });
  });
  it('winners are sorted by place; my team is found by id or, with only a name, by exact name; winnings add up', () => {
    const rows = winnerRows(
      [
        { place: 2, rights: 1, amount: 100000, team: { id: 7, name: 'Rovers United' } },
        { place: 1, rights: 1, amount: 300000, team: { id: 9, name: 'Other FC' } },
        { place: 3, amount: 0, team: 'Name Only' },
      ],
      7,
    );
    expect(rows.map((r) => [r.place, r.name, r.mine])).toEqual([
      [1, 'Other FC', false],
      [2, 'Rovers United', true],
      [3, 'Name Only', false],
    ]);
    expect(myWinnings(rows)).toBe(100000);
    expect(winnerRows([{ place: 1, amount: 5, team: 'Rovers United' }], null, 'Rovers United')[0].mine).toBe(true);
    expect(winnerRows(undefined, 7)).toEqual([]);
    expect(myWinnings(winnerRows([{ place: 1, amount: 5, team: { id: 1, name: 'x' } }], 7))).toBe(0);
  });
});

describe('round state and deadline', () => {
  it('"year 1" is not a deadline; open / soon (< 1 h) / closed', () => {
    expect(deadlineMs('0001-01-01T00:00:00+01:00')).toBeNull();
    expect(deadlineMs('')).toBeNull();
    expect(deadlineState('0001-01-01T00:00:00+01:00', NOW).state).toBe('unknown');
    expect(deadlineState('2026-12-29T20:00:00+01:00', NOW).state).toBe('open');
    expect(deadlineState('2026-12-29T12:30:00+01:00', NOW)).toMatchObject({ state: 'soon', ms: 30 * 60 * 1000 });
    expect(deadlineState('2026-12-29T11:59:00+01:00', NOW).state).toBe('closed');
  });
  it('timeLeft splits into days, hours, minutes, seconds', () => {
    expect(timeLeft(((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000)).toEqual({ d: 2, h: 3, m: 4, s: 5 });
    expect(timeLeft(-5)).toEqual({ d: 0, h: 0, m: 0, s: 0 });
  });
  it('none / open / bet / closed / played', () => {
    expect(roundState(normRound(undefined), NOW)).toBe('none');
    expect(roundState(round({ betRoundID: 0, games: [] }), NOW)).toBe('none');
    expect(roundState(round(), NOW)).toBe('open');
    expect(roundState(round({ games: round().games.map((g) => ({ ...g, yourBet: 1 })), betable: false }), NOW)).toBe('bet');
    expect(roundState(round({ betable: false }), NOW)).toBe('closed'); // the game says it is not open and I did not bet
    expect(roundState(round({ betStop: '2026-12-29T11:00:00+01:00' }), NOW)).toBe('closed'); // deadline passed
    expect(roundState(round({ roundPlayed: true }), NOW)).toBe('played');
    expect(roundState(round({ games: round().games.map((g) => ({ ...g, played: true })) }), NOW)).toBe('played');
  });
  it('an empty answer (lastBetRound with no round) is empty, and normRound never throws on thin data', () => {
    const n = normRound({ betRoundID: 0 } as BetRoundModel);
    expect(isEmptyRound(n)).toBe(true);
    expect(n.games).toEqual([]);
    expect(n.pot).toBe(0);
  });
  it('canBet needs an open round, a stake from the game and every game picked', () => {
    const all = { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 } as const;
    expect(canBet(round(), all, NOW)).toBe(true);
    expect(canBet(round(), { 1: 1 }, NOW)).toBe(false);
    expect(canBet(round({ maxBet: 0 }), all, NOW)).toBe(false);
    expect(canBet(round({ betable: false }), all, NOW)).toBe(false);
  });
});

describe('stake plan (balance before -> after)', () => {
  it('shows before and after, blocks only a KNOWN shortage', () => {
    expect(stakePlan(1_000_000, 100_000)).toEqual({ stake: 100_000, before: 1_000_000, after: 900_000, enough: true });
    expect(stakePlan(50_000, 100_000)).toMatchObject({ after: -50_000, enough: false });
    expect(stakePlan(100_000, 100_000).enough).toBe(true);
    expect(stakePlan(null, 100_000)).toEqual({ stake: 100_000, before: null, after: null, enough: true });
  });
});

describe('Home hint (no api call)', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());
  it('round-trips, ignores garbage, and is open only for my team, before the deadline, while I have not bet', () => {
    expect(readHint()).toBeNull();
    saveHint({ teamId: 7, roundId: 1, deadline: '2026-12-29T20:00:00+01:00', bet: false });
    const h = readHint();
    expect(h).toEqual({ teamId: 7, roundId: 1, deadline: '2026-12-29T20:00:00+01:00', bet: false });
    expect(hintOpen(h, 7, NOW)).toBe(true);
    expect(hintOpen(h, 8, NOW)).toBe(false); // another team
    expect(hintOpen(h, undefined, NOW)).toBe(false);
    expect(hintOpen({ ...h!, bet: true }, 7, NOW)).toBe(false); // already bet
    expect(hintOpen(h, 7, new Date('2026-12-29T21:00:00+01:00').getTime())).toBe(false); // deadline passed
    expect(hintOpen(null, 7, NOW)).toBe(false);
    localStorage.setItem(HINT_KEY, '{"teamId":"x"}');
    expect(readHint()).toBeNull();
    localStorage.setItem(HINT_KEY, 'not json');
    expect(readHint()).toBeNull();
  });
  it('the Home task list gets a bets task only when asked, and still shows at most three', () => {
    expect(todayTasks({}).some((t) => t.kind === 'bets')).toBe(false);
    expect(todayTasks({ betsOpen: true })).toEqual([{ kind: 'bets', n: 1, to: '/league/bets' }]);
    expect(todayTasks({ lineupIssues: 1, watchDue: 1, unfitInXI: 1, sponsorReady: true, betsOpen: true })).toHaveLength(3);
  });
});
