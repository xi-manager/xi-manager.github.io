import { describe, expect, it } from 'vitest';
import squadFixture from '../../fixtures/squad.json';
import type { Player } from '../api/types';
import { tacticHelper, xiOf } from './tacticHelper';

const squad = (): Player[] => structuredClone(squadFixture.playerList) as unknown as Player[];
const row = (rows: ReturnType<typeof tacticHelper>, skillId: number) => rows.find((r) => r.skillId === skillId);

describe('tactic helper counts (XI of the loaded squad only)', () => {
  it('lists the five related skills with the settings they relate to', () => {
    const rows = tacticHelper(squad());
    expect(rows.map((r) => [r.skillId, r.settings])).toEqual([
      [11, ['cheat']],
      [12, ['aggression']],
      [6, ['pressure', 'aggression']],
      [9, ['winMoney']],
      [17, ['longball']],
    ]);
  });

  it('counts the XI players that have each skill (fixture XI)', () => {
    const rows = tacticHelper(squad());
    expect(row(rows, 11)?.count).toBe(2); // Cheater: Ozer (GK) and Derelioglu
    expect(row(rows, 11)?.players.map((p) => p.name.fullName)).toEqual(['Yaman Derelioglu', 'Batuhan Özer']); // best skill first
    expect(row(rows, 12)?.count).toBe(0); // Tough
    expect(row(rows, 6)?.count).toBe(0); // Stamina
    expect(row(rows, 9)?.count).toBe(0); // MoneyMan
    expect(row(rows, 17)?.count).toBe(1); // Header: Cetinkaya
  });

  it('reserves and players out of the lineup do not count', () => {
    const ps = squad().map((p) => (p.playerId === 16762509 ? { ...p, specialSkills: [11, 9] } : p)); // the reserve
    expect(xiOf(ps)).toHaveLength(11);
    const rows = tacticHelper(ps);
    expect(row(rows, 11)?.count).toBe(2);
    expect(row(rows, 9)?.count).toBe(0);
  });

  it('follows a changed lineup', () => {
    const ps = squad().map((p) => (p.playerId === 16762509 ? { ...p, specialSkills: [9], lineupPosition: { id: 4 } } : p.playerId === 16960749 ? { ...p, lineupPosition: { id: 5 } } : p));
    expect(row(tacticHelper(ps), 9)?.count).toBe(1);
  });

  it('empty squad: every count is 0', () => {
    expect(tacticHelper([]).every((r) => r.count === 0 && r.players.length === 0)).toBe(true);
  });
});
