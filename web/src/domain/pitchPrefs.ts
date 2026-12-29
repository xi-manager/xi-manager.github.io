// 2D movement preferences kept on the device (localStorage, no personal data).
//  - xi-manager.pitchMotion: 'natural' (individual players, passing chains) | 'simple' (the previous rigid rows)
//  - xi-manager.pitchTrail:  '1' = draw the ball trail ("Rastos da bola")
import { isLowEnd } from './prefs';
import type { PassMode } from './pitchMotion';

export type MotionMode = 'natural' | 'simple';
const MODE_KEY = 'xi-manager.pitchMotion';
const TRAIL_KEY = 'xi-manager.pitchTrail';
const PASS_KEY = 'xi-manager.pitchPasses2';
const PERF_KEY = 'xi-manager.pitchPerf';

/** "Linhas de passe": OFF by default (owner feedback 2026-12-29: lines that pop up now and then are distracting). New storage key so an old default is not carried over. */
export const DEFAULT_PASS_MODE: PassMode = 'never';

export function storedPassMode(): PassMode {
  try {
    const v = localStorage.getItem(PASS_KEY);
    return v === 'never' || v === 'key' || v === 'always' ? v : DEFAULT_PASS_MODE;
  } catch {
    return DEFAULT_PASS_MODE;
  }
}

export function savePassMode(m: PassMode): void {
  try {
    localStorage.setItem(PASS_KEY, m);
  } catch {
    /* storage unavailable */
  }
}

/** "Mostrar desempenho": the hidden FPS overlay of the 2D view. Off by default. */
export function storedPerf(): boolean {
  try {
    return localStorage.getItem(PERF_KEY) === '1';
  } catch {
    return false;
  }
}

export function savePerf(on: boolean): void {
  try {
    localStorage.setItem(PERF_KEY, on ? '1' : '0');
  } catch {
    /* storage unavailable */
  }
}

export function storedMotionMode(): MotionMode | null {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === 'natural' || v === 'simple' ? v : null;
  } catch {
    return null;
  }
}

export function saveMotionMode(m: MotionMode): void {
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    /* storage unavailable */
  }
}

/** Saved choice wins; otherwise reduced motion and low-end devices start in the light "simple" movement. */
export function resolveMotionMode(reducedMotion: boolean, stored: MotionMode | null = storedMotionMode(), lowEnd: boolean = isLowEnd()): MotionMode {
  if (stored) return stored;
  return reducedMotion || lowEnd ? 'simple' : 'natural';
}

export function storedTrail(): boolean {
  try {
    return localStorage.getItem(TRAIL_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveTrail(on: boolean): void {
  try {
    localStorage.setItem(TRAIL_KEY, on ? '1' : '0');
  } catch {
    /* storage unavailable */
  }
}
