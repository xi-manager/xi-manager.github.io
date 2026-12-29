import { describe, expect, it } from 'vitest';
import profileFixture from '../../fixtures/playerProfile.json';
import type { PlayerProfile } from '../api/types';
import { clampPrice, divaWants, isLocked, sellRange, sellability, shirtChoices, shirtPayload, shirtText, staffTitle, trendArrow } from './profile';

const profile = (): PlayerProfile => structuredClone(profileFixture) as unknown as PlayerProfile;

describe('shirt number picker and payload', () => {
  it('free numbers + the player\'s own number (it is not in the server list), sorted, no duplicates, no 0', () => {
    expect(shirtChoices([5, 3, 3, 4], 9)).toEqual([3, 4, 5, 9]);
    expect(shirtChoices([3, 4], 0)).toEqual([3, 4]); // no number yet: nothing to add
    expect(shirtChoices([3, 4, 9], 9)).toEqual([3, 4, 9]);
    expect(shirtChoices([0, -1, 2.5, 7], 0)).toEqual([7]);
  });

  it('changeShirtNumber body = the WHOLE profile with only shirtNumber changed (deep copy)', () => {
    const p = profile();
    const body = shirtPayload(p, 12);
    expect(body.shirtNumber).toBe(12);
    expect(p.shirtNumber).toBe(0); // the loaded model is not touched
    expect({ ...body, shirtNumber: 0 }).toEqual(p); // every other field travels unchanged
    expect(Object.keys(body).sort()).toEqual(Object.keys(p).sort());
    (body.transferStatus as { success: boolean }).success = false;
    expect(p.transferStatus?.success).toBe(true); // deep clone
  });

  it('shows "-" when the number is 0', () => {
    expect(shirtText(0)).toBe('-');
    expect(shirtText(undefined)).toBe('-');
    expect(shirtText(7)).toBe('7');
  });
});

describe('Diva and form trend', () => {
  it('a Diva that does not wear his favourite number "wants number N"', () => {
    expect(divaWants({ specialSkills: [1, 15], shirtNumber: 0, favoriteNumber: 9 })).toBe(9);
    expect(divaWants({ specialSkills: [15], shirtNumber: 7, favoriteNumber: 9 })).toBe(9);
    expect(divaWants({ specialSkills: [15], shirtNumber: 9, favoriteNumber: 9 })).toBeNull(); // already wears it
    expect(divaWants({ specialSkills: [1], shirtNumber: 0, favoriteNumber: 9 })).toBeNull(); // not a Diva
    expect(divaWants({ specialSkills: [15], shirtNumber: 0, favoriteNumber: 0 })).toBeNull(); // no favourite known
    expect(divaWants({ specialSkills: [15], shirtNumber: 0 })).toBeNull();
  });

  it('trend arrows (assumed scale 1..5, 3 = flat) are glyph + kind, missing when unknown', () => {
    expect(trendArrow(5)).toEqual({ glyph: '↑', kind: 'up' });
    expect(trendArrow(4)).toEqual({ glyph: '↗', kind: 'up' });
    expect(trendArrow(3)).toEqual({ glyph: '→', kind: 'flat' });
    expect(trendArrow(2)).toEqual({ glyph: '↘', kind: 'down' });
    expect(trendArrow(1)).toEqual({ glyph: '↓', kind: 'down' });
    expect(trendArrow(0)).toBeNull();
    expect(trendArrow(undefined)).toBeNull();
  });
});

describe('staff-gated answers', () => {
  it('requiredStaff is detected, normal data is not', () => {
    expect(isLocked({ requiredStaff: { title: 'Analyst' } })).toBe(true);
    expect(isLocked(profile())).toBe(false);
    expect(isLocked(null)).toBe(false);
    expect(isLocked(undefined)).toBe(false);
    expect(isLocked({ requiredStaff: undefined } as never)).toBe(false);
  });

  it('staff titles are shown in the app language', () => {
    expect(staffTitle({ title: 'Analyst' }, 'pt')).toBe('Analista');
    expect(staffTitle({ title: 'Team spy' }, 'pt')).toBe('Espião');
    expect(staffTitle({ title: 'Team spy' }, 'en')).toBe('Team spy');
    expect(staffTitle({ title: 'Physio' }, 'pt')).toBe('Physio'); // unknown titles stay as the game wrote them
    expect(staffTitle(undefined, 'pt')).toBe('pessoal do clube');
    expect(staffTitle({}, 'en')).toBe('club staff');
  });
});

describe('safe selling', () => {
  it('transferStatus.success=false means "not sellable now" with the game\'s infoMessage verbatim', () => {
    expect(sellability({ transferStatus: { success: true } })).toEqual({ ok: true });
    expect(sellability({ transferStatus: { success: false, infoMessage: 'Recently bought.' } })).toEqual({ ok: false, message: 'Recently bought.' });
    expect(sellability({ transferStatus: { success: false, errorMessage: 'Nope.' } })).toEqual({ ok: false, message: 'Nope.' });
    expect(sellability({ transferStatus: { success: false, infoMessage: 'Info', errorMessage: 'Err' } }).message).toBe('Info'); // infoMessage first
    expect(sellability({})).toEqual({ ok: true }); // unknown: the server decides
  });

  it('default price lies inside min..max (the value when possible)', () => {
    expect(sellRange(profile())).toEqual({ min: 40000, max: 611600, invalid: false, defaultPrice: 152900 });
    expect(sellRange({ minSellPrice: 40000, maxSellPrice: 611600, value: 10000 }).defaultPrice).toBe(40000);
    expect(sellRange({ minSellPrice: 40000, maxSellPrice: 611600, value: 9_000_000 }).defaultPrice).toBe(611600);
    expect(sellRange({ minSellPrice: 40000, maxSellPrice: 611600 }).defaultPrice).toBe(40000); // no value: the minimum
    expect(sellRange({})).toEqual({ min: null, max: null, invalid: false, defaultPrice: null });
  });

  it('min > max is flagged as invalid and the default is not forced into the range', () => {
    const r = sellRange({ minSellPrice: 500000, maxSellPrice: 100000, value: 152900 });
    expect(r.invalid).toBe(true);
    expect(r.defaultPrice).toBe(152900);
  });

  it('clampPrice keeps the price inside the range; invalid or open ranges leave it alone', () => {
    const r = sellRange(profile());
    expect(clampPrice(5, r)).toBe(40000);
    expect(clampPrice(250000, r)).toBe(250000);
    expect(clampPrice(9_999_999, r)).toBe(611600);
    expect(clampPrice(5, sellRange({ minSellPrice: 500000, maxSellPrice: 100000 }))).toBe(5);
    expect(clampPrice(5, sellRange({}))).toBe(5);
    expect(clampPrice(5, sellRange({ minSellPrice: 40000 }))).toBe(40000); // one-sided range
  });
});
