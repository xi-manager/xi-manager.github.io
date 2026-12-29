// Round 7: watchlist rules (pure functions): parsing, toggling, deadline reminders, price against the owner's ceiling, limits.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_WATCH_ITEMS,
  REMIND_WINDOW_MS,
  dueSoon,
  ended,
  fitLimits,
  itemFromMarket,
  leftParts,
  loadLocalWatchlist,
  mergeWatchlists,
  normaliseWatchlist,
  priceStatus,
  pruneEnded,
  refreshFromMarket,
  saveLocalWatchlist,
  sortWatch,
  suggestedBid,
  toggleWatch,
  updateWatch,
  type WatchItem,
} from './watchlist';

const NOW = Date.parse('2026-12-29T12:00:00Z');
const at = (min: number): string => new Date(NOW + min * 60_000).toISOString();
const item = (id: number, endsInMin: number, extra: Partial<WatchItem> = {}): WatchItem => ({ transferId: id, playerId: 0, name: `P${id}`, deadline: at(endsInMin), price: 1000, ...extra });

describe('normaliseWatchlist', () => {
  it('keeps good entries, drops bad ones and duplicates, trims the note', () => {
    const out = normaliseWatchlist({ items: [item(1, 30, { note: '  keeper  ', maxBid: 1500.4 }), item(1, 99), { transferId: 'x', name: 'bad' }, null, { transferId: 2 }, item(3, 10)] });
    expect(out.map((i) => i.transferId)).toEqual([1, 3]);
    expect(out[0]).toMatchObject({ note: 'keeper', maxBid: 1500 });
    expect(normaliseWatchlist('nonsense')).toEqual([]);
    expect(normaliseWatchlist([item(5, 1)])).toHaveLength(1); // a bare array works too
  });
  it('never more than 200 items', () => {
    const many = Array.from({ length: 260 }, (_, i) => item(i + 1, 60));
    expect(normaliseWatchlist(many)).toHaveLength(MAX_WATCH_ITEMS);
  });
});

describe('toggle, update, merge', () => {
  it('toggle adds first and removes on the second tap; a full list refuses to grow', () => {
    const a = toggleWatch([], item(1, 30));
    expect(a).toMatchObject({ watched: true, full: false });
    expect(a.items.map((i) => i.transferId)).toEqual([1]);
    expect(toggleWatch(a.items, item(2, 30)).items.map((i) => i.transferId)).toEqual([2, 1]); // newest first
    expect(toggleWatch(a.items, item(1, 30))).toMatchObject({ watched: false, items: [] });
    const full = Array.from({ length: MAX_WATCH_ITEMS }, (_, i) => item(i + 1, 60));
    const r = toggleWatch(full, item(999, 60));
    expect(r.full).toBe(true);
    expect(r.items).toBe(full);
  });
  it('maximum bid and note: set, clear, ignore nonsense', () => {
    let list = [item(1, 30)];
    list = updateWatch(list, 1, { maxBid: 2500, note: 'good' });
    expect(list[0]).toMatchObject({ maxBid: 2500, note: 'good' });
    list = updateWatch(list, 1, { maxBid: NaN });
    expect(list[0].maxBid).toBeUndefined();
    list = updateWatch(list, 1, { note: '   ' });
    expect(list[0].note).toBeUndefined();
    expect(updateWatch(list, 77, { maxBid: 5 })).toEqual(list);
  });
  it('merge: the primary list wins, the other adds what is missing', () => {
    const m = mergeWatchlists([item(1, 30, { maxBid: 9 })], [item(1, 30), item(2, 40)]);
    expect(m.map((i) => i.transferId)).toEqual([1, 2]);
    expect(m[0].maxBid).toBe(9);
  });
  it('itemFromMarket keeps the small record', () => {
    const w = itemFromMarket({ transferId: 5, playerId: 0, name: { fullName: 'Name' }, deadline: at(5), price: 700, skill: 6, age: 22, prefPlayPosition: { id: 3 } });
    expect(w).toEqual({ transferId: 5, playerId: 0, name: 'Name', deadline: at(5), price: 700, skill: 6, age: 22, pos: 3 });
  });
});

