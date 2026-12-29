// Round 6e calls of the mock: behaviour copied from the verified real answers and from the BFF guards (switch, exact price header, cap).
import { describe, expect, it } from 'vitest';
import { ApiError } from './http';
import { createMockApi } from './mock';
import { parseLastFive } from '../domain/insights';
import { parseCanvas } from '../domain/canvas';
import { PAID_ACK } from './types';

const mk = () => createMockApi({ latency: 0, authenticated: true });
const fails = async (p: Promise<unknown>): Promise<ApiError> => {
  try {
    await p;
  } catch (e) {
    return e as ApiError;
  }
  throw new Error('expected a failure');
};

describe('mock round 6e: wallet and the paid switch', () => {
  it('starts with paid actions OFF; turning them ON needs the acknowledgement string, OFF does not', async () => {
    const api = mk();
    expect(await api.wallet()).toMatchObject({ xcoins: 300, paidActions: false, paidForcedByServer: false, paidDailyCap: 20, spentToday: 0 });
    expect((await fails(api.paidSettings({ enabled: true }))).status).toBe(428);
    expect((await api.wallet()).paidActions).toBe(false);
    expect((await fails(api.paidSettings({ enabled: true, acknowledge: PAID_ACK, dailyCap: 500 }))).status).toBe(400);
    expect(await api.paidSettings({ enabled: true, acknowledge: PAID_ACK, dailyCap: 30 })).toEqual({ paidActions: true, paidForcedByServer: false, paidDailyCap: 30 });
    expect(await api.paidSettings({ enabled: false })).toMatchObject({ paidActions: false });
  });
});

describe('mock round 6e: paid rename and canvas', () => {
  it('rename: 403 while off, 428 with the real price without the header, success with it; the cap answers 429', async () => {
    const api = mk();
    const squad = await api.squad();
    const id = squad.playerList[0].playerId;
    expect((await fails(api.changePlayerName({ playerId: id, name: 'Rui Costa' }, 5))).status).toBe(403);
    await api.paidSettings({ enabled: true, acknowledge: PAID_ACK, dailyCap: 8 });
    const wrong = await fails(api.changePlayerName({ playerId: id, name: 'Rui Costa' }, 4));
    expect(wrong.status).toBe(428);
    expect((wrong.data as { price: number }).price).toBe(5);
    expect(await api.changePlayerName({ playerId: id, name: 'Rui Costa' }, 5)).toMatchObject({ success: true });
    expect((await api.squad()).playerList.find((p) => p.playerId === id)?.name.fullName).toBe('Rui Costa');
    expect(await api.wallet()).toMatchObject({ xcoins: 295, spentToday: 5 });
    expect((await fails(api.changePlayerName({ playerId: id, name: 'Rui Silva' }, 5))).status).toBe(429); // 5 + 5 > 8
  });

  it('canvas: free parts save without a header; an unlock needs the switch, the exact total and the cap; unlocked parts are free afterwards', async () => {
    const api = mk();
    const opts = parseCanvas(await api.canvasOptions(1));
    expect(opts?.groups).toHaveLength(4);
    const base = opts!.groups[0];
    const paid = base.items.find((i) => i.cost > 0 && !i.unlocked)!;
    const free = base.items.find((i) => i.cost === 0)!;
    const col = base.colorIds[1];
    expect(await api.canvasSave({ type: 1, items: [{ type: base.type, id: free.id, colorId: col }] })).toEqual({ success: true });
    expect((await fails(api.canvasSave({ type: 1, items: [{ type: base.type, id: free.id, colorId: 9999 }] }))).status).toBe(400); // colour outside group.colorIds
    const body = { type: 1, items: [{ type: base.type, id: paid.id, colorId: col }] };
    expect((await fails(api.canvasSave(body, paid.cost))).status).toBe(403); // switch off
    await api.paidSettings({ enabled: true, acknowledge: PAID_ACK });
    expect((await fails(api.canvasSave(body))).status).toBe(428);
    expect((await fails(api.canvasSave(body, paid.cost + 1))).status).toBe(428);
    expect(await api.canvasSave(body, paid.cost)).toEqual({ success: true });
    expect(await api.wallet()).toMatchObject({ xcoins: 300 - paid.cost, spentToday: paid.cost });
    // back to the free one and to the paid one again: now it is unlocked, so no header is needed
    await api.canvasSave({ type: 1, items: [{ type: base.type, id: free.id }] });
    expect(await api.canvasSave({ type: 1, items: [{ type: base.type, id: paid.id }] })).toEqual({ success: true });
    expect((await api.wallet()).spentToday).toBe(paid.cost);
    expect(parseCanvas(await api.canvasOptions(3))?.groups).toHaveLength(4); // type 3 answers like the kit
  });
});

describe('mock round 6e: press, reports, evaluation', () => {
  it('press: one article a day (the second is a 429 with a clear message), 200 000 bonus for 250+ characters, comments and kudos', async () => {
    const api = mk();
    const before = (await api.economy()).balance;
    const res = await api.pressWrite({ title: 'Hello league', content: 'x'.repeat(260) });
    expect(res).toMatchObject({ success: true, resultObjects: { econ: 200000 } });
    expect((await api.economy()).balance).toBe(before + 200000);
    const err = await fails(api.pressWrite({ title: 'Again', content: 'y' }));
    expect(err.status).toBe(429);
    expect(err.message).toContain('daily limit reached');
    const list = (await api.pressList()) as { press: { title: string }[] };
    expect(list.press[0].title).toBe('Hello league');
    expect(await api.pressComment({ pressId: 1, text: 'Nice' })).toEqual({ success: true });
    expect(await api.kudos(1)).toEqual({ success: true });
  });

  it('tactics report: 35 000 game money, then the list carries it', async () => {
    const api = mk();
    const before = (await api.economy()).balance;
    const answer = await api.buyTacticsReport(20000002);
    expect(answer).toHaveProperty('homeTacticsReport');
    expect(answer).toHaveProperty('awayTacticsReport');
    expect((await api.economy()).balance).toBe(before - 35000);
    await api.buyTacticsReport(20000002); // again: not charged twice
    expect((await api.economy()).balance).toBe(before - 35000);
    const five = parseLastFive(await api.lastFive(1000006));
    expect(five?.games.filter((g) => g.reports !== null).map((g) => g.gameId)).toEqual([20000002]);
    expect((await api.buyTacticsReport(1)) as { success: boolean }).toMatchObject({ success: false });
  });

  it('evaluate: transfer says it can be evaluated; after the call it is marked and carries the revealed data', async () => {
    const api = mk();
    const t1 = (await api.transfer(14274497)) as { evaluatableStatus: { success: boolean }; evaluated: boolean; evaluationCost: number };
    expect(t1).toMatchObject({ evaluatableStatus: { success: true }, evaluated: false, evaluationCost: 19250 });
    const before = (await api.economy()).balance;
    const ev = (await api.evaluate(14274497)) as { evaluatedPlayer: { confirmedSkill: number; compatAngle: number } };
    expect(ev.evaluatedPlayer.confirmedSkill).toBe(8);
    expect((await api.economy()).balance).toBe(before - 19250);
    const t2 = (await api.transfer(14274497)) as { evaluated: boolean; evaluatedPlayer?: unknown };
    expect(t2.evaluated).toBe(true);
    expect(t2.evaluatedPlayer).toBeTruthy();
  });
});
