import { afterEach, describe, expect, it } from 'vitest';
import { allReady, missing, readiness, unknown } from './readiness';
import { markOpponentSeen, wasOpponentSeen } from './opponentSeen';

afterEach(() => localStorage.clear());

describe('readiness', () => {
  const ok = { lineupIssues: 0, tacticsDefault: false, subsPlanned: 2, opponentSeen: true };
  it('everything fine: four ticks', () => {
    const r = readiness(ok);
    expect(r.map((x) => x.id)).toEqual(['lineup', 'tactics', 'subs', 'opponent']);
    expect(allReady(r)).toBe(true);
    expect(missing(r)).toBe(0);
  });
  it('each fact turns its own line, and only that one', () => {
    expect(readiness({ ...ok, lineupIssues: 2 })[0].ok).toBe(false);
    expect(readiness({ ...ok, tacticsDefault: true })[1].ok).toBe(false);
    expect(readiness({ ...ok, subsPlanned: 0 })[2].ok).toBe(false);
    expect(readiness({ ...ok, opponentSeen: false })[3].ok).toBe(false);
    expect(missing(readiness({ lineupIssues: 1, tacticsDefault: true, subsPlanned: 0, opponentSeen: false }))).toBe(4);
  });
  it('unknown facts are neither ticked nor counted as missing', () => {
    const r = readiness({ ...ok, tacticsDefault: null, subsPlanned: null });
    expect(r[1].ok).toBeNull();
    expect(r[2].ok).toBeNull();
    expect(unknown(r)).toBe(2);
    expect(missing(r)).toBe(0);
    expect(allReady(r)).toBe(false);
  });
});

describe('opponent seen', () => {
  it('counts for 5 days, per team, and never grows without bound', () => {
    const t0 = 1_800_000_000_000;
    markOpponentSeen(77, t0);
    expect(wasOpponentSeen(77, t0 + 3600_000)).toBe(true);
    expect(wasOpponentSeen(77, t0 + 6 * 24 * 3600_000)).toBe(false);
    expect(wasOpponentSeen(78, t0)).toBe(false);
    for (let i = 1; i <= 40; i++) markOpponentSeen(1000 + i, t0 + i);
    expect(Object.keys(JSON.parse(localStorage.getItem('xi-manager.oppSeen') ?? '{}')).length).toBeLessThanOrEqual(20);
  });
  it('ignores bad ids and a broken store', () => {
    markOpponentSeen(0);
    markOpponentSeen(-4);
    expect(localStorage.getItem('xi-manager.oppSeen')).toBeNull();
    localStorage.setItem('xi-manager.oppSeen', '{not json');
    expect(wasOpponentSeen(5)).toBe(false);
    markOpponentSeen(5);
    expect(wasOpponentSeen(5)).toBe(true);
  });
});
