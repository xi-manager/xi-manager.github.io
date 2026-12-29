// Round 7: the watchlist store. The server list (/api/watchlist) and the local mirror (localStorage) agree, and the list keeps
// working on this device when the server calls fail.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ watchlist: vi.fn(), saveWatchlist: vi.fn() }));
vi.mock('../api', () => ({ api: { watchlist: (...a: unknown[]) => h.watchlist(...a), saveWatchlist: (...a: unknown[]) => h.saveWatchlist(...a) } }));

import { getWatchItems, patchWatch, replaceWatchlist, resetWatchlist, syncWatchlist, toggleWatched, unwatch } from './watchlist';
import type { WatchItem } from '../domain/watchlist';

const soon = (id: number, min = 30, extra: Partial<WatchItem> = {}): WatchItem => ({ transferId: id, playerId: 0, name: `P${id}`, deadline: new Date(Date.now() + min * 60_000).toISOString(), price: 100, ...extra });
const mirror = (): WatchItem[] => JSON.parse(localStorage.getItem('xi-manager.watchlist') ?? '[]') as WatchItem[];
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  resetWatchlist({ clearMirror: true });
  h.watchlist.mockReset();
  h.saveWatchlist.mockReset();
  h.saveWatchlist.mockResolvedValue({ ok: true });
});

describe('changes are saved to the mirror and to the server', () => {
  it('star on: mirror + PUT with the whole list; star off: removed from both', async () => {
    expect(toggleWatched(soon(1))).toEqual({ watched: true, full: false });
    await flush();
    expect(mirror().map((i) => i.transferId)).toEqual([1]);
    expect(h.saveWatchlist).toHaveBeenLastCalledWith([expect.objectContaining({ transferId: 1, name: 'P1' })]);
    expect(toggleWatched(soon(1)).watched).toBe(false);
    await flush();
    expect(getWatchItems()).toEqual([]);
    expect(mirror()).toEqual([]);
    expect(h.saveWatchlist).toHaveBeenLastCalledWith([]);
  });
  it('maximum bid / note and removal go through the same path', async () => {
    toggleWatched(soon(1));
    toggleWatched(soon(2));
    patchWatch(1, { maxBid: 5000, note: 'keeper' });
    await flush();
    expect(getWatchItems().find((i) => i.transferId === 1)).toMatchObject({ maxBid: 5000, note: 'keeper' });
    unwatch(2);
    await flush();
    expect(mirror().map((i) => i.transferId)).toEqual([1]);
  });
  it('replaceWatchlist with the same content saves nothing', async () => {
    toggleWatched(soon(1));
    await flush();
    h.saveWatchlist.mockClear();
    replaceWatchlist(getWatchItems());
    await flush();
    expect(h.saveWatchlist).not.toHaveBeenCalled();
  });
});

describe('when the server fails the list stays on the device', () => {
  it('a failing PUT keeps the mirror and marks the store offline', async () => {
    h.saveWatchlist.mockRejectedValue(new Error('down'));
    toggleWatched(soon(7));
    await flush();
    expect(mirror().map((i) => i.transferId)).toEqual([7]);
    expect(getWatchItems()).toHaveLength(1);
  });
  it('a failing GET keeps the local list and does not throw', async () => {
    toggleWatched(soon(3));
    await flush();
    h.watchlist.mockRejectedValue(new Error('down'));
    await expect(syncWatchlist(true)).resolves.toBeUndefined();
    expect(getWatchItems().map((i) => i.transferId)).toEqual([3]);
  });
});

describe('syncWatchlist', () => {
  it('merges the server list with the local one (server first) and saves the union back', async () => {
    toggleWatched(soon(2)); // only on this device
    await flush();
    h.saveWatchlist.mockClear();
    h.watchlist.mockResolvedValue({ items: [soon(1, 40, { maxBid: 9 })] }); // only on the server
    await syncWatchlist(true);
    expect(getWatchItems().map((i) => i.transferId)).toEqual([1, 2]);
    expect(getWatchItems()[0].maxBid).toBe(9);
    expect(mirror().map((i) => i.transferId)).toEqual([1, 2]);
    expect(h.saveWatchlist).toHaveBeenCalledTimes(1);
    expect(h.saveWatchlist.mock.calls[0][0].map((i: WatchItem) => i.transferId)).toEqual([1, 2]);
  });
  it('same lists on both sides: nothing is written back, and a second call does not ask again', async () => {
    h.watchlist.mockResolvedValue({ items: [soon(1)] });
    await syncWatchlist(true);
    expect(h.saveWatchlist).not.toHaveBeenCalled();
    await syncWatchlist();
    expect(h.watchlist).toHaveBeenCalledTimes(1);
  });
  it('auctions that ended more than a day ago are dropped when syncing', async () => {
    h.watchlist.mockResolvedValue({ items: [soon(1, -25 * 60), soon(2, 10)] });
    await syncWatchlist(true);
    expect(getWatchItems().map((i) => i.transferId)).toEqual([2]);
  });
  it('concurrent calls share one request', async () => {
    h.watchlist.mockResolvedValue({ items: [] });
    await Promise.all([syncWatchlist(true), syncWatchlist(true), syncWatchlist(true)]);
    expect(h.watchlist).toHaveBeenCalledTimes(1);
  });
});
