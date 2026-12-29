import { describe, expect, it } from 'vitest';
import tacticsFixture from '../../fixtures/tactics.json';
import { createMockApi } from '../api/mock';
import type { TacticsModel } from '../api/types';
import { currentWinLevel, sameTactics, setToggle, setWinMoney, toPayload, winMoneyMode } from './tactics';

const model = (): TacticsModel => structuredClone(tacticsFixture) as unknown as TacticsModel;

describe('winMoney levels (real shape: [{id, amount}], level 0 = no bonus)', () => {
  it('assumes the stored value is the level id; falls back to "amount" only when the value matches an amount and no id', () => {
    const levels = model().winMoneyLevels;
    expect(winMoneyMode(levels, 0)).toBe('id');
    expect(winMoneyMode(levels, 2)).toBe('id');
    expect(winMoneyMode(levels, 20)).toBe('id'); // an id AND not an amount
    expect(winMoneyMode(levels, 100000)).toBe('amount');
    expect(winMoneyMode(levels, 777)).toBe('id'); // unknown value: keep the id convention
    expect(winMoneyMode(undefined, 5)).toBe('id');
  });

  it('finds the selected level in either convention', () => {
    const levels = model().winMoneyLevels;
    expect(currentWinLevel(levels, 3)).toEqual({ id: 3, amount: 150000 });
    expect(currentWinLevel(levels, 150000)).toEqual({ id: 3, amount: 150000 });
    expect(currentWinLevel(levels, 777)).toBeUndefined();
    expect(currentWinLevel(levels, 0)).toEqual({ id: 0, amount: 0 });
  });

  it('setWinMoney writes the id (or the amount when the server evidently stores amounts); unknown levels change nothing', () => {
    const m = model();
    expect(setWinMoney(m, 4).winMoney).toBe(4);
    expect(setWinMoney({ ...m, winMoney: 100000 }, 4).winMoney).toBe(200000);
    expect(setWinMoney(m, 999)).toBe(m);
    expect(m.winMoney).toBe(0); // not mutated
  });
});

describe('cheat + winMoney round trip in the tactics payload (mock client)', () => {
  it('POSTs the whole model with cheat and winMoney changed, keeps the levels and the opponent players', async () => {
    const api = createMockApi({ latency: 0, authenticated: true });
    const loaded = await api.tactics();
    expect(loaded.cheat).toBe(false);
    expect(loaded.winMoney).toBe(0);
    expect(loaded.winMoneyLevels).toHaveLength(21);

    const edited = setWinMoney(setToggle(loaded, 'cheat', true), 3);
    expect(sameTactics(edited, loaded)).toBe(false);
    const payload = toPayload(edited);
    expect(payload.cheat).toBe(true);
    expect(payload.winMoney).toBe(3);
    expect(Object.keys(payload).sort()).toEqual(Object.keys(loaded).sort());
    expect(payload.winMoneyLevels).toEqual(loaded.winMoneyLevels);
    expect(payload.opponentPlayers).toHaveLength(13);

    expect((await api.updateTactics(payload)).success).toBe(true);
    const again = await api.tactics();
    expect(again.cheat).toBe(true);
    expect(again.winMoney).toBe(3);
    expect(currentWinLevel(again.winMoneyLevels, again.winMoney)?.amount).toBe(150000);
  });
});
