import { beforeEach, describe, expect, it } from 'vitest';
import { isSeen, loadSeen, markSeen, saveSeen, unseenGames } from './seen';

beforeEach(() => localStorage.clear());

describe('seen match reports', () => {
  it('is null (never initialised) before the first save, and nothing is seen', () => {
    expect(loadSeen(1)).toBeNull();
    expect(isSeen(1, 100)).toBe(false);
  });

  it('round-trips a set of ids, stored as plain numbers under xi-manager.seen.<teamId>', () => {
    saveSeen(1, new Set([5, 6]));
    expect([...(loadSeen(1) as Set<number>)]).toEqual([5, 6]);
    expect(JSON.parse(localStorage.getItem('xi-manager.seen.1') as string)).toEqual([5, 6]);
  });

  it('keeps one list per team', () => {
    markSeen(1, 10);
    markSeen(2, 20);
    expect(isSeen(1, 10)).toBe(true);
    expect(isSeen(1, 20)).toBe(false);
    expect(isSeen(2, 20)).toBe(true);
  });

  it('markSeen creates the list on first use and is idempotent', () => {
    markSeen(1, 7);
    markSeen(1, 7);
    markSeen(1, 8);
    expect([...(loadSeen(1) as Set<number>)].sort()).toEqual([7, 8]);
  });

  it('drops anything that is not a number, and survives corrupt or unexpected JSON', () => {
    localStorage.setItem('xi-manager.seen.1', JSON.stringify([1, 'two', null, 3, { a: 1 }]));
    expect([...(loadSeen(1) as Set<number>)]).toEqual([1, 3]);
    localStorage.setItem('xi-manager.seen.1', '{not json');
    expect(loadSeen(1)).toBeNull();
    localStorage.setItem('xi-manager.seen.1', '{"a":1}');
    expect([...(loadSeen(1) as Set<number>)]).toEqual([]);
  });

  it('keeps only the 200 most recent ids', () => {
    saveSeen(1, new Set(Array.from({ length: 250 }, (_, i) => i + 1)));
    const s = loadSeen(1) as Set<number>;
    expect(s.size).toBe(200);
    expect(s.has(1)).toBe(false);
    expect(s.has(51)).toBe(true);
    expect(s.has(250)).toBe(true);
  });
});

describe('unseenGames', () => {
  const played = [{ gameId: 1 }, { gameId: 2 }, { gameId: 3 }];

  it('first run (no baseline): nothing is new, so old results do not flood the banner', () => {
    expect(unseenGames(played, null)).toEqual([]);
  });

  it('returns the played games not in the seen set, in order', () => {
    expect(unseenGames(played, new Set([2]))).toEqual([{ gameId: 1 }, { gameId: 3 }]);
    expect(unseenGames(played, new Set([1, 2, 3]))).toEqual([]);
    expect(unseenGames(played, new Set())).toEqual(played);
  });
});
