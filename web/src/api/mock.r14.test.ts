// Round 7e: the in-memory mock of the betting calls (betRound, lastBetRound, placeBet) and the HTTP client's wire format.
// The mock must behave like the verified real calls and the BFF guards: every game, once, 428 on a wrong stake, money check.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, httpApi } from './http';
import { createMockApi } from './mock';
import type { BetRoundModel, PlaceBetBody } from './types';

const fresh = () => createMockApi({ latency: 0, authenticated: true });
const all = (r: BetRoundModel, pick: 1 | 2 | 3 = 1): PlaceBetBody => ({ roundId: r.betRoundID, choices: Object.fromEntries(r.games.map((g) => [String(g.gameId), pick])) });

describe('mock: betRound / lastBetRound', () => {
  it('an open round of 5 games with the deadline in the future, nothing bet yet, the stake fixed by the game', async () => {
    const r = await fresh().betRound();
    expect(r.games).toHaveLength(5);
    expect(r.betable).toBe(true);
    expect(r.roundPlayed).toBe(false);
    expect(new Date(r.betStop).getTime()).toBeGreaterThan(Date.now());
    expect(r.maxBet).toBe(100_000);
    expect(r.pot).toBe(0);
    expect(r.betCount).toBe(0);
    expect(r.games.every((g) => g.yourBet === 0 && g.played === false)).toBe(true);
    expect(r.games[0].totalBets).toEqual({ Home: 0, Draw: 0, Away: 0 }); // capitalised keys, like the game
  });
  it('the last round is played, has scores, my picks and winners', async () => {
    const r = await fresh().lastBetRound();
    expect(r.betRoundID).toBeGreaterThan(0);
    expect(r.roundPlayed).toBe(true);
    expect(r.games.every((g) => g.played && g.yourBet > 0)).toBe(true);
    expect(r.winners?.length).toBeGreaterThan(0);
  });
  it('needs a login', async () => {
    await expect(createMockApi({ latency: 0, authenticated: false }).betRound()).rejects.toBeInstanceOf(ApiError);
  });
});

describe('mock: placeBet', () => {
  it('bets on every game: sets yourBet, closes the round, the pot grows by the stake, the money leaves the balance, the new round comes back', async () => {
    const api = fresh();
    const r = await api.betRound();
    const before = (await api.economy()).balance;
    const res = await api.placeBet({ roundId: r.betRoundID, choices: Object.fromEntries(r.games.map((g, i) => [String(g.gameId), ((i % 3) + 1) as 1 | 2 | 3])) }, 100_000);
    expect(res.success).toBe(true);
    const nr = res.resultObjects?.betRound as BetRoundModel;
    expect(nr.betable).toBe(false);
    expect(nr.pot).toBe(100_000);
    expect(nr.betCount).toBe(1);
    expect(nr.games.map((g) => g.yourBet)).toEqual([1, 2, 3, 1, 2]);
    expect(nr.games[0].totalBets?.Home).toBe(1);
    expect((await api.economy()).balance).toBe(before - 100_000);
    expect((await api.betRound()).games.every((g) => g.yourBet > 0)).toBe(true);
  });
  it('a missing game, an unknown game, a pick that is not 1 / 2 / 3 or a bad body is a 400', async () => {
    const api = fresh();
    const r = await api.betRound();
    const full = all(r);
    const missing = { roundId: r.betRoundID, choices: { ...full.choices } };
    delete missing.choices[String(r.games[0].gameId)];
    await expect(api.placeBet(missing, 100_000)).rejects.toMatchObject({ status: 400 });
    await expect(api.placeBet({ ...full, choices: { ...full.choices, '999': 1 } }, 100_000)).rejects.toMatchObject({ status: 400 });
    await expect(api.placeBet({ ...full, choices: { ...full.choices, [String(r.games[0].gameId)]: 4 as never } }, 100_000)).rejects.toMatchObject({ status: 400 });
    await expect(api.placeBet({ roundId: 'x' } as never, 100_000)).rejects.toMatchObject({ status: 400 });
    expect((await api.betRound()).betable).toBe(true); // nothing was bet
  });
  it('a wrong stake is a 428 carrying the real price, and nothing is bet', async () => {
    const api = fresh();
    const r = await api.betRound();
    const err = await api.placeBet(all(r), 1).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(428);
    expect((err as ApiError).data).toMatchObject({ price: 100_000 });
    expect((await api.betRound()).betCount).toBe(0);
  });
  it('once per round (409) and a changed round is a 409 too', async () => {
    const api = fresh();
    const r = await api.betRound();
    await api.placeBet(all(r), 100_000);
    await expect(api.placeBet(all(r, 2), 100_000)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/already bet/) });
    await expect(fresh().placeBet({ ...all(r), roundId: 1 }, 100_000)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/round changed/) });
  });
  it('a round past its deadline is not open (409)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const api = fresh();
      const r = await api.betRound();
      vi.setSystemTime(new Date(new Date(r.betStop).getTime() + 1000));
      await expect(api.placeBet(all(r), 100_000)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/not open/) });
    } finally {
      vi.useRealTimers();
    }
  });
  it('without enough money the game answers success:false with its text and nothing changes', async () => {
    const api = fresh();
    const r = await api.betRound();
    // spend the balance down with training camps (25 000 per player) until less than the stake is left
    const ids = (await api.squad()).playerList.map((p) => p.playerId);
    for (let guard = 0; guard < 2000; guard++) {
      const bal = (await api.economy()).balance;
      if (bal < 100_000) break;
      const n = Math.min(18, ids.length, Math.ceil((bal - 99_999) / 25_000));
      expect((await api.trainPlayer(ids.slice(0, n))).success).toBe(true);
    }
    expect((await api.economy()).balance).toBeLessThan(100_000);
    const res = await api.placeBet(all(r), 100_000);
    expect(res.success).toBe(false);
    expect(res.errorMessage).toBeTruthy();
    expect((await api.betRound()).betable).toBe(true);
  });
  it('a new mock starts clean (no state leaks between instances)', async () => {
    const a = fresh();
    await a.placeBet(all(await a.betRound()), 100_000);
    expect((await fresh().betRound()).betable).toBe(true);
  });
});

describe('http client: wire format of the bets calls', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('betRound / lastBetRound are GETs of /api/x/…; placeBet is POST /api/bet/place with the exact body and X-Confirm-Bet', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'content-type': 'application/json' } });
      }),
    );
    await httpApi.betRound();
    await httpApi.lastBetRound();
    await httpApi.placeBet({ roundId: 20807, choices: { '1': 1, '2': 3 } }, 100_000);
    expect(calls[0].url).toBe('/api/x/betRound');
    expect(calls[0].init.method).toBe('GET');
    expect(calls[1].url).toBe('/api/x/lastBetRound');
    expect(calls[2].url).toBe('/api/bet/place');
    expect(calls[2].init.method).toBe('POST');
    expect(JSON.parse(String(calls[2].init.body))).toEqual({ roundId: 20807, choices: { '1': 1, '2': 3 } });
    expect(calls[2].init.headers).toMatchObject({ 'X-Confirm-Bet': '100000', 'Content-Type': 'application/json' });
  });
  it('a 428 keeps the body (the real price) on the ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'confirmation required', price: 120_000 }), { status: 428, headers: { 'content-type': 'application/json' } })));
    const e = await httpApi.placeBet({ roundId: 1, choices: { '1': 1 } }, 100_000).catch((x: unknown) => x);
    expect((e as ApiError).status).toBe(428);
    expect((e as ApiError).data).toMatchObject({ price: 120_000 });
  });
});
