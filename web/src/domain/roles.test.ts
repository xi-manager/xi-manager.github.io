import { describe, expect, it } from 'vitest';
import squadFixture from '../../fixtures/squad.json';
import type { Player } from '../api/types';
import { hasRole, roleHolder, sameRoles, setRole, suggestRole } from './roles';

const squad = (): Player[] => structuredClone(squadFixture.playerList) as unknown as Player[];
const byId = (ps: Player[], id: number) => ps.find((p) => p.playerId === id) as Player;

const OZER = 17029764; // GK, holds captain + free kicker + penalty taker in the fixture
const BUDAK = 16762511; // D, skill 7, [24]
const DEREL = 16960746; // D, skill 7, [24, 3, 11] Freekick
const GENCE = 16960747; // D, skill 6, [24, 3, 16]
const AKGUN = 16762510; // MF, skill 6, [24, 5, 16] Intelligent + Shooter
const AYRANCI = 16762509; // reserve

describe('role single-holder logic', () => {
  it('giving a role to another player clears it on the previous holder', () => {
    const ps = squad();
    expect(roleHolder(ps, 'captain')?.playerId).toBe(OZER);
    const next = setRole(ps, 'captain', BUDAK);
    expect(next.filter((p) => hasRole(p, 'captain')).map((p) => p.playerId)).toEqual([BUDAK]);
    // other roles are untouched, unaffected players keep their identity (no needless copies)
    expect(hasRole(byId(next, OZER), 'freeKicker')).toBe(true);
    expect(hasRole(byId(next, OZER), 'penaltyTaker')).toBe(true);
    expect(next.find((p) => p.playerId === 16960748)).toBe(ps.find((p) => p.playerId === 16960748));
    // the input list is not mutated
    expect(hasRole(byId(ps, OZER), 'captain')).toBe(true);
  });

  it('null clears the role; re-applying to the same holder changes nothing', () => {
    const ps = squad();
    expect(roleHolder(setRole(ps, 'captain', null), 'captain')).toBeUndefined();
    const same = setRole(ps, 'captain', OZER);
    expect(same.every((p, i) => p === ps[i])).toBe(true);
  });

  it('a player with no roles object gets one', () => {
    const ps = squad().map((p) => (p.playerId === BUDAK ? ({ ...p, roles: undefined } as Player) : p));
    const next = setRole(ps, 'playMaker', BUDAK);
    expect(byId(next, BUDAK).roles).toEqual({ captain: false, freeKicker: false, penaltyTaker: false, playMaker: true });
  });

  it('sameRoles compares holders, not object identity', () => {
    const ps = squad();
    expect(sameRoles(ps, squad())).toBe(true);
    expect(sameRoles(setRole(ps, 'captain', BUDAK), ps)).toBe(false);
    expect(sameRoles(setRole(ps, 'playMaker', AKGUN), ps)).toBe(false);
  });
});

describe('role suggestion (deterministic, XI only)', () => {
  it('captain -> Leader, playMaker -> Intelligent, penalty -> Cool: the highest skill in the XI', () => {
    const ps = squad();
    expect(suggestRole(ps, 'captain')).toBeNull(); // nobody in the fixture has Leader (10)
    expect(suggestRole(ps, 'penaltyTaker')).toBeNull(); // nobody has Cool (4)
    const pm = suggestRole(ps, 'playMaker');
    expect(pm?.player.playerId).toBe(AKGUN);
    expect(pm?.skillId).toBe(5);

    const withLeaders = ps.map((p) => {
      if (p.playerId === BUDAK) return { ...p, specialSkills: [10], skill: 7 };
      if (p.playerId === GENCE) return { ...p, specialSkills: [10], skill: 8 };
      if (p.playerId === OZER) return { ...p, specialSkills: [4] };
      return p;
    });
    expect(suggestRole(withLeaders, 'captain')?.player.playerId).toBe(GENCE); // highest skill among Leaders
    expect(suggestRole(withLeaders, 'penaltyTaker')?.player.playerId).toBe(OZER);
  });

  it('freeKicker: Freekick or Shooter; ties go to Freekick, then to the lowest id', () => {
    const ps = squad();
    const a = suggestRole(ps, 'freeKicker');
    expect(a?.player.playerId).toBe(DEREL); // skill 7 beats the 6s
    expect(a?.skillId).toBe(3);

    // equal skill 7: Akgun has only Shooter (16), Gencebay has Freekick (3) -> Freekick wins
    const tie = ps.map((p) => (p.playerId === AKGUN || p.playerId === GENCE ? { ...p, skill: 8 } : p.playerId === DEREL ? { ...p, specialSkills: [24, 11] } : p));
    const b = suggestRole(tie, 'freeKicker');
    expect(b?.player.playerId).toBe(GENCE);
    expect(b?.skillId).toBe(3);

    // same skill and same preference: the lower playerId
    const both = ps.map((p) => (p.playerId === GENCE ? { ...p, skill: 7 } : p));
    expect(suggestRole(both, 'freeKicker')?.player.playerId).toBe(DEREL); // 16960746 < 16960747
  });

  it('players outside the XI are never suggested', () => {
    const ps = squad().map((p) => (p.playerId === AYRANCI ? { ...p, specialSkills: [10], skill: 9 } : p));
    expect(byId(ps, AYRANCI).lineupPosition.id).toBe(5); // reserve
    expect(suggestRole(ps, 'captain')).toBeNull();
  });
});
