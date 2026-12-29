// One game clock for the match replay (round 6d). Pure + tiny, so it can be tested without React.
//
// Before this round the replay had TWO clocks: a setInterval that stepped the report minute (and re-rendered the
// whole screen each time) and a performance.now() anchor inside the 2D view. The two drifted apart, the 2D time was
// clamped to [minute, minute + 1], and every drift or late timer showed up as a stall followed by a jump
// ("frames / steps", "it seems to block"). Now there is ONE playhead (float report minutes) advanced by the
// requestAnimationFrame loop; React only learns the integer minute (a few times per second, see useReplayClock).

/** A frame longer than this advances the game by this much only: a long frame never makes the match jump. */
export const MAX_DT_MS = 50;

const nowMs = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** requestAnimationFrame where it exists (jsdom without it, very old webviews): a 16 ms timer otherwise. */
export function requestFrame(cb: (now: number) => void): number {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(cb);
  return setTimeout(() => cb(nowMs()), 16) as unknown as number;
}
export function cancelFrame(id: number): void {
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
  else clearTimeout(id);
}

export class ReplayClock {
  /** Playhead in report minutes (float). While paused it simply stays where it is. */
  head: number;
  /** Wall-clock milliseconds of one match minute (1000 = 1x, 250 = 4x). 0 = instant: the clock never advances by itself. */
  tickMs = 0;
  /** The playhead never goes past this. */
  end = Number.POSITIVE_INFINITY;
  /** True while the loop advances the playhead. */
  running = false;
  /** The (clamped) wall time of the last advance, in ms: what the 2D view uses to smooth things. */
  lastDt = 0;
  /** Bumped by every seek: a view that smooths movement resets itself when this changes. */
  seekCount = 0;
  private stamp = -1;
  private lastNow = Number.NaN;
  private listeners = new Set<() => void>();

  constructor(head = 0) {
    this.head = head;
  }

  /** Moves the playhead (scrub, restart, skip). Never changes whether the clock runs. */
  seek(head: number): void {
    this.head = Math.max(0, Math.min(head, this.end));
    this.stamp = -1;
    this.seekCount++;
    this.notify();
  }

  /** Sets run state, speed and end; subscribers are told when anything changed. */
  configure(running: boolean, tickMs: number, end: number): void {
    const run = running && tickMs > 0;
    const changed = run !== this.running || tickMs !== this.tickMs || end !== this.end;
    this.running = run;
    this.tickMs = tickMs;
    this.end = end;
    if (!run) this.stamp = -1;
    if (changed) this.notify();
  }

  /** The next advance starts from "now" again (hidden tab, window blur): nothing that happened in between counts. */
  pause(): void {
    this.stamp = -1;
  }

  /** Advances to the frame time `now` (a requestAnimationFrame timestamp) and returns the playhead. Same `now` twice = no-op. */
  tick(now: number): number {
    if (now === this.lastNow) return this.head;
    this.lastNow = now;
    if (!this.running || this.tickMs <= 0) {
      this.stamp = -1;
      this.lastDt = 0;
      return this.head;
    }
    if (this.stamp < 0) {
      this.stamp = now;
      this.lastDt = 0;
      return this.head;
    }
    const dt = Math.min(MAX_DT_MS, Math.max(0, now - this.stamp));
    this.stamp = now;
    this.lastDt = dt;
    this.head = Math.min(this.end, this.head + dt / this.tickMs);
    return this.head;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notify(): void {
    for (const fn of [...this.listeners]) fn();
  }
}

/**
 * Follows a target rigidly but turns every JUMP of the target (a different "last defender", the ball carrier
 * changing) into a short glide: the output keeps going from where it was and the leftover offset decays.
 * A normal movement (at most `maxStep` per frame) is never delayed.
 */
export class JumpSmoother {
  private last = Number.NaN;
  private off = 0;

  step(target: number, maxStep: number, dt: number, tauMs = 90): number {
    if (dt <= 0 || Number.isNaN(this.last)) this.off = 0;
    else {
      const d = target - this.last;
      if (Math.abs(d) > maxStep + 0.3) this.off -= d;
      this.off *= Math.exp(-dt / tauMs);
      if (Math.abs(this.off) < 0.01) this.off = 0;
    }
    this.last = target;
    return target + this.off;
  }

  reset(): void {
    this.last = Number.NaN;
    this.off = 0;
  }
}
