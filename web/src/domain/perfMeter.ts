// Frame statistics for the hidden "Mostrar desempenho" overlay of the 2D view (round 6d).
// Everything stays on the device: nothing is logged or sent anywhere.

/** A frame longer than this is a visible hiccup (two missed frames at 60 Hz). */
export const SLOW_MS = 34;
/** A gap longer than this is a pause (hidden tab, loop stopped), not a frame. */
const PAUSE_MS = 1000;

export interface PerfSnapshot {
  /** frames per second over the last second */
  fps: number;
  /** longest frame (ms between two animation frames) in the last second */
  worst: number;
  /** longest time our own drawing took in the last second (ms) */
  work: number;
  /** frames longer than SLOW_MS since the meter was reset */
  slow: number;
  /** frames counted since the meter was reset */
  frames: number;
}

interface Sample {
  t: number;
  dt: number;
  work: number;
}

export class PerfMeter {
  slow = 0;
  frames = 0;
  private last = -1;
  private win: Sample[] = [];

  /** Call once per animation frame with the frame timestamp and how long our own drawing took. */
  frame(now: number, work = 0): void {
    if (this.last < 0) {
      this.last = now;
      return;
    }
    const dt = now - this.last;
    this.last = now;
    if (dt <= 0 || dt > PAUSE_MS) return;
    this.frames++;
    if (dt > SLOW_MS) this.slow++;
    this.win.push({ t: now, dt, work });
    while (this.win.length > 0 && this.win[0].t < now - 1000) this.win.shift();
  }

  /** The loop stopped (pause, hidden tab): the next frame must not count the gap. */
  restart(): void {
    this.last = -1;
  }

  reset(): void {
    this.slow = 0;
    this.frames = 0;
    this.last = -1;
    this.win = [];
  }

  snapshot(): PerfSnapshot {
    const n = this.win.length;
    if (n === 0) return { fps: 0, worst: 0, work: 0, slow: this.slow, frames: this.frames };
    let sum = 0;
    let worst = 0;
    let work = 0;
    for (const s of this.win) {
      sum += s.dt;
      if (s.dt > worst) worst = s.dt;
      if (s.work > work) work = s.work;
    }
    return { fps: Math.round(1000 / (sum / n)), worst: Math.round(worst), work: Math.round(work * 10) / 10, slow: this.slow, frames: this.frames };
  }
}

/** The one-line text of the overlay (pt-PT / en). */
export function perfText(s: PerfSnapshot, lang: 'pt' | 'en'): string {
  return lang === 'en'
    ? `FPS ${s.fps} · worst frame ${s.worst} ms · slow (>${SLOW_MS} ms): ${s.slow} of ${s.frames} · drawing ${s.work} ms`
    : `FPS ${s.fps} · pior frame ${s.worst} ms · lentos (>${SLOW_MS} ms): ${s.slow} de ${s.frames} · desenho ${s.work} ms`;
}
