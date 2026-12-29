import { describe, expect, it, vi } from 'vitest';
import { JumpSmoother, MAX_DT_MS, ReplayClock } from './replayClock';
import { PerfMeter, SLOW_MS, perfText } from './perfMeter';

const running = (head = 0, tickMs = 250, end = 1000) => {
  const c = new ReplayClock(head);
  c.configure(true, tickMs, end);
  return c;
};

describe('ReplayClock (the one game clock)', () => {
  it('accumulates game time frame by frame: dt / tickMs match minutes', () => {
    const c = running(0, 250);
    c.tick(1000); // the first frame only takes the time stamp
    expect(c.head).toBe(0);
    for (let i = 1; i <= 60; i++) c.tick(1000 + i * 16.6667);
    expect(c.head).toBeCloseTo(4, 1); // 1 s at 4x = 4 minutes
  });

  it('1x is four times slower than 4x', () => {
    const slow = running(0, 1000);
    const fast = running(0, 250);
    for (const c of [slow, fast]) for (let i = 0; i <= 60; i++) c.tick(1000 + i * 16.6667);
    expect(fast.head / slow.head).toBeCloseTo(4, 3);
  });

  it(`clamps a long frame to ${MAX_DT_MS} ms: no time jump after a hiccup`, () => {
    const c = running(10, 250);
    c.tick(0);
    c.tick(5000); // 5 s without a frame
    expect(c.head).toBeCloseTo(10 + MAX_DT_MS / 250, 6);
  });

  it('a hidden tab (pause) is forgotten: nothing the clock did not see counts', () => {
    const c = running(10, 250);
    c.tick(0);
    c.tick(16);
    const h = c.head;
    c.pause(); // visibilitychange -> hidden
    c.tick(60_000); // first frame after the tab comes back
    expect(c.head).toBe(h);
    c.tick(60_016);
    expect(c.head).toBeGreaterThan(h);
  });

  it('time never goes backwards and the same frame time is not counted twice', () => {
    const c = running(10, 250);
    c.tick(1000);
    c.tick(1016);
    const h = c.head;
    c.tick(1016);
    expect(c.head).toBe(h);
    c.tick(900); // a timestamp from the past
    expect(c.head).toBe(h);
  });

  it('stops at the end', () => {
    const c = running(9.9, 250, 10);
    c.tick(0);
    for (let i = 1; i < 20; i++) c.tick(i * 50);
    expect(c.head).toBe(10);
  });

  it('paused or instant: the playhead stays where it is', () => {
    const c = running(5, 250);
    c.tick(0);
    c.configure(false, 250, 1000);
    c.tick(16);
    c.tick(32);
    expect(c.head).toBe(5);
    c.configure(true, 0, 1000); // instant
    expect(c.running).toBe(false);
    c.tick(48);
    expect(c.head).toBe(5);
  });

  it('seek moves the playhead, forgets the time stamp and counts', () => {
    const c = running(0, 250);
    c.tick(0);
    c.tick(16);
    const n = c.seekCount;
    c.seek(30.999);
    expect(c.head).toBeCloseTo(30.999, 6);
    expect(c.seekCount).toBe(n + 1);
    c.tick(5000); // the first frame after a seek only takes the time stamp
    expect(c.head).toBeCloseTo(30.999, 6);
    c.seek(5000); // beyond the end: clamped
    expect(c.head).toBe(1000);
  });

  it('subscribers hear about a seek and about a real change of the run state, not about a repeat', () => {
    const c = new ReplayClock(0);
    const fn = vi.fn();
    const off = c.subscribe(fn);
    c.configure(true, 250, 100);
    expect(fn).toHaveBeenCalledTimes(1);
    c.configure(true, 250, 100); // the same again
    expect(fn).toHaveBeenCalledTimes(1);
    c.seek(3);
    expect(fn).toHaveBeenCalledTimes(2);
    off();
    c.seek(4);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe('JumpSmoother', () => {
  it('a normal movement is followed exactly (no delay)', () => {
    const s = new JumpSmoother();
    let x = 10;
    expect(s.step(x, 0.6, 16)).toBe(10);
    for (let i = 0; i < 50; i++) {
      x += 0.5; // under the per-frame limit
      expect(s.step(x, 0.6, 16)).toBeCloseTo(x, 9);
    }
  });

  it('a jump (another last defender, the ball changes hands) glides: it starts where the old value was and decays', () => {
    const s = new JumpSmoother();
    s.step(10, 0.6, 16);
    const first = s.step(30, 0.6, 16); // the target jumped by 20
    expect(first).toBeLessThan(15); // still close to the old position
    let v = first;
    for (let i = 0; i < 60; i++) v = s.step(30, 0.6, 16);
    expect(v).toBeCloseTo(30, 1);
  });

  it('dt = 0 (paused, scrubbed) or reset snaps to the target', () => {
    const s = new JumpSmoother();
    s.step(10, 0.6, 16);
    s.step(30, 0.6, 16);
    expect(s.step(30, 0.6, 0)).toBe(30);
    s.step(10, 0.6, 16);
    s.step(40, 0.6, 16);
    s.reset();
    expect(s.step(40, 0.6, 16)).toBe(40);
  });
});

describe('PerfMeter (hidden overlay)', () => {
  it('counts FPS, the worst frame of the last second and the frames slower than 34 ms', () => {
    const m = new PerfMeter();
    let t = 1000;
    m.frame(t, 1);
    for (let i = 0; i < 59; i++) {
      t += 16.67;
      m.frame(t, 1.5);
    }
    let s = m.snapshot();
    expect(s.fps).toBe(60);
    expect(s.worst).toBe(17);
    expect(s.slow).toBe(0);
    expect(s.work).toBe(1.5);
    t += 80; // one slow frame
    m.frame(t, 4);
    s = m.snapshot();
    expect(s.worst).toBe(80);
    expect(s.slow).toBe(1);
    expect(s.frames).toBe(60);
    expect(SLOW_MS).toBe(34);
  });

  it('the window is one second; a pause (hidden tab, loop stopped) is not a slow frame; reset starts over', () => {
    const m = new PerfMeter();
    m.frame(0);
    m.frame(16);
    m.frame(5000); // a pause
    expect(m.slow).toBe(0);
    m.frame(5016);
    m.frame(7000); // the old samples fall out of the window
    expect(m.snapshot().fps).toBeGreaterThan(0);
    m.restart();
    m.frame(9000);
    m.frame(9016);
    expect(m.slow).toBe(0);
    m.reset();
    expect(m.snapshot()).toEqual({ fps: 0, worst: 0, work: 0, slow: 0, frames: 0 });
  });

  it('writes one line in pt-PT and in English; nothing leaves the device (pure text)', () => {
    const s = { fps: 58, worst: 41, work: 2.5, slow: 3, frames: 900 };
    expect(perfText(s, 'pt')).toBe('FPS 58 · pior frame 41 ms · lentos (>34 ms): 3 de 900 · desenho 2.5 ms');
    expect(perfText(s, 'en')).toBe('FPS 58 · worst frame 41 ms · slow (>34 ms): 3 of 900 · drawing 2.5 ms');
  });
});
