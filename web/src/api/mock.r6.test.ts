// Round 6 calls of the mock: substitutions round trip, youth save / promote, sponsor date, press and logs.
import { describe, expect, it } from 'vitest';
import { createMockApi } from './mock';
import { parseSubs, subsBody, editOf } from '../domain/subs';
import { parseYouth, promoteBody, saveYouthBody } from '../domain/youth';
import { parseSponsor, collectState } from '../domain/sponsor';
import { parseCup } from '../domain/cup';
import { parseLog, parseNotificationCounts } from '../domain/feed';
import { parseHistory } from '../domain/history';
import { parsePress } from '../domain/press';

const mk = () => createMockApi({ latency: 0, authenticated: true });

describe('mock round 6', () => {
  it('substitutions: only for the next game, and the whole-model write persists', async () => {
    const api = mk();
    const squad = await api.squad();
    const gameId = (squad.game as { gameId: number }).gameId;
    await expect(api.substitutions(gameId + 1)).rejects.toThrow('no upcoming game');
    const model = parseSubs(await api.substitutions(gameId));
    expect(model?.subs).toEqual([]);
    const edit = editOf(model as NonNullable<typeof model>);
    edit.subs = [{ minute: 60, playerOutId: 9010, playerInId: 9015, type: 0 }];
    expect((await api.updateSubstitutions(subsBody(model as NonNullable<typeof model>, edit))).success).toBe(true);
    expect(parseSubs(await api.substitutions(gameId))?.subs).toEqual([{ minute: 60, playerInId: 9015, playerOutId: 9010, type: 0 }]);
    // like the game: the player going out must be in the XI
    edit.subs = [{ minute: 60, playerOutId: 9012, playerInId: 9015, type: 0 }];
    const res = await api.updateSubstitutions(subsBody(model as NonNullable<typeof model>, edit));
    expect(res.success).toBe(false);
    expect(res.errorMessage).toContain('starting eleven');
  });

  it('youth: the investment is saved, a promotion costs 30 000 and adds a player to the squad', async () => {
    const api = mk();
    const raw = await api.youth();
    const y = parseYouth(raw);
    expect(y?.youths).toHaveLength(1);
    expect((await api.saveYouthAcademy(saveYouthBody(raw, 2, 3) as Record<string, unknown>)).success).toBe(true);
    const saved = parseYouth(await api.youth());
    expect([saved?.investmentId, saved?.talentTypeId]).toEqual([2, 3]);
    const before = await api.economy();
    const count = (await api.squad()).playerList.length;
    expect((await api.promoteYouth(promoteBody(y?.youths[0].player.playerId as number))).success).toBe(true);
    expect((await api.economy()).balance).toBe(before.balance - 30000);
    expect((await api.squad()).playerList).toHaveLength(count + 1);
    expect(parseYouth(await api.youth())?.youths).toEqual([]);
    expect((await api.promoteYouth(1)).success).toBe(false);
  });

  it('sponsor, cup, logs, history and press answer in their real shapes', async () => {
    const api = mk();
    const s = parseSponsor(await api.checkSponsorActivity());
    expect(s && collectState(s, Date.now())).toBe('waiting');
    expect(parseCup(await api.cup())?.empty).toBe(true);
    expect(parseLog(await api.leagueLog())?.length).toBe(5);
    expect(parseLog(await api.teamLog(310))).toHaveLength(1);
    expect(parseLog(await api.teamLog(500))).toEqual([]);
    expect(parseHistory(await api.transferHistory())?.bought).toHaveLength(4);
    expect(parsePress(await api.pressList())).toHaveLength(3);
    expect(parseNotificationCounts(await api.teamMenuItems())).toEqual({ 200: 1, 310: 1 });
    expect((await api.readNotifications(310)).success).toBe(true);
    expect(parseNotificationCounts(await api.teamMenuItems())).toEqual({ 200: 1 });
  });
});