describe('reminders: an auction that ends in less than 1 hour', () => {
  const list = [item(1, 59), item(2, 60), item(3, 5), item(4, -1), item(5, 180), item(6, 0)];
  it('dueSoon: strictly inside (now, now + 1 h), soonest first; ended ones never remind', () => {
    expect(REMIND_WINDOW_MS).toBe(3_600_000);
    expect(dueSoon(list, NOW).map((i) => i.transferId)).toEqual([3, 1]);
  });
  it('a missing or bad date never reminds', () => {
    expect(dueSoon([item(9, 10, { deadline: '' }), item(8, 10, { deadline: 'nope' })], NOW)).toEqual([]);
  });
  it('ended / pruneEnded / sortWatch', () => {
    expect(ended(list, NOW).map((i) => i.transferId)).toEqual([4, 6]);
    const old = [item(1, 30), item(2, -25 * 60), item(3, -60)];
    expect(pruneEnded(old, NOW).map((i) => i.transferId)).toEqual([1, 3]); // ended more than 24 h ago is dropped
    expect(sortWatch(list, NOW).map((i) => i.transferId)).toEqual([3, 1, 2, 5, 6, 4]); // active by deadline, then ended (latest end first)
  });
  it('leftParts', () => {
    expect(leftParts(item(1, 125), NOW)).toMatchObject({ done: false, days: 0, hours: 2, minutes: 5 });
    expect(leftParts(item(1, 3 * 1440 + 60), NOW)).toMatchObject({ days: 3, hours: 1 });
    expect(leftParts(item(1, -5), NOW).done).toBe(true);
    expect(leftParts(item(1, 5, { deadline: '' }), NOW).unknown).toBe(true);
  });
});

describe('price against the ceiling', () => {
  it('status and the starting bid', () => {
    expect(priceStatus(item(1, 5))).toBe('noMax');
    expect(priceStatus(item(1, 5, { maxBid: 2000 }))).toBe('below');
    expect(priceStatus(item(1, 5, { maxBid: 1000 }))).toBe('atMax');
    expect(priceStatus(item(1, 5, { maxBid: 900 }))).toBe('over');
    expect(suggestedBid(item(1, 5, { maxBid: 2000 }))).toBe(1000);
    expect(suggestedBid(item(1, 5, { maxBid: 900 }))).toBeNull(); // the ceiling wins
    expect(suggestedBid({ ...item(1, 5), price: undefined })).toBeNull();
  });
  it('refreshFromMarket updates price and deadline of listings found, nothing else', () => {
    const l = [item(1, 30, { maxBid: 5 }), item(2, 30)];
    const next = refreshFromMarket(l, [{ transferId: 1, price: 1200, deadline: at(20) }]);
    expect(next[0]).toMatchObject({ price: 1200, deadline: at(20), maxBid: 5 });
    expect(next[1]).toBe(l[1]);
    expect(refreshFromMarket(l, [{ transferId: 1, price: 1000, deadline: at(30) }])).toBe(l); // nothing changed: same array
  });
});

describe('limits and the local mirror', () => {
  beforeEach(() => localStorage.clear());
  it('fitLimits drops the oldest entries to stay under 40 KB', () => {
    const fat = Array.from({ length: 200 }, (_, i) => item(i + 1, 60, { note: 'x'.repeat(80), name: 'N'.repeat(60) }));
    const fit = fitLimits(fat);
    expect(JSON.stringify({ items: fit }).length).toBeLessThanOrEqual(40 * 1024);
    expect(fit[0].transferId).toBe(1); // the newest (first) are kept
  });
  it('saves and loads the mirror; a broken mirror gives an empty list', () => {
    saveLocalWatchlist([item(1, 30)]);
    expect(loadLocalWatchlist().map((i) => i.transferId)).toEqual([1]);
    localStorage.setItem('xi-manager.watchlist', '{not json');
    expect(loadLocalWatchlist()).toEqual([]);
  });
});
