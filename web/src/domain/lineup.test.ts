import { describe, expect, it } from 'vitest';
import squadFx from '../../fixtures/squad.json';
import type { Player, SquadModel } from '../api/types';
import { SLOT, formationLabel, isInXI, sameLineup, setSlot, swapPlayers, validateLineup, withPlayers } from './lineup';

const squad = () => structuredClone(squadFx) as unknown as SquadModel;
const players = () => squad().playerList;
const byName = (ps: Player[], last: string) => ps.find((p) => p.name.lastName === last) as Player;

describe('validateLineup', () => {
  it('accepts the fixture lineup: 11 in the XI including a goalkeeper', () => {
    const ps = players();
    expect(ps.filter(isInXI)).toHaveLength(11);
    expect(validateLineup(ps)).toEqual([]);
    expect(formationLabel(ps)).toBe('4-3-3');
  });

  it('flags a missing goalkeeper', () => {
    const ps = players();
    const gk = byName(ps, 'Özer');
    const out = setSlot(ps, squad().positions, gk.playerId, SLOT.OUT);
    const bench = setSlot(out, squad().positions, byName(ps, 'Ayranci').playerId, SLOT.D); // 11 again, but no GK
    expect(validateLineup(bench)).toEqual([{ code: 'no_gk' }]);
  });

  it('flags an XI that does not have exactly 11 players', () => {
    const ps = players();
    const ten = setSlot(ps, squad().positions, byName(ps, 'Esen').playerId, SLOT.RESERVE);
    expect(validateLineup(ten)).toEqual([{ code: 'xi_count', count: 10 }]);
    const twelve = setSlot(ps, squad().positions, byName(ps, 'Ayranci').playerId, SLOT.F);
    expect(validateLineup(twelve)).toEqual([{ code: 'xi_count', count: 12 }]);
    expect(formationLabel(twelve)).toBeNull();
  });

  it('reports both problems together', () => {
    const ps = players().map((p) => ({ ...p, lineupPosition: { id: SLOT.OUT } }));
    expect(validateLineup(ps)).toEqual([{ code: 'xi_count', count: 0 }, { code: 'no_gk' }]);
  });
});

describe('swap and set slot', () => {
  it('swaps the slots of two players and leaves the others alone', () => {
    const ps = players();
    const a = byName(ps, 'Meydan'); // F
    const b = byName(ps, 'Ayranci'); // reserve
    const next = swapPlayers(ps, a.playerId, b.playerId);
    expect(byName(next, 'Meydan').lineupPosition.id).toBe(SLOT.RESERVE);
    expect(byName(next, 'Ayranci').lineupPosition.id).toBe(SLOT.F);
    expect(validateLineup(next)).toEqual([]);
    expect(byName(next, 'Budak').lineupPosition.id).toBe(SLOT.D);
    expect(sameLineup(ps, next)).toBe(false);
  });

  it('does not mutate its input', () => {
    const ps = players();
    const before = JSON.stringify(ps);
    swapPlayers(ps, byName(ps, 'Meydan').playerId, byName(ps, 'Ayranci').playerId);
    expect(JSON.stringify(ps)).toBe(before);
  });
});

describe('whole-model payload', () => {
  it('keeps every other field of the loaded model', () => {
    const model = squad();
    const edited = swapPlayers(model.playerList, byName(model.playerList, 'Meydan').playerId, byName(model.playerList, 'Ayranci').playerId);
    const payload = withPlayers(model, edited);
    expect(payload.team).toEqual(model.team);
    expect(payload.positions).toEqual(model.positions);
    expect(payload.trainingCost).toBe(model.trainingCost);
    expect(payload.playerList).toHaveLength(model.playerList.length);
    expect(byName(payload.playerList, 'Ayranci').lineupPosition.shortName).toBe('F'); // full position ref, as upstream expects
  });
});
