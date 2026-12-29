/**
 * Build identity shown in the "v<id> · loaded HH:MM:SS" diagnostic line.
 * BUMP THIS TOGETHER WITH `BUILD_ID` in public/sw.js (a vitest, build.test.ts, fails when they differ).
 */
export const BUILD_ID = '2026-12-29.24';

/** Moment this bundle was evaluated on the device (not the build time). */
export const LOADED_AT = new Date();

const pad = (n: number) => String(n).padStart(2, '0');
export const clock = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
