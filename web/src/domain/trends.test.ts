// Round 7: trends from /api/history snapshots, and the season dashboard arithmetic.
import { describe, expect, it } from 'vitest';
import { compact, delta, hasTrend, labelOf, parseHistoryPoints, playerSeries, thin } from './trends';
import { BID_SOON_MS, bidsEndingSoon, nextFixtures, seasonRow, todayTasks, unfitInXI, xiForm } from './dashboard';
import { mkPlayer, mkSquad } from './r11Fixtures';
import type { FixtureModel, Game, StandingsModel } from '../api/types';

const snap = (day: string, funds: number, skills: [number, number, number][]) => ({
  at: `${day}T10:00:00.000Z`,
  day,
  funds,
  bids: 0,
  players: skills.map(([id, skill, slot]) => ({ id, n: `P${id}`, age: 25, skill, form: skill + 1, slot, pos: 3 })),
});

describe('parseHistoryPoints', () => {
  it('oldest first, averages computed, bad snapshots dropped', () => {
    const pts = parseHistoryPoints({
      teamId: 1,
      series: [snap('2026-12-29', 3000, [[1, 6, 3], [2, 8, 5]]), snap('2026-12-27', 1000, [[1, 4, 3], [2, 6, 5]]), { at: 'not a date' }, null, { day: 'x' }],
    });
    expect(pts.map((p) => p.day)).toEqual(['2026-12-27', '2026-12-29']);
    expect(pts[1]).toMatchObject({ funds: 3000, count: 2, avgSkill: 7, avgForm: 8, xiAvgSkill: 6 });
    expect(labelOf(pts[0])).toBe('12-27');
  });
  it('anything that is not a history gives an empty list', () => {
    expect(parseHistoryPoints(null)).toEqual([]);
    expect(parseHistoryPoints({ series: 'x' })).toEqual([]);
    expect(parseHistoryPoints({ series: [{ at: '2026-12-29T10:00:00Z', players: 'x' }] })[0].count).toBe(0);
  });
  it('a trend needs two points', () => {
    expect(hasTrend([])).toBe(false);
    const one = parseHistoryPoints({ series: [snap('2026-12-29', 1, [])] });
    expect(hasTrend(one)).toBe(false);
    expect(hasTrend([...one, ...one])).toBe(true);
  });
});

describe('series helpers', () => {
  const pts = parseHistoryPoints({ series: [snap('2026-12-27', 1000, [[1, 4, 3]]), snap('2026-12-28', 2000, [[2, 9, 3]]), snap('2026-12-29', 3000, [[1, 6, 3]])] });
  it('playerSeries only has the snapshots where the player exists', () => {
    expect(playerSeries(pts, 1).map((p) => p.skill)).toEqual([4, 6]);
    expect(playerSeries(pts, 2)).toHaveLength(1);
    expect(playerSeries(pts, 404)).toEqual([]);
  });
  it('delta: first to last, direction, null under two values', () => {
    expect(delta([4, 5, 6])).toEqual({ from: 4, to: 6, diff: 2, dir: 'up' });
    expect(delta([6, 4])).toMatchObject({ diff: -2, dir: 'down' });
    expect(delta([5, 7, 5])).toMatchObject({ diff: 0, dir: 'flat' });
    expect(delta([5])).toBeNull();
    expect(compact([1, null, 3])).toEqual([1, 3]);
  });
  it('thin keeps the first and the last point and at most `max`', () => {
    const xs = Array.from({ length: 100 }, (_, i) => i);
    const t = thin(xs, 10);
    expect(t).toHaveLength(10);
    expect(t[0]).toBe(0);
    expect(t[9]).toBe(99);
    expect(thin([1, 2, 3], 10)).toEqual([1, 2, 3]);
  });
});

