// Transfer history (GET transferHistory): {gonePlayerList[], boughtPlayerList[]} (real: 167 gone, 11 bought; a captured sample)
// and the direct bids / offers of GET bids ({directBidsList, directOffersList}, usually empty).
// Both lists carry the PLAYER (name, age, skill, position, skills), `price`, `deadline` (the date of the move) and `transferType`;
// neither names the other club, so no "from/to" team can be shown. In the real answer almost every price is 0 (free signings, sackings).
import type { PositionRef } from '../api/types';

export interface Deal {
  playerId: number;
  name: { fullName: string; lastName?: string };
  age: number;
  skill?: number;
  prefPlayPosition: PositionRef;
  specialSkills: number[];
  price: number;
  /** ISO date of the move (`deadline`) */
  date: string;
  /** `transferType`: seen 1 (bought lists, free) and 3 (gone list, released). Others are shown as "Tipo N". */
  transferType: number;
  direction: 'in' | 'out';
}

export interface HistoryData {
  bought: Deal[];
  gone: Deal[];
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

function deal(v: unknown, direction: 'in' | 'out'): Deal | null {
  if (!isObj(v) || !isObj(v.name) || typeof v.name.fullName !== 'string') return null;
  const pos = isObj(v.prefPlayPosition) ? v.prefPlayPosition : {};
  return {
    playerId: num(v.playerId) ?? 0,
    name: { fullName: v.name.fullName, lastName: typeof v.name.lastName === 'string' ? v.name.lastName : undefined },
    age: num(v.age) ?? 0,
    skill: num(v.skill),
    prefPlayPosition: { id: num(pos.id) ?? 0, shortName: typeof pos.shortName === 'string' ? pos.shortName : undefined },
    specialSkills: Array.isArray(v.specialSkills) ? v.specialSkills.filter((s): s is number => typeof s === 'number') : [],
    price: num(v.price) ?? 0,
    date: typeof v.deadline === 'string' ? v.deadline : '',
    transferType: num(v.transferType) ?? 0,
    direction,
  };
}

/** null when neither list exists. Lists are sorted newest first. */
export function parseHistory(raw: unknown): HistoryData | null {
  if (!isObj(raw) || (!Array.isArray(raw.gonePlayerList) && !Array.isArray(raw.boughtPlayerList))) return null;
  const list = (v: unknown, dir: 'in' | 'out'): Deal[] =>
    (Array.isArray(v) ? v : [])
      .map((x) => deal(x, dir))
      .filter((d): d is Deal => d !== null)
      .sort((a, b) => b.date.localeCompare(a.date));
  return { bought: list(raw.boughtPlayerList, 'in'), gone: list(raw.gonePlayerList, 'out') };
}

export interface HistorySummary {
  spent: number;
  earned: number;
  paidIn: number; // number of purchases with a price
  paidOut: number;
  freeIn: number;
  freeOut: number;
  bestSale: Deal | null;
  bestBuy: Deal | null;
}

/** Totals over price > 0. Best sale = highest price; best buy = highest skill among paid purchases (cheaper wins a tie). */
export function summarise(h: HistoryData): HistorySummary {
  const paidIn = h.bought.filter((d) => d.price > 0);
  const paidOut = h.gone.filter((d) => d.price > 0);
  const bestSale = paidOut.reduce<Deal | null>((best, d) => (!best || d.price > best.price ? d : best), null);
  const bestBuy = paidIn.reduce<Deal | null>((best, d) => {
    if (!best) return d;
    const a = d.skill ?? -1;
    const b = best.skill ?? -1;
    return a > b || (a === b && d.price < best.price) ? d : best;
  }, null);
  return {
    spent: paidIn.reduce((a, d) => a + d.price, 0),
    earned: paidOut.reduce((a, d) => a + d.price, 0),
    paidIn: paidIn.length,
    paidOut: paidOut.length,
    freeIn: h.bought.length - paidIn.length,
    freeOut: h.gone.length - paidOut.length,
    bestSale,
    bestBuy,
  };
}

export interface MonthBucket {
  month: string; // YYYY-MM (device time zone)
  inCount: number;
  outCount: number;
  spent: number;
  earned: number;
}

const monthOf = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** One bucket per month with activity, oldest -> newest. */
export function byMonth(h: HistoryData): MonthBucket[] {
  const map = new Map<string, MonthBucket>();
  const bucket = (m: string): MonthBucket => {
    let b = map.get(m);
    if (!b) {
      b = { month: m, inCount: 0, outCount: 0, spent: 0, earned: 0 };
      map.set(m, b);
    }
    return b;
  };
  for (const d of h.bought) {
    const m = monthOf(d.date);
    if (!m) continue;
    const b = bucket(m);
    b.inCount++;
    b.spent += d.price;
  }
  for (const d of h.gone) {
    const m = monthOf(d.date);
    if (!m) continue;
    const b = bucket(m);
    b.outCount++;
    b.earned += d.price;
  }
  return [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
}

/** Pages of `size` items: the screen shows the first `page * size`. */
export const pageSlice = <T,>(items: T[], page: number, size = 30): T[] => items.slice(0, Math.max(1, page) * size);

/* ------------------------------ direct offers ------------------------------ */

export interface DirectItem {
  id: number;
  name: string;
  amount?: number;
  deadline?: string;
  skill?: number;
  age?: number;
  position?: string;
}
export interface DirectModel {
  bids: DirectItem[];
  offers: DirectItem[];
}

function direct(v: unknown): DirectItem[] {
  if (!Array.isArray(v)) return [];
  const out: DirectItem[] = [];
  for (const it of v) {
    if (!isObj(it)) continue;
    const nm = isObj(it.name) ? (it.name.fullName as unknown) : it.playerName;
    const player = isObj(it.player) ? it.player : null;
    const pname = player && isObj(player.name) ? (player.name.fullName as unknown) : undefined;
    const name = typeof nm === 'string' ? nm : typeof pname === 'string' ? pname : '—';
    const pos = isObj(it.prefPlayPosition) ? it.prefPlayPosition : player && isObj(player.prefPlayPosition) ? player.prefPlayPosition : {};
    out.push({
      id: num(it.transferId) ?? num(it.playerId) ?? num(it.id) ?? out.length,
      name,
      amount: num(it.amount) ?? num(it.price) ?? num(it.bidAmount),
      deadline: typeof it.deadline === 'string' ? it.deadline : undefined,
      skill: num(it.skill) ?? (player ? num(player.skill) : undefined),
      age: num(it.age) ?? (player ? num(player.age) : undefined),
      position: typeof pos.shortName === 'string' ? pos.shortName : undefined,
    });
  }
  return out;
}

/** Direct bids / offers from GET bids (read only; usually empty). */
export function parseDirect(raw: unknown): DirectModel {
  if (!isObj(raw)) return { bids: [], offers: [] };
  return { bids: direct(raw.directBidsList), offers: direct(raw.directOffersList) };
}
