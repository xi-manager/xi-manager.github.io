// Economy (GET economy): {funds, balance, bids, events[{transTypeId, income, outcome, transDate, transText}]}.
// Pure helpers: grouping by day, filter by type, per-type totals and the balance-over-time reconstruction.
import type { EconomyModel } from '../api/types';

export type EconEvent = EconomyModel['events'][number];

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Normalised events, NEWEST first; entries without a valid date are kept at the end. */
export function normaliseEvents(raw: unknown): EconEvent[] {
  if (!Array.isArray(raw)) return [];
  const list: EconEvent[] = [];
  for (const e of raw) {
    if (!isObj(e)) continue;
    list.push({ transTypeId: n(e.transTypeId), income: n(e.income), outcome: n(e.outcome), transDate: typeof e.transDate === 'string' ? e.transDate : '', transText: typeof e.transText === 'string' ? e.transText : '' });
  }
  const t = (e: EconEvent) => {
    const v = new Date(e.transDate).getTime();
    return Number.isNaN(v) ? -Infinity : v;
  };
  return list.sort((a, b) => t(b) - t(a));
}

/** Local calendar day (device time zone) as YYYY-MM-DD; '' for an invalid date. */
export function dayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export interface DayGroup {
  day: string;
  events: EconEvent[];
  income: number;
  outcome: number;
}

/** Events (newest first) grouped by local day, newest day first. */
export function groupByDay(events: EconEvent[]): DayGroup[] {
  const map = new Map<string, DayGroup>();
  for (const e of events) {
    const key = dayKey(e.transDate);
    let g = map.get(key);
    if (!g) {
      g = { day: key, events: [], income: 0, outcome: 0 };
      map.set(key, g);
    }
    g.events.push(e);
    g.income += e.income;
    g.outcome += e.outcome;
  }
  return [...map.values()];
}

export interface TypeTotal {
  typeId: number;
  count: number;
  income: number;
  outcome: number;
  /** the text of the newest event of the type (the game gives no names for the type ids) */
  sample: string;
}

/** Totals per `transTypeId`, biggest turnover first. */
export function totalsByType(events: EconEvent[]): TypeTotal[] {
  const map = new Map<number, TypeTotal>();
  for (const e of events) {
    let t = map.get(e.transTypeId);
    if (!t) {
      t = { typeId: e.transTypeId, count: 0, income: 0, outcome: 0, sample: e.transText };
      map.set(e.transTypeId, t);
    }
    t.count++;
    t.income += e.income;
    t.outcome += e.outcome;
  }
  return [...map.values()].sort((a, b) => b.income + b.outcome - (a.income + a.outcome) || a.typeId - b.typeId);
}

export const filterByType = (events: EconEvent[], typeId: number | null): EconEvent[] => (typeId === null ? events : events.filter((e) => e.transTypeId === typeId));

export interface BalancePoint {
  date: string;
  /** balance right AFTER the event */
  balance: number;
  delta: number;
}

/**
 * Reconstructs the balance over time BACKWARDS from the current `balance` (assumed to be the balance after the newest event):
 * balance_after(newest) = balance; balance_after(previous) = balance_after(next) - (income - outcome) of the next.
 * Returns points oldest -> newest plus `opening`, the balance before the oldest listed event.
 * The game may list only a window of events: `opening` is then not the start of the club's life.
 */
export function reconstructBalance(balance: number, eventsNewestFirst: EconEvent[]): { opening: number; points: BalancePoint[] } {
  const points: BalancePoint[] = [];
  let running = balance;
  for (const e of eventsNewestFirst) {
    const delta = e.income - e.outcome;
    points.push({ date: e.transDate, balance: running, delta });
    running -= delta;
  }
  points.reverse();
  return { opening: running, points };
}

/** One value per local day (the balance at the end of that day), oldest -> newest, for the line chart. */
export function dailyBalance(balance: number, eventsNewestFirst: EconEvent[]): { day: string; balance: number }[] {
  const { points } = reconstructBalance(balance, eventsNewestFirst);
  const out: { day: string; balance: number }[] = [];
  for (const p of points) {
    const day = dayKey(p.date);
    const last = out[out.length - 1];
    if (last && last.day === day) last.balance = p.balance;
    else out.push({ day, balance: p.balance });
  }
  return out;
}

/** Sums that the list must agree with: net change of all events. */
export const netChange = (events: EconEvent[]): number => events.reduce((a, e) => a + e.income - e.outcome, 0);