describe('dashboard', () => {
  const standings = { standings: { entries: [{ position: 1, teamName: 'A', teamId: 10, gamesPlayed: 3, gamesWon: 3, gamesDrawn: 0, gamesLost: 0, points: 9, goalsFor: 5, goalsAgainst: 1, goalsDiff: 4 }, { position: 2, teamName: 'B', teamId: 11, gamesPlayed: 3, gamesWon: 1, gamesDrawn: 1, gamesLost: 1, points: 4, goalsFor: 3, goalsAgainst: 3, goalsDiff: 0 }] } } as unknown as StandingsModel;
  it('seasonRow: my row, or null', () => {
    expect(seasonRow(standings, 11)).toEqual({ position: 2, points: 4, played: 3, won: 1, drawn: 1, lost: 1, goalDiff: 0, teams: 2 });
    expect(seasonRow(standings, 99)).toBeNull();
    expect(seasonRow(null, 11)).toBeNull();
  });

  const game = (id: number, date: string, home: number, away: number, played = false): Game => ({ gameId: id, date, played, homeTeam: { id: home, name: `T${home}` }, awayTeam: { id: away, name: `T${away}` } });
  const fixture: FixtureModel = {
    rounds: [
      { name: '1', games: [game(1, '2026-12-20T20:00:00Z', 11, 10, true), game(2, '2026-12-22T20:00:00Z', 12, 13)] },
      { name: '2', games: [game(4, '2026-12-31T20:00:00Z', 10, 11), game(3, '2026-12-30T20:00:00Z', 11, 12)] },
      { name: '3', games: [game(5, '2027-01-02T20:00:00Z', 12, 11)] },
      { name: '4', games: [game(6, '2027-01-05T20:00:00Z', 11, 13)] },
    ],
  };
  it('nextFixtures: unplayed games of my team, soonest first, three at most', () => {
    const n = nextFixtures(fixture, 11, 3);
    expect(n.map((g) => g.gameId)).toEqual([3, 4, 5]);
    expect(n[0]).toMatchObject({ home: true, opponent: { id: 12, name: 'T12' } });
    expect(n[1].home).toBe(false);
    expect(nextFixtures(null, 11)).toEqual([]);
  });

  it('xiForm: average form of the XI and the three best / worst', () => {
    const f = xiForm(mkSquad());
    expect(f.count).toBe(11);
    expect(f.avg).toBe(5.9);
    expect(f.best[0].playerId).toBe(8); // form 8
    expect(f.worst[0].playerId).toBe(14); // form 4
    expect(f.best).toHaveLength(3);
    expect(xiForm([mkPlayer(1, 3)]).avg).toBeNull(); // nobody in the XI
  });

  it('todayTasks: three at most, most urgent first, nothing when there is nothing', () => {
    expect(todayTasks({})).toEqual([]);
    const all = todayTasks({ lineupIssues: 1, unfitInXI: 2, bidsEndingSoon: 1, watchDue: 2, sponsorReady: true, youthWaiting: 1 });
    expect(all.map((t) => t.kind)).toEqual(['lineup', 'bidsEnding', 'watchEnding']);
    expect(todayTasks({ sponsorReady: true, youthWaiting: 3 }).map((t) => [t.kind, t.n, t.to])).toEqual([
      ['sponsor', 1, '/office/sponsor'],
      ['youth', 3, '/youth'],
    ]);
    expect(todayTasks({ watchDue: 2 })[0]).toEqual({ kind: 'watchEnding', n: 2, to: '/market/watchlist' });
  });

  it('unfitInXI and bidsEndingSoon', () => {
    const squad = mkSquad().map((p) => (p.playerId === 8 || p.playerId === 7 ? { ...p, status: { type: 2, text: 'Injured' } } : p));
    expect(unfitInXI(squad)).toBe(1); // 7 is a reserve
    const now = Date.parse('2026-12-29T12:00:00Z');
    const bids = [{ deadline: '2026-12-29T13:00:00Z' }, { deadline: '2026-12-29T15:00:00Z' }, { deadline: '2026-12-29T15:00:01Z' }, { deadline: '2026-12-29T11:00:00Z' }, {}, { deadline: 'bad' }];
    expect(bidsEndingSoon(bids, now, BID_SOON_MS)).toBe(2); // 1 h and exactly 3 h; not 3 h + 1 s, not past, not undated
  });
});
