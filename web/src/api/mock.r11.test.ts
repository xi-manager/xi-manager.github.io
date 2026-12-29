// Round 7 in the mock: GET /api/history (+ snapshot=1) and the watchlist, the same behaviour as the BFF endpoints.
import { describe, expect, it } from 'vitest';
import { createMockApi } from './mock';
import { ApiError } from './http';

const TEAM = 1000001;
const make = () => createMockApi({ latency: 0, authenticated: true });

describe('mock history', () => {
  it('starts empty, "snapshot" adds one point with the squad and the funds, the next call returns it', async () => {
    const api = make();
    expect(await api.history(TEAM)).toEqual({ teamId: TEAM, series: [] });
    const first = await api.history(TEAM, true);
    expect(first.series).toHaveLength(1);
    const p = first.series[0];
    expect(p.players.length).toBeGreaterThan(10);
    expect(p.players[0]).toEqual(expect.objectContaining({ id: expect.any(Number), n: expect.any(String), skill: expect.any(Number), form: expect.any(Number), slot: expect.any(Number), pos: expect.any(Number) }));
    expect(typeof p.funds).toBe('number');
    expect(p.day).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect((await api.history(TEAM)).series).toHaveLength(1); // a plain read does not add points
    expect((await api.history(TEAM, true)).series).toHaveLength(2);
  });
  it('a team that is not mine is refused, and so is a logged-out caller', async () => {
    await expect(make().history(999)).rejects.toMatchObject({ status: 403 });
    const out = createMockApi({ latency: 0, authenticated: false });
    await expect(out.history(TEAM)).rejects.toBeInstanceOf(ApiError);
  });
});

describe('mock watchlist', () => {
  it('saves and returns what was saved (a copy)', async () => {
    const api = make();
    expect(await api.watchlist()).toEqual({ items: [] });
    const items = [{ transferId: 1, name: 'A' }];
    await api.saveWatchlist(items);
    items.push({ transferId: 2, name: 'B' });
    expect((await api.watchlist()).items).toEqual([{ transferId: 1, name: 'A' }]);
  });
  it('refuses more than 200 items or more than 40 KB', async () => {
    const api = make();
    await expect(api.saveWatchlist(Array.from({ length: 201 }, (_, i) => ({ transferId: i })))).rejects.toMatchObject({ status: 400 });
    await expect(api.saveWatchlist([{ blob: 'x'.repeat(41 * 1024) }])).rejects.toMatchObject({ status: 400 });
  });
});
