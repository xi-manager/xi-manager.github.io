// Round 6d: pass lines of the natural 2D view (never / only the key pass / always) and the sliced build of the motion.
import { describe, expect, it } from 'vitest';
import reportFx from '../../fixtures/gameFull.json';
import lineupsFx from '../../fixtures/gameLineups.json';
import type { GameFull, GameLineups } from '../api/types';
import { buildMotion, createFrame, motionStats, peekMotion, prepareMotion, sampleFrame, type PassMode } from './pitchMotion';

const report = reportFx as unknown as GameFull;
const lineups = lineupsFx as unknown as GameLineups;
const M = buildMotion(report, lineups);

/** Seconds (timeline) in which a pass line is visible, sampled every 0.05. */
function visible(mode: PassMode | undefined, fade?: number) {
  const F = createFrame(M);
  const out: { t: number; alpha: number }[] = [];
  for (let t = 0; t < M.end; t += 0.05) {
    sampleFrame(M, t, F, mode ? { passes: mode, fade } : undefined);
    if (F.pass.alpha > 0.02) out.push({ t, alpha: F.pass.alpha });
  }
  return out;
}

describe('pass lines', () => {
  it('"never": no line at any time', () => {
    expect(visible('never')).toHaveLength(0);
  });

  it('the engine default is the old behaviour ("always"), so nothing else changes', () => {
    expect(visible(undefined).length).toBe(visible('always').length);
    expect(visible('always').length).toBeGreaterThan(100);
  });

  it('"key": a line only around the LAST pass of a chance / shot / goal, which joins the real shooter (and the real assist provider)', () => {
    const keys = M.events.filter((e) => e.keyLeg >= 0);
    expect(keys.length).toBeGreaterThan(0);
    for (const ev of keys) {
      const leg = M.legs[ev.keyLeg];
      expect(leg.mode).toBe('pass');
      expect(leg.to).toBe(ev.shooter);
      if (ev.assist >= 0) expect(leg.from).toBe(ev.assist);
    }
    const marks = visible('key');
    expect(marks.length).toBeGreaterThan(0);
    for (const m of marks) {
      const inside = keys.some((ev) => {
        const leg = M.legs[ev.keyLeg];
        return m.t >= leg.t0 - 1e-9 && m.t < leg.t1 + 0.8 + 1e-9;
      });
      expect(inside, `line visible at t=${m.t} outside every key pass`).toBe(true);
    }
    // quiet circulation (hundreds of generated passes) gets nothing: far fewer visible moments than "always"
    expect(marks.length).toBeLessThan(visible('always').length / 2);
  });

  it('"key": full strength while the ball travels, then it fades out in the given time', () => {
    const ev = M.events.find((e) => e.keyLeg >= 0);
    expect(ev).toBeDefined();
    const leg = M.legs[(ev as NonNullable<typeof ev>).keyLeg];
    const F = createFrame(M);
    sampleFrame(M, (leg.t0 + leg.t1) / 2, F, { passes: 'key', fade: 0.8 });
    expect(F.pass.alpha).toBeCloseTo(0.85, 6);
    sampleFrame(M, leg.t1 + 0.4, F, { passes: 'key', fade: 0.8 });
    expect(F.pass.alpha).toBeGreaterThan(0.3);
    expect(F.pass.alpha).toBeLessThan(0.5);
    sampleFrame(M, leg.t1 + 0.85, F, { passes: 'key', fade: 0.8 });
    expect(F.pass.alpha).toBe(0);
    // a longer fade (4x speed: 0.8 s of REAL time = 3.2 timeline units) keeps it alive
    sampleFrame(M, leg.t1 + 2, F, { passes: 'key', fade: 3.2 });
    expect(F.pass.alpha).toBeGreaterThan(0.2);
  });

  it('the line goes from the passer to the receiver (their world positions)', () => {
    const ev = M.events.find((e) => e.keyLeg >= 0 && e.assist >= 0);
    expect(ev).toBeDefined();
    const e = ev as NonNullable<typeof ev>;
    const leg = M.legs[e.keyLeg];
    const F = createFrame(M);
    sampleFrame(M, leg.t1, F, { passes: 'key' });
    expect(F.pass.alpha).toBeGreaterThan(0);
    // the end of the line is the shooter's position when the pass arrives
    const shooter = sampleFrame(M, leg.t1, createFrame(M)).dots[e.shooter];
    expect(F.pass.x1).toBeCloseTo(shooter.x, 4);
    expect(F.pass.y1).toBeCloseTo(shooter.y, 4);
  });
});

describe('the motion is prepared in slices, never on the render path', () => {
  it('prepareMotion gives the same motion as the one-go build, caches it and shares one build between callers', async () => {
    const fresh = structuredClone(report); // a new object: nothing cached for it
    expect(peekMotion(fresh, lineups)).toBeNull();
    const builds = motionStats.builds;
    const a = prepareMotion(fresh, lineups);
    const b = prepareMotion(fresh, lineups);
    expect(b).toBe(a); // the same build, not two
    const built = await a;
    expect(motionStats.builds).toBe(builds + 1);
    expect(motionStats.slices).toBeGreaterThan(0);
    expect(peekMotion(fresh, lineups)).toBe(built);
    expect(await prepareMotion(fresh, lineups)).toBe(built); // a hit: no new build
    expect(motionStats.builds).toBe(builds + 1);
    // identical result to the synchronous build (seeded, deterministic)
    const sync = buildMotion(structuredClone(report), lineups);
    for (const t of [0, 13.4, 26.5, 60, 92.9]) {
      const f1 = sampleFrame(built, t, createFrame(built));
      const f2 = sampleFrame(sync, t, createFrame(sync));
      expect(f1.dots.map((d) => [d.x, d.y, d.on])).toEqual(f2.dots.map((d) => [d.x, d.y, d.on]));
      expect(f1.ball.x).toBe(f2.ball.x);
    }
  });

  it('nothing is built until it is asked for: peekMotion never builds', () => {
    const fresh = structuredClone(report);
    const builds = motionStats.builds;
    expect(peekMotion(fresh, lineups)).toBeNull();
    expect(motionStats.builds).toBe(builds);
  });
});
