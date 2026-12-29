// Squad analyser (round 7): plain arithmetic over the squad the game sent. No contracts or wages exist in this game, so none are used.
// Everything is deterministic; thresholds are named constants. The verdicts are descriptions ("weaker than the rest of the XI"),
// never a promise that a change wins games.
import type { Player } from '../api/types';
import { MIN_SQUAD, isInXI } from './lineup';
import { ageDistribution } from './squadCharts';

export type Line = 1 | 2 | 3 | 4; // GK, D, MF, F (preferred position ids)
export const LINES: Line[] = [1, 2, 3, 4];

/** How many players of the line a normal XI uses (4-4-2 as the yardstick) and how many the squad should hold. */
export const LINE_NEED: Record<Line, number> = { 1: 1, 2: 4, 3: 4, 4: 2 };
export const LINE_DEPTH: Record<Line, number> = { 1: 2, 2: 5, 3: 5, 4: 3 };

/** A line is strong / weak when its best-N average is this far from the average of the whole XI-sized core. */
export const STRONG_MARGIN = 0.5;
export const OLD_AGE = 31;
export const YOUNG_AGE = 21;

const round1 = (n: number): number => Math.round(n * 10) / 10;
const avg = (xs: number[]): number | null => (xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

export const lineOf = (p: Player): Line | null => (p.prefPlayPosition.id >= 1 && p.prefPlayPosition.id <= 4 ? (p.prefPlayPosition.id as Line) : null);

export type Verdict = 'strong' | 'ok' | 'weak';

export interface LineSummary {
  line: Line;
  count: number;
  /** average skill of the best `LINE_NEED` players of the line (null when nobody) */
  coreAvg: number | null;
  avgSkill: number | null;
  avgForm: number | null;
  avgAge: number | null;
  best: Player | null;
  weakest: Player | null;
  verdict: Verdict | 'empty';
  /** fewer players than `LINE_DEPTH`: no cover when somebody is injured */
  thin: boolean;
}

const bySkillDesc = (a: Player, b: Player): number => b.skill - a.skill || b.form - a.form || a.playerId - b.playerId;

/** Per line: count, averages, best / weakest and a verdict against the average of all lines' cores. */
export function lineSummaries(players: Player[]): LineSummary[] {
  const cores = LINES.map((line) => {
    const mine = players.filter((p) => lineOf(p) === line).sort(bySkillDesc);
    return { line, mine, core: mine.slice(0, LINE_NEED[line]) };
  });
  const coreSkills = cores.flatMap((c) => c.core.map((p) => p.skill));
  const overall = avg(coreSkills);
  return cores.map(({ line, mine, core }) => {
    const coreAvg = avg(core.map((p) => p.skill));
    let verdict: LineSummary['verdict'] = 'empty';
    if (coreAvg !== null && overall !== null) verdict = coreAvg >= overall + STRONG_MARGIN ? 'strong' : coreAvg <= overall - STRONG_MARGIN ? 'weak' : 'ok';
    if (mine.length > 0 && mine.length < LINE_NEED[line]) verdict = 'weak'; // not even enough players for a normal XI
    return {
      line,
      count: mine.length,
      coreAvg,
      avgSkill: avg(mine.map((p) => p.skill)),
      avgForm: avg(mine.map((p) => p.form)),
      avgAge: avg(mine.map((p) => p.age)),
      best: mine[0] ?? null,
      weakest: mine.length > 0 ? mine[mine.length - 1] : null,
      verdict,
      thin: mine.length < LINE_DEPTH[line],
    };
  });
}

export interface AgeProfile {
  avgAge: number | null;
  buckets: { label: string; count: number }[];
  old: Player[];
  young: Player[];
  /** 'old' when at least a third of the XI-sized core is 31+, 'young' when at least half is 21 or less, else 'balanced' */
  tone: 'old' | 'young' | 'balanced' | 'empty';
}

export function ageProfile(players: Player[]): AgeProfile {
  if (players.length === 0) return { avgAge: null, buckets: ageDistribution([]), old: [], young: [], tone: 'empty' };
  const old = players.filter((p) => p.age >= OLD_AGE).sort((a, b) => b.age - a.age || a.playerId - b.playerId);
  const young = players.filter((p) => p.age <= YOUNG_AGE).sort((a, b) => a.age - b.age || a.playerId - b.playerId);
  const tone: AgeProfile['tone'] = old.length * 3 >= players.length ? 'old' : young.length * 2 >= players.length ? 'young' : 'balanced';
  return { avgAge: avg(players.map((p) => p.age)), buckets: ageDistribution(players), old, young, tone };
}

export interface OutOfPosition {
  player: Player;
  /** slot id the player is in now (1..4) */
  plays: number;
  /** preferred position id */
  prefers: number;
}

/** Players of the starting XI who sit in a slot other than their preferred position. */
export function outOfPosition(players: Player[]): OutOfPosition[] {
  return players
    .filter((p) => isInXI(p) && p.prefPlayPosition.id !== p.lineupPosition.id)
    .map((p) => ({ player: p, plays: p.lineupPosition.id, prefers: p.prefPlayPosition.id }))
    .sort((a, b) => a.plays - b.plays || b.player.skill - a.player.skill || a.player.playerId - b.player.playerId);
}

/* ------------------------------- sell candidates ------------------------------- */

export type SellReason = 'surplus' | 'old' | 'lowSkill';
export interface SellCandidate {
  player: Player;
  reasons: SellReason[];
}

/** 25th percentile of the squad's skills (the "low" threshold is relative, because the game's scale is not fixed). */
export function lowSkillThreshold(players: Player[]): number | null {
  if (players.length === 0) return null;
  const s = players.map((p) => p.skill).sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 4)];
}

