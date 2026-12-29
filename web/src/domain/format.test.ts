import { describe, expect, it } from 'vitest';
import { fmtDateTime, fmtTime, localZoneName } from './format';

// API timestamps carry +01:00; whatever the device zone is, the same instant must format identically.
describe('device-local time formatting', () => {
  it('+01:00 and the equivalent UTC instant give the same clock time and date', () => {
    expect(fmtTime('2026-12-29T20:00:00+01:00', 'pt')).toBe(fmtTime('2026-12-29T19:00:00Z', 'pt'));
    expect(fmtDateTime('2026-12-29T20:00:00+01:00', 'en')).toBe(fmtDateTime('2026-12-29T19:00:00Z', 'en'));
  });

  it('uses 24-hour HH:MM', () => {
    expect(fmtTime('2026-12-29T20:05:00+01:00', 'en')).toMatch(/^\d{2}:\d{2}$/);
  });

  it('returns the input untouched when it is not a date', () => {
    expect(fmtTime('soon', 'pt')).toBe('soon');
    expect(fmtDateTime('soon', 'pt')).toBe('soon');
  });

  it('names the zone once (short name), or nothing for an invalid date', () => {
    expect(localZoneName('2026-12-29T20:00:00+01:00', 'pt').length).toBeGreaterThan(0);
    expect(localZoneName('soon', 'pt')).toBe('');
  });
});
