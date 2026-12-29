import { describe, expect, it } from 'vitest';
import { createMockApi } from '../api/mock';
import { FORMATIONS, optionsWith, sameTactics, setNumber, setToggle, toPayload } from './tactics';

describe('tactics round trip (mock client)', () => {
  it('GET model, change one field, POST the whole model, GET again', async () => {
    const api = createMockApi({ latency: 0, authenticated: true });
    const loaded = await api.tactics();
    expect(loaded.aggression).toBe(1);
    expect(loaded.defaultTactics).toBe(true);

    const edited = setToggle(setNumber(loaded, 'aggression', 2), 'pressure', true);
    expect(sameTactics(edited, loaded)).toBe(false);
    const payload = toPayload(edited);

    // the payload is the whole model: upstream spelling and read-only extras survive
    expect(Object.keys(payload).sort()).toEqual(Object.keys(loaded).sort());
    expect('formationPreperation' in payload).toBe(true);
    expect(payload.opponentPlayers).toHaveLength(loaded.opponentPlayers?.length ?? -1);

    const res = await api.updateTactics(payload);
    expect(res.success).toBe(true);

    const again = await api.tactics();
    expect(again.aggression).toBe(2);
    expect(again.pressure).toBe(true);
    expect(again.defaultTactics).toBe(false);
    expect(again.playStyle).toBe(loaded.playStyle);
  });

  it('keeps unknown current values selectable', () => {
    expect(optionsWith(FORMATIONS, 4411)).toContain(4411);
    expect(optionsWith([0, 1, 2], 1)).toEqual([0, 1, 2]);
  });
});
