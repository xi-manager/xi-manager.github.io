import { describe, expect, it } from 'vitest';
import squadFixture from '../../fixtures/squad.json';
import teamSquadFixture from '../../fixtures/teamSquad.json';
import compareFixture from '../../fixtures/compareTeams.json';
import tacticsFixture from '../../fixtures/tactics.json';
import type { CompareTeamsModel, Player, RosterPlayer, TacticsModel } from '../api/types';
import { barWidths, compareLines, compareRows, expectedXI, headToHead, lineAverage, opponentOfNext, playersToWatch, weakestLine } from './opponent';

const mine = (): Player[] => structuredClone(squadFixture.playerList) as unknown as Player[];
const theirs = (): RosterPlayer[] => structuredClone(teamSquadFixture.playerList) as unknown as RosterPlayer[];
const cmp = (): CompareTeamsModel => structuredClone(compareFixture) as unknown as CompareTeamsModel;
const ME = 1000001; // team1 in the fixture
const OPP = 1000006; // team2 in the fixture

const p = (pos: number, skill?: number) => ({ skill, prefPlayPosition: { id: pos } });

describe('line averages', () => {
  it('averages the top N by skill of one line', () => {
    expect(lineAverage([p(2, 9), p(2, 7), p(2, 5), p(2, 3), p(2, 1), p(3, 10)], 2)).toEqual({ avg: 6, n: 4 }); // (9+7+5+3)/4
    expect(lineAverage([p(4, 3), p(4, 9), p(4, 7)], 4)).toEqual({ avg: 8, n: 2 }); // (9+7)/2
    expect(lineAverage([p(1, 6)], 1)).toEqual({ avg: 6, n: 1 });
  });

  it('players without a visible skill are ignored, not counted as 0', () => {
    expect(lineAverage([p(1, undefined), p(1, 4), p(1, 2)], 1)).toEqual({ avg: 4, n: 1 });
    expect(lineAverage([p(1, undefined)], 1)).toEqual({ avg: null, n: 0 });
    expect(lineAverage([], 3)).toEqual({ avg: null, n: 0 });
    expect(lineAverage([p(3, 5), p(3, 6)], 3)).toEqual({ avg: 5.5, n: 2 }); // fewer than N: average what exists
  });

  it('compares my squad with theirs line by line and finds my weakest line', () => {
    const rows = compareLines(mine(), theirs());
    expect(rows.map((r) => r.line)).toEqual([1, 2, 3, 4]);
    // GK 4 vs 6; D top4 (7,7,6,4)=6 vs 8 (only one D); MF (6,5,3)=4.7 vs (6,6)=6; F top2 (7,5)=6 vs (9,7)=8
    expect(rows.map((r) => [r.mine, r.theirs, r.diff])).toEqual([
      [4, 6, -2],
      [6, 8, -2],
      [4.7, 6, -1.3],
      [6, 8, -2],
    ]);
    expect(rows[2].nMine).toBe(3);
    // a tie keeps the first line in GK, D, MF, F order
    expect(weakestLine(rows)?.line).toBe(1);
  });

  it('weakest line: most negative difference; null when none is below theirs or data is missing', () => {
    expect(weakestLine([{ line: 2, mine: 5, theirs: 5, diff: 0, nMine: 4, nTheirs: 4 }])).toBeNull();
    expect(weakestLine([{ line: 3, mine: null, theirs: 5, diff: null, nMine: 0, nTheirs: 4 }])).toBeNull();
    expect(
      weakestLine([
        { line: 1, mine: 5, theirs: 4, diff: 1, nMine: 1, nTheirs: 1 },
        { line: 4, mine: 3, theirs: 6, diff: -3, nMine: 2, nTheirs: 2 },
        { line: 2, mine: 4, theirs: 5, diff: -1, nMine: 4, nTheirs: 4 },
      ])?.line,
    ).toBe(4);
  });

  it('players to watch: top 3 by skill, unknown skill last', () => {
    expect(playersToWatch(theirs()).map((x) => x.name.fullName)).toEqual(['Tord Thodal', 'Leif Eskeland', 'Peder Hushovd']);
    const hidden = theirs().filter((x) => x.skill === undefined || x.skill < 3);
    expect(playersToWatch(hidden, 3).at(-1)?.skill).toBeUndefined(); // Ben Walseth has no visible skill: last
  });
});

