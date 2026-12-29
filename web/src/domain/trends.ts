// Trends from GET /api/history (round 7). The game only shows "now"; the BFF keeps a snapshot of funds and of the squad (id, name, age,
// skill, form, slot, position) every >= 6 h while it runs. This file turns snapshots into series for the charts. Pure and tolerant:
// a bad snapshot is dropped, never an exception.
import type { HistoryPlayer } from '../api/types';

export interface HistoryPoint {
  at: string;
  day: string;
  funds: number;
  bids: number;
  /** squad size */
  count: number;
  /** average skill of the whole squad (1 decimal), null for an empty squad */
  avgSkill: number | null;
  avgForm: number | null;
  /** average skill of the players in the starting XI (slot 1..4) */
  xiAvgSkill: number | null;
  players: HistoryPlayer[];
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const round1 = (n: number): number => Math.round(n * 10) / 10;
const avg = (xs: number[]): number | null => (xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

function player(v: unknown): HistoryPlayer | null {
  if (!isObj(v)) return null;
  const id = num(v.id);
  if (id === null) return null;
  return { id, n: typeof v.n === 'string' ? v.n : '', age: num(v.age) ?? 0, skill: num(v.skill) ?? 0, form: num(v.form) ?? 0, slot: num(v.slot) ?? 10, pos: num(v.pos) ?? 0 };
}

/** Points oldest -> newest. Snapshots without a valid time are dropped. */
export function parseHistoryPoints(raw: unknown): HistoryPoint[] {
  const series: unknown[] = isObj(raw) && Array.isArray(raw.series) ? raw.series : [];
  const out: HistoryPoint[] = [];
  for (const s of series) {
    if (!isObj(s) || typeof s.at !== 'string' || Number.isNaN(new Date(s.at).getTime())) continue;
    const players = (Array.isArray(s.players) ? s.players : []).map(player).filter((p): p is HistoryPlayer => p !== null);
    out.push({
      at: s.at,
      day: typeof s.day === 'string' ? s.day : s.at.slice(0, 10),
      funds: num(s.funds) ?? 0,
      bids: num(s.bids) ?? 0,
      count: players.length,
      avgSkill: avg(players.map((p) => p.skill)),
      avgForm: avg(players.map((p) => p.form)),
      xiAvgSkill: avg(players.filter((p) => p.slot >= 1 && p.slot <= 4).map((p) => p.skill)),
      players,
    });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/** At most `max` points for a chart: always the first and the last, evenly spread between. */
export function thin<T>(items: T[], max = 24): T[] {
  if (items.length <= max || max < 2) return items;
  const out: T[] = [];
  for (let i = 0; i < max; i++) out.push(items[Math.round((i * (items.length - 1)) / (max - 1))]);
  return out;
}

export interface PlayerPoint {
  at: string;
  skill: number;
  form: number;
  age: number;
}

/** The snapshots in which the player appears, oldest -> newest. */
export function playerSeries(points: HistoryPoint[], playerId: number): PlayerPoint[] {
  const out: PlayerPoint[] = [];
  for (const pt of points) {
    const p = pt.players.find((x) => x.id === playerId);
    if (p) out.push({ at: pt.at, skill: p.skill, form: p.form, age: p.age });
  }
  return out;
}

export type Direction = 'up' | 'down' | 'flat';
export interface Delta {
  from: number;
  to: number;
  diff: number;
  dir: Direction;
}

/** First vs last value of a series (null when fewer than two). */
export function delta(values: number[]): Delta | null {
  if (values.length < 2) return null;
  const from = values[0];
  const to = values[values.length - 1];
  const diff = round1(to - from);
  return { from, to, diff, dir: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat' };
}

/** Values of a series without the gaps (null points removed). */
export const compact = (xs: (number | null)[]): number[] => xs.filter((x): x is number => x !== null);

/** The empty state is shown while there are fewer than two snapshots (one point draws no trend). */
export const hasTrend = (points: HistoryPoint[]): boolean => points.length >= 2;

/** Short label for a snapshot on a chart axis: day-month in the device locale is done by the screen; this gives the ISO day. */
export const labelOf = (p: HistoryPoint): string => p.day.slice(5); // MM-DD
