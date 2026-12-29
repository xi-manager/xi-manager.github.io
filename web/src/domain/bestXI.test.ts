// Round 7: best-XI suggestion (pure functions). Deterministic, never applied by itself.
import { describe, expect, it } from 'vitest';
import { FORMATIONS, applyRoles, applySuggestion, diffLineup, lineScore, rankFormations, suggestRoles, suggestXI } from './bestXI';
import { hasRole, roleHolder, setRole } from './roles';
import { formationLabel, validateLineup } from './lineup';
import { mkPlayer, mkSquad } from './r11Fixtures';

const fm = (id: string) => FORMATIONS.find((f) => f.id === id)!;

describe('lineScore', () => {
  it('skill first, form as tie-break, a penalty for another line, goalkeepers only in goal', () => {
    const a = mkPlayer(1, 3, { skill: 6, form: 3 });
    const b = mkPlayer(2, 3, { skill: 5, form: 10 });
    expect(lineScore(a, 3)).toBeGreaterThan(lineScore(b, 3)); // form can never outweigh one skill point
    expect(lineScore(mkPlayer(3, 3, { skill: 6, form: 4 }), 3)).toBeGreaterThan(lineScore(a, 3)); // equal skill: form decides
    expect(lineScore(a, 4)).toBe(lineScore(a, 3) - 20); // next line
    expect(lineScore(mkPlayer(4, 2, { skill: 6, form: 3 }), 4)).toBe(lineScore(a, 3) - 40); // two lines apart
    expect(lineScore(mkPlayer(5, 1), 3)).toBe(Number.NEGATIVE_INFINITY);
    expect(lineScore(a, 1)).toBe(Number.NEGATIVE_INFINITY);
  });
});

describe('suggestXI', () => {
  const squad = mkSquad();

  it('always an XI of 11 with one goalkeeper and the slot counts of the formation', () => {
    for (const f of FORMATIONS) {
      const s = suggestXI(squad, f)!;
      expect(s, f.id).not.toBeNull();
      expect(s.xi.size).toBe(11);
      const slots = [...s.xi.values()];
      expect(slots.filter((x) => x === 1)).toHaveLength(1);
      expect([2, 3, 4].map((x) => slots.filter((y) => y === x).length)).toEqual([f.d, f.m, f.f]);
      const next = applySuggestion(squad, undefined, s);
      expect(validateLineup(next)).toEqual([]);
      expect(formationLabel(next)).toBe(f.id);
    }
  });

  it('the squad already plays its best 4-4-2: the proposal equals the current lineup', () => {
    const s = suggestXI(squad, fm('4-4-2'))!;
    const d = diffLineup(squad, s);
    expect(d.same).toBe(true);
    expect(d.changes).toEqual([]);
    expect(s.outOfPosition).toBe(0);
    expect(s.skillSum).toBe(66);
  });

  it('4-5-1 brings the best spare midfielder in and sends the second forward out; the diff says who', () => {
    const s = suggestXI(squad, fm('4-5-1'))!;
    const d = diffLineup(squad, s);
    expect(d.same).toBe(false);
    expect(d.coming.map((p) => p.playerId)).toEqual([12]);
    expect(d.leaving.map((p) => p.playerId)).toEqual([14]);
    expect(d.skillNow).toBe(66);
    expect(d.skillNew).toBe(66);
    const next = applySuggestion(squad, undefined, s);
    expect(next.find((p) => p.playerId === 12)?.lineupPosition.id).toBe(3);
    expect(next.find((p) => p.playerId === 14)?.lineupPosition.id).toBe(5); // leaves the XI -> reserve
    expect(next.find((p) => p.playerId === 16)?.lineupPosition.id).toBe(5); // unchanged
  });

  it('is deterministic and does not touch its input', () => {
    const before = JSON.stringify(squad);
    const a = suggestXI(squad, fm('3-5-2'))!;
    const b = suggestXI(squad, fm('3-5-2'))!;
    expect([...a.xi.entries()]).toEqual([...b.xi.entries()]);
    expect(JSON.stringify(squad)).toBe(before);
  });

  it('keeps unfit players out when the squad can do without them, and says so', () => {
    const hurt = squad.map((p) => (p.playerId === 8 ? { ...p, status: { type: 2, text: 'Injured' } } : p));
    const s = suggestXI(hurt, fm('4-4-2'))!;
    expect(s.xi.has(8)).toBe(false);
    expect(s.skippedUnfit.map((p) => p.playerId)).toEqual([8]);
    expect(s.unfitUsed).toEqual([]);
  });

  it('uses unfit players only when there are not enough fit ones', () => {
    const hurtAll = squad.map((p) => (p.prefPlayPosition.id === 1 ? { ...p, status: { type: 2, text: 'Injured' } } : p));
    const s = suggestXI(hurtAll, fm('4-4-2'))!;
    expect(s.unfitUsed.length).toBeGreaterThan(0); // the only goalkeepers are hurt: one has to play
    expect([...s.xi.entries()].some(([, slot]) => slot === 1)).toBe(true);
  });

  it('no proposal without a goalkeeper or with fewer than eleven players', () => {
    expect(suggestXI(squad.filter((p) => p.prefPlayPosition.id !== 1), fm('4-4-2'))).toBeNull();
    expect(suggestXI(squad.slice(0, 10), fm('4-4-2'))).toBeNull();
  });
});

