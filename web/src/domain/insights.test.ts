// Parsers of the staff-gated answers, driven by the real shapes (fixtures are sanitised copies of a captured sample).
import { describe, expect, it } from 'vitest';
import teamStatsFx from '../../fixtures/teamStats.json';
import lastFiveFx from '../../fixtures/lastFive.json';
import playerFormFx from '../../fixtures/playerForm.json';
import leagueFx from '../../fixtures/leagueStats.json';
import staffFx from '../../fixtures/staff.json';
import { formationText, parseLastFive, parseLeagueStats, parsePlayerForm, parseScorers, parseTeamStats } from './insights';
import { daysLeft, freeOptionOf, hireBody, isFreeOption, kindOfType, paidOptionsOf, parseStaffList, parseStaffProfile } from './staff';
import { ageDistribution, skillByPosition } from './squadCharts';

describe('teamStats', () => {
  it('parses win/draw/loss, goals per match, formations, goal kinds, home/away blocks and the two opponents', () => {
    const d = parseTeamStats(teamStatsFx);
    expect(d).not.toBeNull();
    expect([d?.winPct, d?.drawPct, d?.lossPct]).toEqual([38, 17, 45]);
    expect(d?.goalsPerMatch).toBeCloseTo(1.2345, 3);
    expect(d?.goalsAgainstPerMatch).toBeCloseTo(1.6109, 3);
    expect(d?.formations).toHaveLength(9);
    expect(d?.formations.filter((f) => f.count > 0).map((f) => f.name)).toEqual(['4-4-2', '3-5-2', '4-3-3']);
    expect(d?.goals).toHaveLength(10);
    expect(d?.goals.find((g) => g.name === 'Penalty')).toMatchObject({ scored: 70, conceded: 92 });
    expect(d?.home).toMatchObject({ played: 1582, won: 648, drawn: 268, lost: 666, points: 2212 });
    expect(d?.away?.goalsAgainst).toBe(2706);
    expect(d?.total?.played).toBe(3164);
    expect(d?.favourite).toEqual({ id: 1000006, name: 'Sentinel Sounders' });
    expect(d?.worst?.id).toBe(1000015);
  });

  it('is null for a locked answer or an unknown shape', () => {
    expect(parseTeamStats({ requiredStaff: { id: 2, title: 'Analyst' } })).toBeNull();
    expect(parseTeamStats(null)).toBeNull();
    expect(parseTeamStats({ winProcent: 1 })).toBeNull();
  });
});

describe('lastFive', () => {
  it('derives the result of the team of the list from the scores (never from `result`)', () => {
    const d = parseLastFive(lastFiveFx);
    expect(d?.team?.id).toBe(1000006);
    expect(d?.games.map((g) => g.outcome)).toEqual(['D', 'L', 'L', 'D', 'L']); // newest first
    expect(d?.games.map((g) => g.atHome)).toEqual([false, true, true, false, false]);
    expect(d?.games[1]).toMatchObject({ goalsFor: 0, goalsAgainst: 4, formation: '3-4-3' });
    expect(d?.games[3]).toMatchObject({ goalsFor: 1, goalsAgainst: 1 });
    expect(d?.record).toEqual({ w: 0, d: 2, l: 3 });
    expect(d?.goalsFor).toBe(1);
    expect(d?.goalsAgainst).toBe(12);
    expect(d?.mostUsedFormation).toEqual({ formation: '3-4-3', count: 5 });
    expect(d?.games[0].opponent?.name).toBe('Mill Town');
  });

  it('result 2 = defeat and 3 = draw in the real data (inferred), win presumably 1', () => {
    const raw = lastFiveFx.games.map((g) => [g.result, parseLastFive(lastFiveFx)?.games.find((x) => x.gameId === g.gameId)?.outcome]);
    expect(raw).toEqual([[3, 'D'], [2, 'L'], [2, 'L'], [3, 'D'], [2, 'L']]);
  });

  it('formation numbers and unknown shapes', () => {
    expect(formationText(343)).toBe('3-4-3');
    expect(formationText(442)).toBe('4-4-2');
    expect(formationText(0)).toBeNull();
    expect(parseLastFive({ requiredStaff: {} })).toBeNull();
    expect(parseLastFive({ team: { id: 1, name: 'A' }, games: [] })?.games).toEqual([]);
  });
});