describe('head to head from MY point of view', () => {
  it('my team is team1: wins/losses as given', () => {
    const h = headToHead(cmp(), ME);
    expect(h.mineIs).toBe('team1');
    expect([h.wins, h.draws, h.losses]).toEqual([75, 21, 72]);
    expect([h.goalsFor, h.goalsAgainst]).toEqual([259, 289]);
    expect(h.meetings).toHaveLength(12);
    expect(h.meetings[0]).toMatchObject({ gameId: 20000002, homeName: 'Sentinel Sounders', awayName: 'Rovers United', homeGoals: 0, awayGoals: 4, outcome: 'W' });
    expect(h.last5).toEqual(['W', 'W', 'W', 'W', 'D']);
    expect(h.meetings.at(-1)?.outcome).toBe('L'); // 3-0 for them in August
  });

  it('my team is team2: wins and losses swap, goals swap, results are re-read for my id', () => {
    const h = headToHead(cmp(), OPP);
    expect(h.mineIs).toBe('team2');
    expect([h.wins, h.draws, h.losses]).toEqual([72, 21, 75]);
    expect([h.goalsFor, h.goalsAgainst]).toEqual([289, 259]);
    expect(h.last5).toEqual(['L', 'L', 'L', 'L', 'D']);
  });

  it('an unknown id falls back to team1 and the newest meetings come first even if the API order changes', () => {
    const c = cmp();
    c.pastMeetings.reverse();
    const h = headToHead(c, 999);
    expect(h.mineIs).toBe('team1');
    expect(h.meetings[0].gameId).toBe(20000002);
  });

  it('no meetings: zeros and empty lists', () => {
    const c = cmp();
    c.pastMeetings = [];
    c.team1Wins = c.team2Wins = c.draws = 0;
    delete c.team1Score;
    delete c.team2Score;
    const h = headToHead(c, ME);
    expect([h.wins, h.draws, h.losses, h.goalsFor, h.goalsAgainst, h.meetings.length, h.last5.length]).toEqual([0, 0, 0, null, null, 0, 0]);
  });

  it('limits the meetings list (default 12)', () => {
    expect(headToHead(cmp(), ME, 5).meetings).toHaveLength(5);
  });
});

describe('team comparison rows', () => {
  it('maps team1/team2 to me/them and flags which rows have "higher is better"', () => {
    const rows = compareRows(cmp(), ME);
    expect(rows.map((r) => r.key)).toEqual(['averageSkill', 'averageForm', 'squadValue', 'averageAge', 'econ', 'managerRating']);
    expect(rows.map((r) => r.higherIsBetter)).toEqual([true, true, true, false, false, false]);
    const age = rows.find((r) => r.key === 'averageAge');
    expect(age?.mine).toBe(27.6);
    expect(age?.theirs).toBeCloseTo(23.77, 2);
    const rev = compareRows(cmp(), OPP); // I am team2
    expect(rev.find((r) => r.key === 'averageAge')?.mine).toBeCloseTo(23.77, 2);
    expect(rev.find((r) => r.key === 'squadValue')?.theirs).toBe(1670073);
    expect(rev.find((r) => r.key === 'managerRating')?.mine).toBe(-40);
  });

  it('missing numbers become null', () => {
    const c = cmp();
    delete c.team2.squadValue;
    expect(compareRows(c, ME).find((r) => r.key === 'squadValue')?.theirs).toBeNull();
  });

  it('bar widths are relative to the larger absolute value', () => {
    expect(barWidths(5, 10)).toEqual({ mine: 50, theirs: 100 });
    expect(barWidths(0, 0)).toEqual({ mine: 0, theirs: 0 });
    expect(barWidths(4, -40)).toEqual({ mine: 10, theirs: 100 });
    expect(barWidths(null, 8)).toEqual({ mine: 0, theirs: 100 });
  });
});

describe('opponent of the next game and expected XI', () => {
  const tactics = (): TacticsModel => structuredClone(tacticsFixture) as unknown as TacticsModel;

  it('is the team of tactics.game that is not mine', () => {
    expect(opponentOfNext(tactics())).toMatchObject({ id: OPP, name: 'Sentinel Sounders' });
    const away = tactics();
    away.teamId = OPP; // as if the other team were mine
    expect(opponentOfNext(away)).toMatchObject({ id: ME });
    expect(opponentOfNext({ teamId: ME })).toBeNull();
    expect(opponentOfNext(null)).toBeNull();
  });

  it('the expected XI keeps only players placed in lineup slots 1-4', () => {
    const xi = expectedXI(tactics().opponentPlayers);
    expect(xi).toHaveLength(9); // the game itself only places 9 of them
    expect(xi.every((x) => (x.lineupPosition?.id ?? 0) >= 1 && (x.lineupPosition?.id ?? 0) <= 4)).toBe(true);
    expect(expectedXI(undefined)).toEqual([]);
  });
});
