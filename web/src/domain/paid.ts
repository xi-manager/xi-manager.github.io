// Paid actions (X-Coins): pure helpers. The BFF is the authority (opt-in switch, exact price in `X-Confirm-Spend`, daily cap);
// the client only shows the numbers and refuses to send anything the BFF would refuse anyway.
import { ApiError, type WalletInfo } from '../api';

/** Default daily cap offered when the owner turns paid actions on (server default is 20, accepted range 1..200). */
export const DEFAULT_DAILY_CAP = 20;
export const MIN_DAILY_CAP = 1;
export const MAX_DAILY_CAP = 200;

export const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Header carried by every paid call: the exact price, as a string of digits. */
export const spendHeader = (price: number): Record<string, string> => ({ 'X-Confirm-Spend': String(price) });

export type SpendBlock = 'off' | 'unknownBalance' | 'noFunds' | 'cap' | null;
export interface SpendPlan {
  price: number;
  /** X-Coins before and after (null when the game did not tell the balance) */
  before: number | null;
  after: number | null;
  /** how many X-Coins may still be spent today under the cap */
  capLeft: number;
  block: SpendBlock;
}

/** Numbers of the "Confirmar gasto" sheet. `block` says why the button must stay off (null = can spend). */
export function spendPlan(w: WalletInfo | null, price: number): SpendPlan {
  const capLeft = w ? Math.max(0, w.paidDailyCap - w.spentToday) : 0;
  const before = w ? w.xcoins : null;
  const after = before === null ? null : before - price;
  let block: SpendBlock = null;
  if (!w || !w.paidActions) block = 'off';
  else if (before === null) block = 'unknownBalance';
  else if (after !== null && after < 0) block = 'noFunds';
  else if (price > capLeft) block = 'cap';
  return { price, before, after, capLeft, block };
}

/** The real price carried by a 428 answer ({error, price, xcoins}); null when there is none. */
export function priceFrom428(e: unknown): number | null {
  if (!(e instanceof ApiError) || e.status !== 428 || !isObj(e.data)) return null;
  const p = e.data.price;
  return typeof p === 'number' && Number.isInteger(p) && p > 0 ? p : null;
}

/** Names accepted by the BFF: 2-40 characters, letters first, then letters, spaces, apostrophes, dots and hyphens. */
export function cleanName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}
export function validName(raw: string): boolean {
  const n = cleanName(raw);
  return n.length >= 2 && n.length <= 40 && /^\p{L}[\p{L}'. -]*$/u.test(n);
}

/** The rename price comes from the game (`playerProfile.nameChangeCost`); only offered when `nameChange` is true and the price is a small positive integer. */
export function renamePrice(p: { nameChange?: boolean; nameChangeCost?: number } | null | undefined): number | null {
  if (!p || p.nameChange !== true) return null;
  const c = p.nameChangeCost;
  return typeof c === 'number' && Number.isInteger(c) && c > 0 && c <= 50 ? c : null;
}

/** "Gastaste N X-Coins" is built from the price that was actually accepted. */
export function clampCap(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_DAILY_CAP;
  return Math.min(MAX_DAILY_CAP, Math.max(MIN_DAILY_CAP, Math.round(n)));
}
