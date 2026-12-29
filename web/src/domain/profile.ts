import type { LockedResponse, MaybeLocked, PlayerProfile, RequiredStaff, StatusInfo } from '../api/types';
import { SKILL, hasSkill } from './skills';

/** Staff-gated endpoints answer {requiredStaff:{...}} (not an error): the UI shows a calm "locked" card. */
export function isLocked<T>(res: MaybeLocked<T> | null | undefined): res is LockedResponse {
  return !!res && typeof res === 'object' && 'requiredStaff' in (res as object) && !!(res as LockedResponse).requiredStaff;
}

const STAFF_PT: Record<string, string> = { economist: 'Economista', analyst: 'Analista', 'team spy': 'Espião', spy: 'Espião' };
/** Title of the staff member the game asks for, in the app's language (unknown titles stay as the game wrote them). */
export function staffTitle(staff: RequiredStaff | undefined, lang: 'pt' | 'en'): string {
  const raw = staff?.title?.trim() ?? '';
  if (!raw) return lang === 'pt' ? 'pessoal do clube' : 'club staff';
  return lang === 'pt' ? (STAFF_PT[raw.toLowerCase()] ?? raw) : raw;
}

/** Free shirt numbers to choose from: the server list plus the player's own number (it is not in the list). */
export function shirtChoices(free: readonly number[], current: number): number[] {
  const set = new Set(free.filter((n) => Number.isInteger(n) && n > 0));
  if (current > 0) set.add(current);
  return [...set].sort((a, b) => a - b);
}

/** Body of POST changeShirtNumber: the WHOLE profile as received, with only `shirtNumber` changed. */
export function shirtPayload(profile: PlayerProfile, shirtNumber: number): PlayerProfile {
  return { ...structuredClone(profile), shirtNumber };
}

/** Diva wants his favourite number: returns it when he has the skill and does not wear it. */
export function divaWants(profile: Pick<PlayerProfile, 'specialSkills' | 'shirtNumber' | 'favoriteNumber'>): number | null {
  const fav = profile.favoriteNumber ?? 0;
  if (!hasSkill(profile.specialSkills, SKILL.Diva) || fav <= 0) return null;
  return profile.shirtNumber !== fav ? fav : null;
}

/** Form trend 1..5 (assumed: 3 = flat). Arrow glyph + word so it is never colour/arrow only. */
export function trendArrow(trend: number | undefined): { glyph: string; kind: 'up' | 'flat' | 'down' } | null {
  if (typeof trend !== 'number' || trend <= 0) return null;
  if (trend >= 4) return { glyph: trend >= 5 ? '↑' : '↗', kind: 'up' };
  if (trend === 3) return { glyph: '→', kind: 'flat' };
  return { glyph: trend <= 1 ? '↓' : '↘', kind: 'down' };
}

/** Shirt number text: "-" when the player has none (0). */
export const shirtText = (n: number | undefined): string => (n && n > 0 ? String(n) : '-');

/* ----------------------------- selling ----------------------------- */

export interface Sellability {
  ok: boolean;
  message?: string; // the game's own text when it refuses (infoMessage, verbatim)
}

/** `transferStatus.success === false` means "not sellable now". A missing status is treated as sellable (the server decides). */
export function sellability(profile: Pick<PlayerProfile, 'transferStatus'>): Sellability {
  const st: StatusInfo | undefined = profile.transferStatus;
  if (st && st.success === false) return { ok: false, message: st.infoMessage ?? st.errorMessage };
  return { ok: true };
}

export interface SellRange {
  min: number | null;
  max: number | null;
  invalid: boolean; // min > max: the game may refuse
  defaultPrice: number | null;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** minSellPrice..maxSellPrice with a default inside the range (the player's value when possible). */
export function sellRange(profile: Pick<PlayerProfile, 'minSellPrice' | 'maxSellPrice' | 'value'>): SellRange {
  const min = num(profile.minSellPrice);
  const max = num(profile.maxSellPrice);
  const value = num(profile.value);
  const invalid = min !== null && max !== null && min > max;
  let def: number | null = value ?? min ?? max;
  if (def !== null && !invalid) {
    if (min !== null && def < min) def = min;
    if (max !== null && def > max) def = max;
  }
  return { min, max, invalid, defaultPrice: def };
}

/** Clamps `value` into the range; an invalid or open range leaves the value unchanged. */
export function clampPrice(value: number, range: Pick<SellRange, 'min' | 'max' | 'invalid'>): number {
  if (range.invalid) return value;
  let v = value;
  if (range.min !== null && v < range.min) v = range.min;
  if (range.max !== null && v > range.max) v = range.max;
  return v;
}
