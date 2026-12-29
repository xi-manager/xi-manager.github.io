// Staff (Economist, Analyst, Team spy): list, free trial option, hire body.
// RULES: only the option with cost 0 can ever be hired (the BFF also answers 403 to anything else); paid options are
// information only. No purchase UI, no X-Coin balance anywhere.
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

export const STAFF_TYPES = { economist: 1, analyst: 2, spy: 3 } as const;
export type StaffKind = 'economist' | 'analyst' | 'spy';
export const kindOfType = (type: number): StaffKind | null => (type === 1 ? 'economist' : type === 2 ? 'analyst' : type === 3 ? 'spy' : null);

export interface StaffOption {
  period: number; // duration in days (as the game lists it)
  cost: number | null; // null = the game did not say: never treated as free
}
export const isFreeOption = (o: StaffOption): boolean => o.cost === 0 && o.period > 0;

export interface StaffMember {
  id: number;
  type: number;
  title: string;
  name: string; // the hired person's name ('' when not hired)
  hired: boolean;
  validDate: string | null; // null when not hired (the game sends year 0001)
  options: StaffOption[]; // `prices` of the list (empty in every real answer seen so far)
}

function optionsOf(v: unknown): StaffOption[] {
  if (!Array.isArray(v)) return [];
  const out: StaffOption[] = [];
  for (const o of v) {
    if (!isObj(o)) continue;
    const period = num(o.period) ?? num(o.days) ?? num(o.duration) ?? num(o.length);
    if (period === null) continue;
    out.push({ period, cost: num(o.cost) ?? num(o.price) ?? num(o.amount) ?? num(o.coins) });
  }
  return out;
}

const validIso = (s: string | null): string | null => (s && !s.startsWith('0001') && !Number.isNaN(new Date(s).getTime()) ? s : null);

export function parseStaffList(raw: unknown): StaffMember[] {
  if (!isObj(raw) || !Array.isArray(raw.staff)) return [];
  const out: StaffMember[] = [];
  for (const s of raw.staff) {
    if (!isObj(s)) continue;
    const id = num(s.id);
    const type = num(s.type);
    if (id === null || type === null) continue;
    out.push({ id, type, title: str(s.title) ?? '?', name: str(s.name) ?? '', hired: s.hired === true, validDate: validIso(str(s.validDate)), options: optionsOf(s.prices) });
  }
  return out;
}

/** Whole days left until `validDate` (rounded up; 0 = expires today, negative = expired). null when not hired. */
export function daysLeft(validDate: string | null, now: number = Date.now()): number | null {
  if (!validDate) return null;
  const t = new Date(validDate).getTime();
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - now) / 86_400_000);
}

export interface StaffProfile {
  id: number;
  name: string;
  options: StaffOption[];
}

/** staffProfile?staff_id=ID. Real shape not captured yet: `prices` (or options/periods) list the durations and costs. */
export function parseStaffProfile(raw: unknown): StaffProfile | null {
  if (!isObj(raw)) return null;
  const id = num(raw.id);
  const name = str(raw.name);
  if (id === null || name === null) return null;
  const options = optionsOf(raw.prices).concat(optionsOf(raw.options), optionsOf(raw.periods));
  return { id, name, options };
}

export const freeOptionOf = (p: { options: StaffOption[] } | null | undefined): StaffOption | null => p?.options.find(isFreeOption) ?? null;
export const paidOptionsOf = (p: { options: StaffOption[] } | null | undefined): StaffOption[] => (p?.options ?? []).filter((o) => !isFreeOption(o));

export interface HireBody {
  id: number;
  name: string;
  period: number;
}

/** Body of POST hireStaff. Throws for anything that is not a cost-0 option: no paid option can be submitted. */
export function hireBody(profile: StaffProfile, option: StaffOption): HireBody {
  if (!isFreeOption(option)) throw new Error('Only the free option can be hired');
  return { id: profile.id, name: profile.name, period: option.period };
}

export type UnlockKey = 'unlockEconomist' | 'unlockAnalyst' | 'unlockSpy';
export const UNLOCK_TEXT: Record<StaffKind, UnlockKey> = { economist: 'unlockEconomist', analyst: 'unlockAnalyst', spy: 'unlockSpy' };