describe('rankFormations', () => {
  it('best total skill first (form, then fewer out-of-position players break ties)', () => {
    const r = rankFormations(mkSquad());
    expect(r).toHaveLength(FORMATIONS.length);
    for (let i = 1; i < r.length; i++) expect(r[i - 1].skillSum).toBeGreaterThanOrEqual(r[i].skillSum);
    expect(r[0].skillSum).toBe(66);
  });
});

describe('suggestRoles (best XI with roles)', () => {
  const squad = mkSquad();
  const applied = () => applySuggestion(squad, undefined, suggestXI(squad, fm('4-4-2'))!);

  it('picks specialists of the new XI: free kicker and playmaker with their specialty, one holder per role', () => {
    const next = applied();
    const props = suggestRoles(next);
    expect(props.map((r) => r.role).sort()).toEqual(['captain', 'freeKicker', 'penaltyTaker', 'playMaker']);
    const fk = props.find((r) => r.role === 'freeKicker')!;
    expect(fk.player.playerId).toBe(8); // the only free-kick specialist (skill id 3)
    expect(fk.skillId).toBe(3);
    const pm = props.find((r) => r.role === 'playMaker')!;
    expect(pm.player.playerId).toBe(8); // best Intelligent player (skill 8, lowest id)
    const after = applyRoles(next, props);
    for (const r of props) expect(roleHolder(after, r.role)?.playerId).toBe(r.player.playerId);
  });

  it('falls back to the best player of the usual line when nobody has the specialty (never a goalkeeper)', () => {
    const props = suggestRoles(applied());
    const pen = props.find((r) => r.role === 'penaltyTaker')!; // nobody has Cool
    expect(pen.skillId).toBeNull();
    expect([13, 14]).toContain(pen.player.playerId); // forwards first
    const cap = props.find((r) => r.role === 'captain')!;
    expect(cap.player.lineupPosition.id).not.toBe(1);
    expect(cap.player.skill).toBe(8); // best skill outfield, the older one wins the tie (player 9, age 30)
    expect(cap.player.playerId).toBe(9);
  });

  it('a holder who stays in the XI and still has the skill is kept (no churn); one who left the XI is replaced', () => {
    let next = applied();
    next = setRole(next, 'freeKicker', 8);
    next = setRole(next, 'penaltyTaker', 2); // the reserve goalkeeper holds penalties
    const props = suggestRoles(next);
    const fk = props.find((r) => r.role === 'freeKicker')!;
    expect(fk.changed).toBe(false);
    expect(fk.player.playerId).toBe(8);
    const pen = props.find((r) => r.role === 'penaltyTaker')!;
    expect(pen.changed).toBe(true);
    expect(pen.current?.playerId).toBe(2);
    const after = applyRoles(next, props);
    expect(hasRole(after.find((p) => p.playerId === 2)!, 'penaltyTaker')).toBe(false);
    expect(after.filter((p) => hasRole(p, 'penaltyTaker'))).toHaveLength(1);
  });

  it('is deterministic and applying nothing changed leaves the squad untouched', () => {
    const next = applied();
    const a = suggestRoles(next);
    const b = suggestRoles(next);
    expect(a.map((r) => [r.role, r.player.playerId])).toEqual(b.map((r) => [r.role, r.player.playerId]));
    const done = applyRoles(next, a);
    expect(suggestRoles(done).every((r) => !r.changed)).toBe(true);
    expect(applyRoles(done, suggestRoles(done))).toBe(done); // nothing changed: same array
  });
});
