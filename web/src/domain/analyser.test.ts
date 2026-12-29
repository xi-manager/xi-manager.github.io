// Round 7: squad analyser (pure functions).
import { describe, expect, it } from 'vitest';
import { LINE_DEPTH, ageProfile, heatmap, lineSummaries, lowSkillThreshold, outOfPosition, sellCandidates } from './analyser';
import { mkPlayer, mkSquad } from './r11Fixtures';

describe('lineSummaries', () => {
  const lines = lineSummaries(mkSquad());
  const by = (n: number) => lines.find((l) => l.line === n)!;

  it('counts, averages of the best players of each line, best and weakest', () => {
    expect(lines.map((l) => l.count)).toEqual([2, 5, 5, 4]);
    expect(by(3).coreAvg).toBe(7.5); // best four midfielders: 8, 8, 7, 7
    expect(by(4).coreAvg).toBe(4); // best two forwards: 4, 4
    expect(by(2).best?.playerId).toBe(3);
    expect(by(2).weakest?.playerId).toBe(7);
  });

  it('verdict compares each line with the average of all cores', () => {
    expect(by(3).verdict).toBe('strong');
    expect(by(4).verdict).toBe('weak');
    expect(by(1).verdict).toBe('ok');
  });

  it('flags thin cover and empty lines', () => {
    const fewDefenders = mkSquad().filter((p) => !(p.prefPlayPosition.id === 2 && p.playerId > 4));
    const s = lineSummaries(fewDefenders).find((l) => l.line === 2)!;
    expect(s.count).toBe(2);
    expect(s.thin).toBe(true);
    expect(s.verdict).toBe('weak'); // fewer than the 4 a normal XI needs
    expect(LINE_DEPTH[2]).toBe(5);
    const noGk = lineSummaries(mkSquad().filter((p) => p.prefPlayPosition.id !== 1)).find((l) => l.line === 1)!;
    expect(noGk.verdict).toBe('empty');
    expect(noGk.coreAvg).toBeNull();
  });
});

describe('ageProfile', () => {
  it('balanced squad: lists the 31+ and the 21- players', () => {
    const a = ageProfile(mkSquad());
    expect(a.tone).toBe('balanced');
    expect(a.old.map((p) => p.playerId)).toEqual([7, 2, 12, 15]); // oldest first
    expect(a.young.map((p) => p.playerId)).toEqual([11, 10]);
    expect(a.avgAge).toBeCloseTo(27, 0);
    expect(a.buckets.reduce((n, b) => n + b.count, 0)).toBe(16);
  });
  it('old when a third of the squad is 31+, young when half is 21-, empty without players', () => {
    const olds = Array.from({ length: 6 }, (_, i) => mkPlayer(i + 1, 3, { age: 33 }));
    expect(ageProfile(olds).tone).toBe('old');
    const kids = Array.from({ length: 6 }, (_, i) => mkPlayer(i + 1, 3, { age: 19 }));
    expect(ageProfile(kids).tone).toBe('young');
    expect(ageProfile([]).tone).toBe('empty');
  });
});

describe('outOfPosition', () => {
  it('only starters who sit outside their preferred position', () => {
    expect(outOfPosition(mkSquad())).toEqual([]);
    const squad = mkSquad().map((p) => (p.playerId === 12 ? { ...p, lineupPosition: { id: 2 } } : p)); // a reserve midfielder placed in defence
    const o = outOfPosition(squad);
    expect(o).toHaveLength(1);
    expect(o[0]).toMatchObject({ plays: 2, prefers: 3 });
    expect(o[0].player.playerId).toBe(12);
  });
});

describe('sellCandidates', () => {
  it('reserves only, weakest first, never more than the squad can lose above 13 players', () => {
    expect(lowSkillThreshold(mkSquad())).toBe(3);
    const c = sellCandidates(mkSquad());
    expect(c.map((x) => x.player.playerId)).toEqual([7, 16, 2]); // room = 16 - 13 = 3
    expect(c[0].reasons).toEqual(expect.arrayContaining(['old', 'lowSkill']));
    expect(c.find((x) => x.player.playerId === 16)?.reasons).toContain('surplus');
    expect(c.every((x) => x.player.lineupPosition.id === 5)).toBe(true); // nobody from the XI
  });
  it('nothing when the squad is at the 13-player minimum, and never a player already listed', () => {
    const thirteen = mkSquad().slice(0, 13);
    expect(sellCandidates(thirteen)).toEqual([]);
    const listed = mkSquad().map((p) => (p.playerId === 7 ? { ...p, isOnTransfer: true } : p));
    expect(sellCandidates(listed).map((x) => x.player.playerId)).not.toContain(7);
  });
  it('never takes the line below a normal XI or the only goalkeeper', () => {
    const squad = [...mkSquad(), mkPlayer(17, 1, { skill: 1, age: 36 }), mkPlayer(18, 1, { skill: 1, age: 36 }), mkPlayer(19, 1, { skill: 1, age: 36 })];
    const gkPicked = sellCandidates(squad, 10).filter((c) => c.player.prefPlayPosition.id === 1).length;
    expect(squad.filter((p) => p.prefPlayPosition.id === 1).length - gkPicked).toBeGreaterThanOrEqual(1);
  });
});

describe('heatmap', () => {
  it('columns: skill, form and the special skills of the squad, most common first', () => {
    const h = heatmap(mkSquad());
    expect(h.columns).toEqual(['skill', 'form', 5, 3]); // skill 5 on two players, skill 3 on one
    expect(h.rows).toHaveLength(16);
    expect(h.rows[0].pos).toBe(1); // goalkeepers first
    const p8 = h.rows.find((r) => r.playerId === 8)!;
    expect(p8.labels).toEqual(['8', '8', '●', '●']);
    expect(p8.cells.every((v) => v >= 0 && v <= 1)).toBe(true);
    const p1 = h.rows.find((r) => r.playerId === 1)!;
    expect(p1.labels.slice(2)).toEqual(['', '']);
  });
  it('is cut at maxRows', () => {
    expect(heatmap(mkSquad(), 5).rows).toHaveLength(5);
  });
});