describe('playerForm', () => {
  it('formList is OLDEST first: the last value equals the current form (15) of the player', () => {
    const d = parsePlayerForm(playerFormFx);
    expect(d?.values).toEqual([18, 18, 18, 16, 14, 15]);
    expect(d?.values.at(-1)).toBe(15);
    expect(d?.averageForm).toBe(14);
    expect(d?.trainingSessions).toBe(0);
    expect(parsePlayerForm({ requiredStaff: {} })).toBeNull();
  });
});

describe('leagueStats and scorers', () => {
  it('three ranked tables; type 2 is all zeros', () => {
    const t1 = parseLeagueStats(leagueFx['1']);
    expect(t1?.rows).toHaveLength(10);
    expect(t1?.rows[0]).toMatchObject({ team: { id: 1000016 }, value: 13 });
    expect(t1?.allZero).toBe(false);
    expect(parseLeagueStats(leagueFx['2'])?.allZero).toBe(true);
    expect(parseLeagueStats(leagueFx['3'])?.rows[0].value).toBe(14);
    expect(parseLeagueStats({})).toBeNull();
  });

  it('no scorers yet: {entries:[], winAmount:0} is an empty list, not an error', () => {
    expect(parseScorers({ entries: [], winAmount: 0 })).toEqual({ rows: [] });
    expect(parseScorers({ nope: 1 })).toBeNull();
    const d = parseScorers({ entries: [{ player: { playerId: 5, name: { fullName: 'A B' } }, team: { id: 9, name: 'T' }, value: 3 }, { playerName: 'C D', goals: 7 }] });
    expect(d?.rows.map((r) => [r.name, r.value])).toEqual([['C D', 7], ['A B', 3]]);
  });
});

describe('staff', () => {
  it('lists the hired trials with their valid date and days left', () => {
    const list = parseStaffList(staffFx.hired);
    expect(list.map((s) => [s.title, s.hired, kindOfType(s.type)])).toEqual([['Economist', true, 'economist'], ['Analyst', true, 'analyst'], ['Team spy', true, 'spy']]);
    const now = new Date('2026-12-29T12:00:00+01:00').getTime();
    expect(daysLeft(list[0].validDate, now)).toBe(12);
    expect(daysLeft(null, now)).toBeNull();
    expect(daysLeft(list[0].validDate, new Date('2027-01-11T12:00:00+01:00').getTime())).toBeLessThanOrEqual(0); // expired
  });

  it('not hired: the game sends year 0001, which means "no date"', () => {
    const list = parseStaffList(staffFx.free);
    expect(list.every((s) => !s.hired && s.validDate === null)).toBe(true);
  });

  it('only the cost-0 option is free; paid options are information only and can never become a hire body', () => {
    const p = parseStaffProfile(staffFx.profile);
    expect(p?.options).toEqual([{ period: 12, cost: 0 }, { period: 30, cost: 40 }, { period: 90, cost: 100 }]);
    const free = freeOptionOf(p);
    expect(free).toEqual({ period: 12, cost: 0 });
    expect(paidOptionsOf(p).map((o) => o.period)).toEqual([30, 90]);
    expect(hireBody(p!, free!)).toEqual({ id: 2, name: 'Barbaros Tevetoglu', period: 12 });
    for (const paid of paidOptionsOf(p)) expect(() => hireBody(p!, paid)).toThrow();
    expect(() => hireBody(p!, { period: 12, cost: null })).toThrow(); // unknown cost is never treated as free
    expect(isFreeOption({ period: 0, cost: 0 })).toBe(false);
  });
});

describe('squad charts arithmetic', () => {
  const players = [
    { age: 18, skill: 4, prefPlayPosition: { id: 1 } },
    { age: 25, skill: 6, prefPlayPosition: { id: 2 } },
    { age: 26, skill: 8, prefPlayPosition: { id: 2 } },
    { age: 34, prefPlayPosition: { id: 3 } },
  ];
  it('average skill per position ignores hidden skills; ages go to buckets', () => {
    expect(skillByPosition(players)).toEqual([
      { pos: 1, avg: 4, count: 1 },
      { pos: 2, avg: 7, count: 2 },
      { pos: 3, avg: null, count: 0 },
      { pos: 4, avg: null, count: 0 },
    ]);
    const ages = ageDistribution(players);
    expect(ages.find((b) => b.label === '25-27')?.count).toBe(2);
    expect(ages.reduce((a, b) => a + b.count, 0)).toBe(4);
  });
});