/**
 * Reserves the squad could do without. Rules (all deterministic):
 * - only players who are NOT in the starting XI and are not already on the market;
 * - reasons: more players in the line than `LINE_DEPTH` (the weakest ones), age >= 31, skill in the lowest quarter of the squad;
 * - at most `players.length - MIN_SQUAD` (the game refuses to go below 13 players) and at most `limit`;
 * - never the only goalkeeper, never a line below `LINE_NEED`.
 * The game may still REFUSE the sale of a low-value reserve: the screen says so.
 */
export function sellCandidates(players: Player[], limit = 5): SellCandidate[] {
  const room = Math.max(0, players.length - MIN_SQUAD);
  if (room === 0) return [];
  const low = lowSkillThreshold(players);
  const rank = new Map<number, number>(); // rank of each player inside his line (0 = best)
  for (const line of LINES) {
    players
      .filter((p) => lineOf(p) === line)
      .sort(bySkillDesc)
      .forEach((p, i) => rank.set(p.playerId, i));
  }
  const lineCount = (line: Line) => players.filter((p) => lineOf(p) === line).length;
  const found: SellCandidate[] = [];
  for (const p of players) {
    if (isInXI(p) || p.isOnTransfer) continue;
    const line = lineOf(p);
    const reasons: SellReason[] = [];
    if (line !== null && (rank.get(p.playerId) ?? 0) >= LINE_DEPTH[line]) reasons.push('surplus');
    if (p.age >= OLD_AGE) reasons.push('old');
    if (low !== null && p.skill <= low) reasons.push('lowSkill');
    if (reasons.length === 0) continue;
    found.push({ player: p, reasons });
  }
  found.sort((a, b) => b.reasons.length - a.reasons.length || a.player.skill - b.player.skill || b.player.age - a.player.age || a.player.playerId - b.player.playerId);
  const out: SellCandidate[] = [];
  const taken = new Map<Line, number>();
  for (const c of found) {
    if (out.length >= Math.min(limit, room)) break;
    const line = lineOf(c.player);
    if (line !== null) {
      const left = lineCount(line) - (taken.get(line) ?? 0);
      if (left - 1 < LINE_NEED[line]) continue; // would leave the line below a normal XI
      taken.set(line, (taken.get(line) ?? 0) + 1);
    }
    out.push(c);
  }
  return out;
}

/* --------------------------------- heat-map --------------------------------- */

/** Smallest top of the colour scale for skill and form (form has been seen above 10): the scale grows with the squad's own maximum. The number is always printed, the colour is only a help. */
export const HEAT_MAX = 10;

export type HeatColumnId = 'skill' | 'form' | number; // number = special skill id
export interface HeatRow {
  playerId: number;
  name: string;
  pos: number;
  /** one value per column, 0..1 */
  cells: number[];
  /** the printed value per column ('' for an absent special skill) */
  labels: string[];
}
export interface Heat {
  columns: HeatColumnId[];
  rows: HeatRow[];
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Rows: players grouped by preferred position (GK, D, MF, F) and skill, at most `maxRows`. Columns: skill, form and the special skills held in the squad (most common first, at most `maxSkills`). */
export function heatmap(players: Player[], maxRows = 100, maxSkills = 8): Heat {
  const counts = new Map<number, number>();
  for (const p of players) for (const s of new Set(p.specialSkills)) counts.set(s, (counts.get(s) ?? 0) + 1);
  const skillIds = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, maxSkills).map(([id]) => id);
  const columns: HeatColumnId[] = ['skill', 'form', ...skillIds];
  const topSkill = Math.max(HEAT_MAX, ...players.map((p) => p.skill));
  const topForm = Math.max(HEAT_MAX, ...players.map((p) => p.form));
  const rank = (p: Player) => (p.prefPlayPosition.id >= 1 && p.prefPlayPosition.id <= 4 ? p.prefPlayPosition.id : 9);
  const rows = [...players]
    .sort((a, b) => rank(a) - rank(b) || bySkillDesc(a, b))
    .slice(0, maxRows)
    .map<HeatRow>((p) => {
      const cells: number[] = [clamp01(p.skill / topSkill), clamp01(p.form / topForm)];
      const labels: string[] = [String(p.skill), String(p.form)];
      for (const id of skillIds) {
        const has = p.specialSkills.includes(id);
        cells.push(has ? 1 : 0);
        labels.push(has ? '●' : '');
      }
      return { playerId: p.playerId, name: p.name.fullName, pos: p.prefPlayPosition.id, cells, labels };
    });
  return { columns, rows };
}
