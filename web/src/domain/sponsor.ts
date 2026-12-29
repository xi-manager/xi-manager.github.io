// Sponsor activity (GET checkSponsorActivity): {econ, accountSize, nextDate, type, gotStaff, maxEcon, token, success}.
// The collect write (POST sponsorActivity) was VERIFIED on the real game on 2026-12-29 (docs/API_NOTES.md 2i): the body is the
// model as received ({} works too) and the answer is {success:true} (the pot lands in the funds) or, when it is too early,
// {success:false, infoMessage:"Next activity [DATE]", resultObjects:{DATE}}.
// Ads are never shown or played: the original offers a video for a bigger pot; we ignore that path.

/** Verified by the lead against the real game (test team, 2026-12-29). */
export const SPONSOR_WRITE_VERIFIED = true;

export interface SponsorInfo {
  econ: number;
  maxEcon: number;
  accountSize: number;
  /** ISO string as sent by the game, or '' when unknown */
  nextDate: string;
  type: number;
  gotStaff: boolean;
  token: string;
  success: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** null when the answer has no pot. Dates before year 2000 (the game's "0001-01-01") count as unknown. */
export function parseSponsor(raw: unknown): SponsorInfo | null {
  if (!isObj(raw)) return null;
  const econ = num(raw.econ);
  if (econ === null) return null;
  const nd = typeof raw.nextDate === 'string' ? raw.nextDate : '';
  const t = new Date(nd).getTime();
  return {
    econ,
    maxEcon: num(raw.maxEcon) ?? econ,
    accountSize: num(raw.accountSize) ?? 0,
    nextDate: Number.isNaN(t) || new Date(t).getFullYear() < 2000 ? '' : nd,
    type: num(raw.type) ?? 0,
    gotStaff: raw.gotStaff === true,
    token: typeof raw.token === 'string' ? raw.token : '',
    success: raw.success !== false,
  };
}

export type CollectState = 'waiting' | 'ready' | 'unknown';

/** waiting = nextDate still in the future; ready = it has passed; unknown = the game gave no date. */
export function collectState(info: SponsorInfo, now: number): CollectState {
  if (!info.nextDate) return 'unknown';
  return new Date(info.nextDate).getTime() > now ? 'waiting' : 'ready';
}

/**
 * Can the collect button be pressed? When the date has passed OR there is something in the pot; the game has the last word
 * (too early -> success:false with the next date, shown as it is). Never without a pot to collect.
 */
export const canCollect = (info: SponsorInfo, now: number, verified: boolean = SPONSOR_WRITE_VERIFIED): boolean => verified && info.success && (collectState(info, now) === 'ready' || info.econ > 0);

/** Body of POST sponsorActivity: the SponsorInfo as received (econ = the normal pot; the ad path is never used). */
export function sponsorBody(raw: unknown): Record<string, unknown> | null {
  return isObj(raw) ? (structuredClone(raw) as Record<string, unknown>) : null;
}

export type CollectResult = { kind: 'ok' } | { kind: 'early'; date: string } | { kind: 'error'; message: string };

/**
 * Reads the answer of POST sponsorActivity. `success:false` with `resultObjects.DATE` (or the date inside "Next activity [DATE]")
 * means "not yet": the next date is shown. Anything else the game says is returned verbatim.
 */
export function readCollect(res: { success: boolean; errorMessage?: string; infoMessage?: string; resultObjects?: unknown }): CollectResult {
  if (res.success) return { kind: 'ok' };
  const ro = isObj(res.resultObjects) ? res.resultObjects : null;
  const d = ro && typeof ro.DATE === 'string' ? ro.DATE : '';
  if (d && !Number.isNaN(new Date(d).getTime()) && /next activity/i.test(res.infoMessage ?? res.errorMessage ?? 'next activity')) return { kind: 'early', date: d };
  return { kind: 'error', message: res.errorMessage || res.infoMessage || '' };
}
