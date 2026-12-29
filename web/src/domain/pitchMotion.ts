// "Natural" 2D movement (round 6b). Pure, deterministic and schematic: the API has NO coordinates, so every
// position below is GENERATED from real data (lineups, minute-by-minute possession, period, chance / goal /
// save / card / injury / substitution events with player ids). Nothing here adds or changes a fact.
//
// How it works (nothing is simulated frame by frame):
//  1. buildMotion() runs ONCE per report (memoised): it plans the ball (a chain of legs: carry / pass / shot...)
//     and then precomputes a waypoint for every player every DT = 0.25 match-minutes. Each waypoint step is
//     clamped to V_WP, and the curve through the waypoints is a cubic Hermite (Catmull-Rom tangents), so the
//     speed can never exceed 1.5 * V_WP = 8.7 m per timeline-second (RUN_MAX = 9). No teleporting.
//  2. sampleFrame(motion, t) is a pure function of the time t: scrubbing backwards is exact.
//
// Time: t is in match minutes as floats, and 1 match minute = 1 second at 1x (so "metres per second at 1x" and
// "metres per match minute" are the same number). The window of report minute m is [m, m + 1): the chance of
// that minute is released at m + STRIKE_AT, its build-up passes happen BEFORE that (up to ~5 s earlier at 1x),
// its outcome (goal / save / miss) lands about m + 0.5 and the restart finishes by m + 1.
//
// Frames of reference: every player is computed in his OWN frame (x = 0 is his own goal line, x = PITCH_W the
// goal he attacks, y as in the world). The "home frame" mirrors the away team (x -> W - x). The world frame
// mirrors again in the second half (ends swap, the only intentional cut: the view fades there).
import type { GameFull, GameLineups, LineupPlayer } from '../api/types';
import { PITCH_H, PITCH_W, buildSlots, type Side } from './pitch';

const W = PITCH_W;
const H = PITCH_H;
const MID = H / 2;
const SIDES: Side[] = ['home', 'away'];

/** Waypoint grid step in match minutes. */
export const DT = 0.25;
/** Cap on any dot's speed (pitch metres per timeline second); asserted by the tests. */
export const RUN_MAX = 9;
/** Waypoint-to-waypoint cap; the Hermite curve peaks at 1.5x this value (8.7 < RUN_MAX). */
export const V_WP = 5.8;
/** A paused / scrubbed minute shows the END of that minute's window. */
export const REST = 0.999;
/** The chance of minute m is released at m + STRIKE_AT. */
export const STRIKE_AT = 0.15;
export const SHOT_DUR = 0.35;
/** The ball sits just in front of the carrier (it must not hide the shirt number). */
export const BALL_OFF = 3.6;
/** A substituted / sent-off player jogs towards the touchline for this long and fades out as he leaves. */
const EXIT_DUR = 3;
const MIN_SAME = 7.2;
const MIN_OTHER = 5.6;
const V_REF = 5.0;

export const sideNum = (s: Side): number => (s === 'home' ? 1 : 2);
export const otherSide = (s: Side): Side => (s === 'home' ? 'away' : 'home');
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const smooth = (u: number) => {
  const c = clamp(u, 0, 1);
  return c * c * (3 - 2 * c);
};
const homeX = (side: Side, x: number) => (side === 'home' ? x : W - x);
const worldX = (side: Side, period: number, x: number) => ((side === 'home') === (period === 1) ? x : W - x);

/** Seeded hash of integers (FNV-1a + avalanche) -> uint32. */
export function hash(...n: number[]): number {
  let h = 2166136261;
  for (const v of n) {
    h = Math.imul(h ^ (Math.floor(v) | 0), 16777619);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}
/** Seeded number in [0, 1): same arguments, same value, always. */
export const rand01 = (...n: number[]): number => hash(...n) / 4294967296;

interface Pt {
  x: number;
  y: number;
}

export interface Actor {
  idx: number;
  key: string; // `${side}-${playerId}`
  id: number;
  side: Side;
  name: string;
  label: string;
  row: number; // 1 GK, 2 D, 3 MF, 4 F
  order: number;
  start: number; // first visible minute
  end: number; // first minute NOT visible
  sub: boolean;
  p: LineupPlayer;
}

export type LegMode = 'carry' | 'pass' | 'turnover' | 'shot' | 'rest' | 'restart';
/** One piece of the ball's life. Legs are contiguous in time. `side` = the team that has the ball. */
export interface Leg {
  t0: number;
  t1: number;
  mode: LegMode;
  side: Side;
  from: number; // actor index, -1 = none
  to: number; // actor index, -1 = none
  p0?: Pt; // start point (frame of `side`) for rest / restart
  p1?: Pt; // end point (frame of `side`) for a shot that does not end at a player
}

export type Outcome = 'goal' | 'save' | 'miss' | 'none';
export interface EvPlan {
  m: number;
  side: Side;
  shooter: number;
  assist: number; // -1 when the event has none
  shooterId: number;
  assistId: number;
  outcome: Outcome;
  scorer: string;
  chain: number[]; // passing chain, ends with [assist?, shooter]
  keyLeg: number; // index (in Motion.legs) of the LAST pass of the chain (assist -> shooter), -1 when there is none
  tc: number; // chain starts
  tShot: number;
  tGoal: number; // the ball is in the net (goal only)
  tEnd: number;
}

interface Ov {
  t0: number;
  t1: number;
  x: number;
  y: number;
  hold?: boolean;
}
interface RefOv {
  t0: number;
  t1: number;
  idx: number;
}
interface Physio {
  injured: number;
  t0: number;
  t1: number;
  kS: number;
  kL: number;
  x: Float32Array;
  y: Float32Array;
}

export interface Motion {
  gid: number;
  last: number;
  end: number; // timeline end (last + 2)
  steps: number;
  t2: number; // second half starts (Infinity = never)
  actors: Actor[];
  bySide: Record<Side, Actor[]>;
  legs: Leg[];
  events: EvPlan[];
  cuts: number[]; // times where the view cuts (half-time swap)
  flags: Map<number, boolean>;
  share: number[]; // smoothed home possession share per minute
  ovs: Ov[][];
  refOvs: RefOv[];
  physios: Physio[];
  kS: number[];
  kL: number[];
  px: Float32Array[];
  py: Float32Array[];
  rx: Float32Array;
  ry: Float32Array;
  jph: number[];
  jw: number[];
  cards: { minute: number; idx: number; red: boolean }[];
  injuries: { minute: number; idx: number }[];
  lineups: GameLineups | null;
  cache: Map<string, { x: Float64Array; y: Float64Array }>;
}

/* ------------------------------------------------------------------------------------------------ helpers */

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .slice(0, 2)
    .join('');

export function lastMinuteOf(report: GameFull): number {
  return report.minutes.reduce((m, x) => Math.max(m, x.minute), 0);
}

/** Period shown at `minute` (same rule as the old view: the last minute record at or before it). */
export function statePeriod(report: GameFull, minute: number): number {
  let period = 1;
  let lastMin = -1;
  for (const m of report.minutes) {
    if (m.minute <= minute && m.minute >= lastMin) {
      lastMin = m.minute;
      period = m.period;
    }
  }
  return period;
}

const vis = (a: Actor, t: number) => t >= a.start && t < a.end;
export const periodAt = (M: Motion, t: number): number => (t >= M.t2 ? 2 : 1);
const dirW = (side: Side, period: number) => worldX(side, period, 1) - worldX(side, period, 0);

function shareAt(M: Motion, t: number): number {
  const i = clamp(Math.floor(t), 0, M.share.length - 2);
  return lerp(M.share[i], M.share[i + 1], smooth(t - i));
}

/** Home possession share per minute: EMA of the recorded flags (carried over unrecorded minutes), blended with the game's own total. */
function buildShare(report: GameFull, last: number, flags: Map<number, boolean>): number[] {
  const ft = report.game?.homeTeamScore?.FulltimePossession;
  const prior = typeof ft === 'number' && ft > 0 && ft < 100 ? ft / 100 : 0.5;
  const out: number[] = [];
  let v = prior;
  for (let m = 0; m <= last + 3; m++) {
    const f = flags.get(m);
    if (f !== undefined) v += 0.12 * ((f ? 1 : 0) - v);
    out.push(0.75 * v + 0.25 * prior);
  }
  return out;
}

/* ------------------------------------------------------------------------------------------ team shape */

/** Lateral offsets (fraction of the width, -0.5..0.5) of the n players of a line: full-backs / wingers wide, centre-backs / centrals narrow. */
function lanes(row: number, n: number): number[] {
  if (n <= 1) return [0];
  if (row === 1) return Array.from({ length: n }, (_, k) => (k - (n - 1) / 2) * 0.2);
  const outer = row === 4 ? 0.3 : 0.44;
  if (n === 2) {
    const w = row === 4 ? 0.16 : 0.2;
    return [-w, w];
  }
  const out = [-outer];
  const inner = n - 2;
  if (inner === 1) out.push(0);
  else {
    const half = Math.min(0.26, 0.1 + 0.04 * inner);
    for (let k = 0; k < inner; k++) out.push(-half + (2 * half * k) / (inner - 1));
  }
  out.push(outer);
  return out;
}

/** Depth of each line (own frame) for the team's attacking balance a in [-1, 1]. The defensive line holds, full-backs overlap, strikers stay up. */
function lineX(row: number, a: number, outer: boolean): number {
  const up = Math.max(a, 0);
  const dn = Math.min(a, 0);
  if (row === 1) return 5 + 3 * up + 2 * dn;
  if (row === 2) return 26 + 6 * up + 8 * dn + (outer ? 9 * up : 0);
  if (row === 3) return 45 + 13 * up + 12 * dn + (outer ? 4 * up : 0);
  return 63 + 12 * up + 15 * dn;
}

/** Formation positions of a team at time t (no ball effects). X / Y are indexed by actor idx (own frame). */
function shapeSide(M: Motion, side: Side, t: number, a: number, X: Float64Array, Y: Float64Array): void {
  const ws = a >= 0 ? 1 + 0.22 * a : 1 + 0.3 * a;
  const minute = Math.floor(t);
  const fr = smooth(t - minute);
  const sn = sideNum(side);
  for (let row = 1; row <= 4; row++) {
    const list = M.bySide[side].filter((x) => x.row === row && vis(x, t));
    const n = list.length;
    if (n === 0) continue;
    const off = lanes(row, n);
    list.forEach((act, k) => {
      const outer = n >= 3 && (k === 0 || k === n - 1);
      const gk = row === 1 ? 0.25 : 1;
      const sx = (rand01(M.gid, sn, act.id, 11) - 0.5) * 5 * gk;
      const sy = (rand01(M.gid, sn, act.id, 12) - 0.5) * 3 * gk;
      const wx = lerp(rand01(M.gid, minute, sn, act.id, 21), rand01(M.gid, minute + 1, sn, act.id, 21), fr) - 0.5;
      const wy = lerp(rand01(M.gid, minute, sn, act.id, 22), rand01(M.gid, minute + 1, sn, act.id, 22), fr) - 0.5;
      X[act.idx] = lineX(row, a, outer) + sx + wx * 3.6 * gk;
      Y[act.idx] = clamp(MID + off[k] * 58 * ws + sy + wy * 4.4 * gk, 3.5, H - 3.5);
    });
  }
}

/** Nominal (formation) position of an actor at time t, for planning decisions. false when he is not on the pitch. */
function nominal(M: Motion, i: number, t: number, out: Pt): boolean {
  const act = M.actors[i];
  const tq = Math.round(t * 8) / 8;
  const key = `${act.side}:${Math.round(t * 8)}`;
  let c = M.cache.get(key);
  if (!c) {
    c = { x: new Float64Array(M.actors.length).fill(NaN), y: new Float64Array(M.actors.length).fill(NaN) };
    const sh = shareAt(M, tq);
    const a = clamp(2 * ((act.side === 'home' ? sh : 1 - sh) - 0.5), -1, 1);
    shapeSide(M, act.side, tq, a, c.x, c.y);
    M.cache.set(key, c);
  }
  if (Number.isNaN(c.x[i])) return false;
  out.x = c.x[i];
  out.y = c.y[i];
  return true;
}

function nomDist(M: Motion, i: number, j: number, t: number): number {
  const a: Pt = { x: 0, y: 0 };
  const b: Pt = { x: 0, y: 0 };
  if (!nominal(M, i, t, a) || !nominal(M, j, t, b)) return 17;
  return Math.hypot(homeX(M.actors[i].side, a.x) - homeX(M.actors[j].side, b.x), a.y - b.y);
}

/* ---------------------------------------------------------------------------------------- ball legs */

function legIndex(M: Motion, t: number): number {
  const legs = M.legs;
  let lo = 0;
  let hi = legs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (legs[mid].t0 <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
const legAt = (M: Motion, t: number): Leg => M.legs[legIndex(M, t)];

const mix = (a: Pt, b: Pt, u: number): Pt => ({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) });

/** Where the ball is meant to be (home frame), from the BASE positions X / Y (own frames, overrides included). */
function intentHome(M: Motion, leg: Leg, t: number, X: Float64Array, Y: Float64Array): Pt {
  const u = clamp((t - leg.t0) / Math.max(1e-6, leg.t1 - leg.t0), 0, 1);
  const pf = (i: number): Pt | null => (i >= 0 && !Number.isNaN(X[i]) ? { x: homeX(M.actors[i].side, X[i]), y: Y[i] } : null);
  const ptH = (p: Pt): Pt => ({ x: homeX(leg.side, p.x), y: p.y });
  const mid: Pt = { x: W / 2, y: MID };
  const a = pf(leg.from);
  const b = pf(leg.to);
  switch (leg.mode) {
    case 'carry':
      return a ?? mid;
    case 'pass':
    case 'turnover':
      return a && b ? mix(a, b, u) : (a ?? b ?? mid);
    case 'shot': {
      const e = b ?? (leg.p1 ? ptH(leg.p1) : mid);
      return a ? mix(a, e, u) : e;
    }
    case 'rest':
      return leg.p0 ? ptH(leg.p0) : mid;
    default: {
      const s = leg.p0 ? ptH(leg.p0) : mid;
      return b ? mix(s, b, u) : s;
    }
  }
}

/* --------------------------------------------------------------------------------------- planning */

interface PS {
  t: number;
  holder: number;
  side: Side;
  mi: number; // minute of the last decision
  mc: number; // decisions already taken in that minute (seed index)
}

function add(M: Motion, S: PS, mode: LegMode, side: Side, from: number, to: number, dur: number, p0?: Pt, p1?: Pt): void {
  if (dur < 1e-6) return;
  M.legs.push({ t0: S.t, t1: S.t + dur, mode, side, from, to, p0, p1 });
  S.t += dur;
}

function kickoffActor(M: Motion, side: Side, t: number): number {
  const list = M.bySide[side].filter((a) => vis(a, t));
  const f = list.find((a) => a.row === 4) ?? list.find((a) => a.row === 3) ?? list.find((a) => a.row > 1) ?? list[0];
  return f ? f.idx : 0;
}

function gkOf(M: Motion, side: Side, t: number): number {
  const list = M.bySide[side].filter((a) => vis(a, t));
  const g = list.find((a) => a.row === 1) ?? list[0];
  return g ? g.idx : -1;
}

function resolve(M: Motion, side: Side, id: number, t: number): number {
  if (!id) return -1;
  const a = M.bySide[side].find((x) => x.id === id && vis(x, t));
  return a ? a.idx : -1;
}

const passDur = (d: number) => clamp(0.45 + d * 0.02, 0.5, 1.2);

/** Receiver of the next pass: ~17 m away, forward when the team attacks, back / sideways when pressed, now and then a long ball. */
function pickReceiver(M: Motion, S: PS, m: number, idx: number): { to: number; dur: number } {
  const g = M.gid;
  const side = S.side;
  const sn = sideNum(side);
  const t = S.t;
  const holder = M.actors[S.holder];
  const hp: Pt = { x: 0, y: 0 };
  if (!nominal(M, S.holder, t, hp)) return { to: -1, dur: 0 };
  const sh = shareAt(M, t);
  const a = clamp(2 * ((side === 'home' ? sh : 1 - sh) - 0.5), -1, 1);
  // pressure: an opponent (nominal) close to the carrier
  const hh = { x: homeX(side, hp.x), y: hp.y };
  let near = 99;
  for (const o of M.bySide[otherSide(side)]) {
    const op: Pt = { x: 0, y: 0 };
    if (!vis(o, t) || !nominal(M, o.idx, t, op)) continue;
    near = Math.min(near, Math.hypot(homeX(o.side, op.x) - hh.x, op.y - hh.y));
  }
  const pressed = near < 12;
  const cands: { i: number; w: number; d: number; row: number; prog: number }[] = [];
  for (const c of M.bySide[side]) {
    if (c.idx === S.holder || !vis(c, t) || c.end - EXIT_DUR < t + 3) continue;
    if (c.row === 1 && holder.row >= 3) continue;
    const cp: Pt = { x: 0, y: 0 };
    if (!nominal(M, c.idx, t, cp)) continue;
    const d = Math.hypot(cp.x - hp.x, cp.y - hp.y);
    if (d < 6) continue;
    const prog = cp.x - hp.x;
    let w = Math.exp(-(((d - 17) / 11) ** 2));
    w *= 1 + 0.9 * Math.max(a, 0) * clamp(prog / 14, -1, 1);
    if (a < 0) w *= 1 + 0.4 * a * clamp(prog / 14, -1, 1);
    if (pressed) w *= prog < 0 ? 2.2 : 0.55;
    if (c.row === 1) w *= hp.x < 38 ? 0.8 : 0.15;
    cands.push({ i: c.idx, w: Math.max(w, 0.001), d, row: c.row, prog });
  }
  if (cands.length === 0) return { to: -1, dur: 0 };
  if (holder.row <= 2 && rand01(g, m, sn, idx, 41) < 0.09) {
    const longs = cands.filter((c) => c.row === 4);
    if (longs.length) {
      const far = longs.reduce((p, c) => (c.d > p.d ? c : p), longs[0]);
      return { to: far.i, dur: passDur(far.d) };
    }
  }
  const total = cands.reduce((s, c) => s + c.w, 0);
  let r = rand01(g, m, sn, idx, 51) * total;
  for (const c of cands) {
    r -= c.w;
    if (r <= 0) return { to: c.i, dur: passDur(c.d) };
  }
  const lastC = cands[cands.length - 1];
  return { to: lastC.i, dur: passDur(lastC.d) };
}

/** The nearest (nominal) outfield player of `side` to the ball holder wins the loose ball after a change of possession. */
function pickCarrier(M: Motion, side: Side, t: number, from: number): number {
  const fp: Pt = { x: 0, y: 0 };
  const have = nominal(M, from, t - 0.55, fp);
  const fh = have ? { x: homeX(M.actors[from].side, fp.x), y: fp.y } : { x: W / 2, y: MID };
  let best = -1;
  let bd = 1e9;
  for (const c of M.bySide[side]) {
    if (c.row === 1 || !vis(c, t) || c.end - EXIT_DUR < t + 3) continue;
    const cp: Pt = { x: 0, y: 0 };
    if (!nominal(M, c.idx, t, cp)) continue;
    const d = Math.hypot(homeX(side, cp.x) - fh.x, cp.y - fh.y);
    if (d < bd) {
      bd = d;
      best = c.idx;
    }
  }
  return best;
}

/** Quiet play: carry, pass, carry... until `until`; the holder keeps the ball for any time that does not fit a pass. */
function circulate(M: Motion, S: PS, until: number, poss: (m: number) => Side): void {
  if (S.t < M.t2 && until > M.t2 + 1e-9) {
    circulate(M, S, M.t2, poss);
    S.side = poss(Math.floor(M.t2));
    S.holder = kickoffActor(M, S.side, M.t2);
    circulate(M, S, until, poss);
    return;
  }
  let guard = 0;
  while (S.t < until - 1e-6 && guard++ < 4000) {
    const m = Math.floor(S.t + 1e-9);
    if (m !== S.mi) {
      S.mi = m;
      S.mc = 0;
    }
    const idx = S.mc++;
    const want = poss(m);
    if (want !== S.side) {
      const dur = 0.55;
      if (S.t + dur > until) break;
      const r = pickCarrier(M, want, S.t + dur, S.holder);
      if (r < 0) break;
      add(M, S, 'turnover', want, S.holder, r, dur);
      S.holder = r;
      S.side = want;
      continue;
    }
    const holder = M.actors[S.holder];
    const leaving = holder.end - EXIT_DUR < S.t + 0.5;
    const hold = leaving ? 0.02 : 0.14 + 0.32 * rand01(M.gid, m, sideNum(S.side), idx, 31);
    const r = pickReceiver(M, S, m, idx);
    if (r.to < 0 || S.t + hold + r.dur > until) break;
    add(M, S, 'carry', S.side, S.holder, -1, hold);
    add(M, S, 'pass', S.side, S.holder, r.to, r.dur);
    S.holder = r.to;
  }
  if (S.t < until) add(M, S, 'carry', S.side, S.holder, -1, until - S.t);
}

interface RawEv {
  m: number;
  side: Side;
  shooterId: number;
  assistId: number;
  outcome: Outcome;
  scorer: string;
}

function collectEvents(report: GameFull): RawEv[] {
  const out: RawEv[] = [];
  const mins = [...report.minutes].sort((a, b) => a.minute - b.minute);
  for (const mr of mins) {
    const chance = mr.events.find((e) => e.type === 50);
    const goalEv = mr.events.find((e) => e.type === 60);
    const result = mr.events.find((e) => e.type === 70);
    const att = chance ?? goalEv;
    if (!att) continue;
    out.push({
      m: mr.minute,
      side: att.teamId === report.homeTeam.id ? 'home' : 'away',
      shooterId: goalEv?.scorerId ?? chance?.playerId ?? 0,
      assistId: goalEv?.assistId ?? 0,
      outcome: goalEv ? 'goal' : result ? (result.resultType === 1 ? 'save' : 'miss') : 'none',
      scorer: goalEv?.scorerName ?? '',
    });
  }
  return out;
}

const HEAD_ROWS: number[][] = [[], [3], [2, 3], [1, 2, 3], [1, 2, 3, 3]];

function pickAssist(M: Motion, side: Side, shooter: number, t: number, m: number): number {
  const sn = sideNum(side);
  const cands = M.bySide[side].filter((a) => a.idx !== shooter && a.row >= 3 && vis(a, t - 3) && a.end - EXIT_DUR > t + 3);
  if (cands.length === 0) return -1;
  const ws = cands.map((a) => {
    const p: Pt = { x: 0, y: MID };
    nominal(M, a.idx, t, p);
    return 1 + Math.abs(p.y - MID) / 20;
  });
  let r = rand01(M.gid, m, sn, 3, 71) * ws.reduce((s, w) => s + w, 0);
  for (let i = 0; i < cands.length; i++) {
    r -= ws[i];
    if (r <= 0) return cands[i].idx;
  }
  return cands[cands.length - 1].idx;
}

function pushOv(M: Motion, i: number, o: Ov): void {
  if (i >= 0) M.ovs[i].push(o);
}

function planEvent(M: Motion, S: PS, ev: RawEv, poss: (m: number) => Side): void {
  const g = M.gid;
  const side = ev.side;
  const other = otherSide(side);
  const sn = sideNum(side);
  const m = ev.m;
  const tShot0 = m + STRIKE_AT;
  let shooter = resolve(M, side, ev.shooterId, tShot0);
  if (shooter < 0) shooter = kickoffActor(M, side, tShot0);
  if (shooter < 0) return;
  let assist = ev.assistId ? resolve(M, side, ev.assistId, tShot0) : -1;
  if (assist === shooter) assist = -1;
  const realAssist = assist; // only a REAL assist id is ever labelled; a generated passer just makes the build-up readable
  if (assist < 0) assist = pickAssist(M, side, shooter, tShot0, m);
  const nPass = 2 + Math.floor(rand01(g, m, sn, 0, 61) * 4); // 2..5 passes, the last one is assist -> shooter
  const tail = assist >= 0 ? [assist, shooter] : [shooter];
  const used = new Set<number>(tail);
  const headCount = clamp(nPass + 1 - tail.length, 0, 4);
  const head: number[] = [];
  HEAD_ROWS[headCount].forEach((row, j) => {
    let c = M.bySide[side].filter((a) => a.row === row && !used.has(a.idx) && a.start <= tShot0 - 3 && a.end - EXIT_DUR > tShot0 + 3);
    if (c.length === 0) c = M.bySide[side].filter((a) => a.row >= 2 && a.row <= 3 && !used.has(a.idx) && a.start <= tShot0 - 3 && a.end - EXIT_DUR > tShot0 + 3);
    if (c.length === 0) return;
    const pick = c[Math.floor(rand01(g, m, sn, j, 72) * c.length) % c.length];
    used.add(pick.idx);
    head.push(pick.idx);
  });
  const nodes = [...head, ...tail];

  const eHold = 0.08;
  const eDur = 0.55;
  // a substitute who enters in this very minute must be on the pitch before he receives the ball
  const tailStart = Math.max(...tail.map((i) => M.actors[i].start));
  let tShot = Math.max(tShot0, S.t + 0.62, tailStart > 0 ? tailStart + 2 : 0);
  let tArr = tShot - 0.12;
  let durs: number[] = [];
  let holds: number[] = [];
  let total = 0;
  const calc = () => {
    durs = nodes.slice(0, -1).map((n, j) => passDur(nomDist(M, n, nodes[j + 1], tArr)));
    holds = nodes.slice(0, -1).map((_, j) => 0.1 + 0.1 * rand01(g, m, sn, j, 62));
    total = eHold + eDur + durs.reduce((s, v) => s + v, 0) + holds.reduce((s, v) => s + v, 0);
  };
  calc();
  while (tArr - total < S.t - 1e-9 && nodes.length > 2) {
    nodes.shift();
    calc();
  }
  const avail = tArr - S.t;
  let f = 1;
  if (avail < total) {
    f = Math.max(0.4, avail / total);
    if (avail < total * 0.4) {
      const shift = total * 0.4 - avail;
      tArr += shift;
      tShot += shift;
    }
  }
  const tc = tArr - total * f;
  circulate(M, S, tc, poss);

  // build-up: entry pass (or a short hold when the first node already has the ball), then the chain
  const tcReal = S.t;
  if (S.holder !== nodes[0]) {
    add(M, S, 'carry', S.side, S.holder, -1, eHold * f);
    add(M, S, S.side === side ? 'pass' : 'turnover', side, S.holder, nodes[0], eDur * f);
  } else add(M, S, 'carry', side, nodes[0], -1, (eHold + eDur) * f);
  S.side = side;
  S.holder = nodes[0];
  const arr: number[] = [S.t];
  let keyLeg = -1;
  for (let j = 0; j < nodes.length - 1; j++) {
    add(M, S, 'carry', side, nodes[j], -1, holds[j] * f);
    if (j === nodes.length - 2) keyLeg = M.legs.length;
    add(M, S, 'pass', side, nodes[j], nodes[j + 1], durs[j] * f);
    S.holder = nodes[j + 1];
    arr.push(S.t);
  }
  add(M, S, 'carry', side, shooter, -1, Math.max(0, tShot - S.t));

  // where the players run to during the build-up (own frame of `side`)
  const sy = clamp(MID + (((ev.shooterId % 7) + 7) % 7 - 3) * 3.2, 22, 46);
  const spot: Pt = { x: W - 13 - 6 * rand01(g, m, sn, 4, 73), y: sy };
  nodes.forEach((n, j) => {
    if (j === 0) return;
    const r = arr[j];
    const np: Pt = { x: W / 2, y: MID };
    nominal(M, n, r, np);
    let target: Pt = { x: np.x + 5, y: np.y + (MID - np.y) * 0.12 };
    let t1 = r + (holds[j] ?? 0) * f + 0.15;
    if (n === shooter) {
      target = spot;
      t1 = tShot + SHOT_DUR;
    } else if (n === assist) target = { x: W - 22, y: clamp(sy > MID ? sy - 14 : sy + 14, 8, 60) };
    pushOv(M, n, { t0: r - (n === shooter ? 1.4 : 1.1), t1, x: clamp(target.x, 2, W - 2), y: target.y });
  });

  // shot and outcome
  const gk = gkOf(M, other, tShot);
  const goalY = MID + (rand01(g, m, sn, 5, 74) - 0.5) * 6;
  let tGoal = 0;
  if (ev.outcome === 'goal') {
    const net: Pt = { x: W + 1.2, y: goalY };
    add(M, S, 'shot', side, shooter, -1, SHOT_DUR, undefined, net);
    tGoal = S.t;
    pushOv(M, shooter, { t0: tGoal, t1: tGoal + 1.5, x: W - 5, y: sy > MID ? H - 7 : 7 });
    add(M, S, 'rest', side, -1, -1, 0.15, net);
    const kick = kickoffActor(M, other, S.t + 0.5);
    const dur = Math.max(0.5, m + 1 - S.t);
    pushOv(M, kick, { t0: S.t - 0.2, t1: S.t + dur, x: W / 2 - BALL_OFF, y: MID });
    add(M, S, 'restart', side, -1, kick, dur, net);
    S.holder = kick;
    S.side = other;
  } else if (ev.outcome === 'save' && gk >= 0) {
    add(M, S, 'shot', side, shooter, gk, SHOT_DUR);
    S.holder = gk;
    S.side = other;
  } else if (ev.outcome === 'miss') {
    const wide: Pt = { x: W + 3.5, y: MID + (rand01(g, m, sn, 6, 75) < 0.5 ? -1 : 1) * (9 + rand01(g, m, sn, 7, 76) * 4) };
    add(M, S, 'shot', side, shooter, -1, SHOT_DUR, undefined, wide);
    add(M, S, 'rest', side, -1, -1, 0.25, wide);
    if (gk >= 0) {
      add(M, S, 'restart', side, -1, gk, 0.5, wide);
      S.holder = gk;
      S.side = other;
    } else {
      S.holder = kickoffActor(M, other, S.t);
      S.side = other;
    }
  } else {
    S.holder = shooter; // chance without a recorded result: he keeps the ball, nothing is invented
    S.side = side;
  }
  M.events.push({ m, side, shooter, assist: realAssist, shooterId: ev.shooterId, assistId: ev.assistId, outcome: ev.outcome, scorer: ev.scorer, chain: nodes, keyLeg, tc: tcReal, tShot, tGoal, tEnd: Math.max(m + 1, S.t) });
}

/* ----------------------------------------------------------------------------- per-step targets */

/** Targets of every player at time t (own frames). NaN = not on the pitch. fixed: 1 = override point, 2 = hold. */
function computeTargets(M: Motion, t: number, X: Float64Array, Y: Float64Array, fixed: Uint8Array, ball: Pt): void {
  const n = M.actors.length;
  X.fill(NaN);
  Y.fill(NaN);
  fixed.fill(0);
  const leg = legAt(M, t);
  const sh = shareAt(M, t);
  const bonus = 0.28;
  const aHome = clamp(2 * (sh - 0.5) + (leg.side === 'home' ? bonus : -bonus), -1, 1);
  const aAway = clamp(2 * (0.5 - sh) + (leg.side === 'away' ? bonus : -bonus), -1, 1);
  shapeSide(M, 'home', t, aHome, X, Y);
  shapeSide(M, 'away', t, aAway, X, Y);
  for (let i = 0; i < n; i++) {
    // the newest override wins (events were added after the exit walks)
    for (let q = M.ovs[i].length - 1; q >= 0; q--) {
      const o = M.ovs[i][q];
      if (t >= o.t0 - 1e-9 && t <= o.t1 + 1e-9) {
        if (o.hold) fixed[i] = 2;
        else {
          X[i] = o.x;
          Y[i] = o.y;
          fixed[i] = 1;
        }
        break;
      }
    }
  }
  const bh = intentHome(M, leg, t, X, Y);
  ball.x = bh.x;
  ball.y = bh.y;

  for (const side of SIDES) {
    const defending = side !== leg.side;
    const bx = homeX(side, bh.x);
    const by = bh.y;
    // the block follows the ball: sideways (more when defending) and in depth
    const dy = clamp((by - MID) * (defending ? 0.42 : 0.22), -15, 15);
    const dx = defending ? clamp((bx - 45) * 0.2, -8, 8) : clamp((bx - 40) * 0.12, -5, 5);
    for (const act of M.bySide[side]) {
      const i = act.idx;
      if (fixed[i] !== 0 || Number.isNaN(X[i])) continue;
      if (act.row === 1) {
        Y[i] += dy * 0.2;
        X[i] += dx * 0.1;
      } else {
        X[i] += dx;
        Y[i] += dy;
      }
    }
    if (defending) {
      // the nearest defender steps up to press the carrier, standing between the ball and his goal
      let best = -1;
      let bd = 1e9;
      for (const act of M.bySide[side]) {
        const i = act.idx;
        if (act.row === 1 || fixed[i] !== 0 || Number.isNaN(X[i])) continue;
        const d = Math.hypot(X[i] - bx, Y[i] - by);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      if (best >= 0 && bx > 14) {
        const wgt = clamp(1 - bd / 50, 0.3, 1);
        X[best] = lerp(X[best], bx - 4.2, wgt);
        Y[best] = lerp(Y[best], by + (MID - by) * 0.08, wgt);
      }
    }
  }
  // offside line = the last defender; attackers hold it (in his half only)
  const def = otherSide(leg.side);
  let minX = 1e9;
  for (const act of M.bySide[def]) if (act.row > 1 && !Number.isNaN(X[act.idx])) minX = Math.min(minX, X[act.idx]);
  if (minX < 1e9) {
    const lim = Math.max(W - minX - 0.3, W / 2 + 2);
    for (const act of M.bySide[leg.side]) if (act.row >= 3 && fixed[act.idx] === 0 && !Number.isNaN(X[act.idx]) && X[act.idx] > lim) X[act.idx] = lim;
  }
  if (t < 0.75) for (const act of M.actors) if (act.row > 1 && fixed[act.idx] === 0 && !Number.isNaN(X[act.idx])) X[act.idx] = Math.min(X[act.idx], 49);

  // soft collision avoidance (home frame)
  const idxs: number[] = [];
  for (let i = 0; i < n; i++) if (!Number.isNaN(X[i])) idxs.push(i);
  const hx = new Float64Array(n);
  const hy = new Float64Array(n);
  for (const i of idxs) {
    hx[i] = homeX(M.actors[i].side, X[i]);
    hy[i] = Y[i];
  }
  const weight = (i: number) => (fixed[i] !== 0 ? 0 : M.actors[i].row === 1 ? 0.3 : 1);
  for (let it = 0; it < 3; it++) {
    for (let a = 0; a < idxs.length; a++) {
      for (let b = a + 1; b < idxs.length; b++) {
        const i = idxs[a];
        const j = idxs[b];
        const wi = weight(i);
        const wj = weight(j);
        if (wi + wj === 0) continue;
        const min = M.actors[i].side === M.actors[j].side ? MIN_SAME : MIN_OTHER;
        let ddx = hx[j] - hx[i];
        let ddy = hy[j] - hy[i];
        let d = Math.hypot(ddx, ddy);
        if (d >= min) continue;
        if (d < 1e-6) {
          ddx = 0;
          ddy = a % 2 ? 1 : -1;
          d = 1;
        }
        const push = min - d;
        const ux = ddx / d;
        const uy = ddy / d;
        hx[i] -= (ux * push * wi) / (wi + wj);
        hy[i] -= (uy * push * wi) / (wi + wj);
        hx[j] += (ux * push * wj) / (wi + wj);
        hy[j] += (uy * push * wj) / (wi + wj);
      }
    }
  }
  for (const i of idxs) {
    if (fixed[i] !== 0) continue;
    X[i] = clamp(homeX(M.actors[i].side, hx[i]), 1.5, W - 1.5);
    Y[i] = clamp(hy[i], 3.2, H - 3.2);
  }
}

/* ------------------------------------------------------------------------------------------ build */

const cache = new WeakMap<GameFull, Motion>();

/** Counters for tests and the performance overlay: how many motions were started and how many time slices were used. */
export const motionStats = { builds: 0, slices: 0 };

/** The motion of a report if it is already built (no work), else null. */
export function peekMotion(report: GameFull, lineups: GameLineups | null): Motion | null {
  const hit = cache.get(report);
  return hit && hit.lineups === lineups ? hit : null;
}

/**
 * Builds the motion in one go (the same generator that prepareMotion slices). Use it in tests and scripts only: the
 * screens call prepareMotion, so the heavy work never runs inside a render or an animation frame.
 */
export function buildMotion(report: GameFull, lineups: GameLineups | null): Motion {
  const hit = peekMotion(report, lineups);
  if (hit) return hit;
  const gen = makeGen(report, lineups);
  let r = gen.next();
  while (!r.done) r = gen.next();
  cache.set(report, r.value);
  return r.value;
}

const pending = new WeakMap<GameFull, { lineups: GameLineups | null; promise: Promise<Motion> }>();
/** Time budget of one slice, in ms (a frame is 16.7 ms: the rest is left to painting and input). */
const SLICE_MS = 6;

function nextSlot(): Promise<void> {
  return new Promise((resolve) => {
    const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (typeof ric === 'function') ric(() => resolve(), { timeout: 120 });
    else setTimeout(resolve, 0);
  });
}

/**
 * Builds the motion in small time slices (about 6 ms each, between event-loop turns / idle periods), so the page
 * keeps painting and answering touches while it is prepared. Resolves with the cached motion when it already exists.
 * Several callers for the same report share one build.
 */
export function prepareMotion(report: GameFull, lineups: GameLineups | null): Promise<Motion> {
  const hit = peekMotion(report, lineups);
  if (hit) return Promise.resolve(hit);
  const running = pending.get(report);
  if (running && running.lineups === lineups) return running.promise;
  const promise = (async () => {
    const gen = makeGen(report, lineups);
    for (;;) {
      const t0 = performance.now();
      motionStats.slices++;
      do {
        const r = gen.next();
        if (r.done) {
          cache.set(report, r.value);
          return r.value;
        }
      } while (performance.now() - t0 < SLICE_MS);
      await nextSlot();
    }
  })().finally(() => {
    if (pending.get(report)?.lineups === lineups) pending.delete(report);
  });
  pending.set(report, { lineups, promise });
  return promise;
}

function* makeGen(report: GameFull, lineups: GameLineups | null): Generator<void, Motion, void> {
  motionStats.builds++;
  const gid = report.game?.gameId ?? 0;
  const last = lastMinuteOf(report);
  const end = last + 2;
  const steps = Math.ceil(end / DT);
  const actors: Actor[] = [];
  for (const side of SIDES) {
    const players = side === 'home' ? (lineups?.homeLineup.players ?? report.homeTeam.players) : (lineups?.awayLineup.players ?? report.awayTeam.players);
    for (const s of buildSlots(players)) {
      const name = s.p.name.fullName;
      actors.push({
        idx: actors.length,
        key: `${side}-${s.p.playerId}`,
        id: s.p.playerId,
        side,
        name,
        label: s.p.shirtNumber && s.p.shirtNumber > 0 ? String(s.p.shirtNumber) : initials(name),
        row: s.row,
        order: s.order,
        start: s.start,
        end: s.end,
        sub: s.start > 0,
        p: s.p,
      });
    }
  }
  const bySide: Record<Side, Actor[]> = { home: [], away: [] };
  for (const a of actors) bySide[a.side].push(a);
  for (const s of SIDES) bySide[s].sort((a, b) => a.row - b.row || a.order - b.order);

  const flags = new Map<number, boolean>();
  for (const mr of report.minutes) if (typeof mr.homeTeamPossession === 'boolean') flags.set(mr.minute, mr.homeTeamPossession);
  const m2 = report.minutes.filter((m) => m.period >= 2).reduce((mm, x) => Math.min(mm, x.minute), Infinity);
  const n = actors.length;
  const M: Motion = {
    gid,
    last,
    end,
    steps,
    t2: m2,
    actors,
    bySide,
    legs: [],
    events: [],
    cuts: Number.isFinite(m2) ? [m2] : [],
    flags,
    share: buildShare(report, last, flags),
    ovs: actors.map(() => []),
    refOvs: [],
    physios: [],
    kS: actors.map((a) => (a.start > 0 ? Math.ceil(a.start / DT - 1e-9) : 0)),
    kL: actors.map((a) => (Number.isFinite(a.end) ? Math.min(steps, Math.ceil(a.end / DT - 1e-9)) : steps)),
    px: actors.map(() => new Float32Array(steps + 2)),
    py: actors.map(() => new Float32Array(steps + 2)),
    rx: new Float32Array(steps + 2),
    ry: new Float32Array(steps + 2),
    jph: actors.map((a) => rand01(gid, a.id, sideNum(a.side), 91) * 6.283),
    jw: actors.map((a) => 6.283 * (0.35 + 0.25 * rand01(gid, a.id, sideNum(a.side), 92))),
    cards: [],
    injuries: [],
    lineups,
    cache: new Map(),
  };
  const byId = (id: number): number => {
    const a = actors.find((x) => x.id === id);
    return a ? a.idx : -1;
  };

  // possession per minute: the recorded flag, otherwise a seeded draw weighted by the share
  const poss = (m: number): Side => {
    const f = flags.get(m);
    if (f !== undefined) return f ? 'home' : 'away';
    return rand01(gid, m, 77) < M.share[clamp(m, 0, M.share.length - 1)] ? 'home' : 'away';
  };

  // substitutions and red cards: the dot walks to the touchline before his last minute
  for (const a of actors) {
    if (!Number.isFinite(a.end) || a.end > end) continue;
    const t0 = a.end - EXIT_DUR;
    const np: Pt = { x: 30, y: MID };
    nominal(M, a.idx, Math.max(a.start, t0), np);
    M.ovs[a.idx].push({ t0, t1: a.end, x: np.x, y: np.y < MID ? -2.5 : H + 2.5 });
  }
  // cards and injuries from the events: the offender / injured player stands still, the referee (or the physio) comes
  for (const mr of report.minutes) {
    for (const ev of mr.events) {
      if (ev.type === 10 && ev.offenderId) {
        const i = byId(ev.offenderId);
        if (i < 0) continue;
        M.cards.push({ minute: mr.minute, idx: i, red: !!ev.red });
        M.ovs[i].push({ t0: mr.minute, t1: mr.minute + 1, x: 0, y: 0, hold: true });
        M.refOvs.push({ t0: mr.minute, t1: mr.minute + 1.2, idx: i });
      }
      if (ev.type === 20 && ev.injuredId) {
        const i = byId(ev.injuredId);
        if (i < 0) continue;
        M.injuries.push({ minute: mr.minute, idx: i });
        M.ovs[i].push({ t0: mr.minute, t1: mr.minute + 2.5, x: 0, y: 0, hold: true });
        const kS = Math.round(mr.minute / DT);
        const kL = Math.min(steps, Math.round((mr.minute + 2.5) / DT));
        M.physios.push({ injured: i, t0: mr.minute, t1: mr.minute + 2.5, kS, kL, x: new Float32Array(steps + 2), y: new Float32Array(steps + 2) });
      }
    }
  }

  // plan the ball
  const S: PS = { t: 0, holder: 0, side: poss(0), mi: -1, mc: 0 };
  S.holder = kickoffActor(M, S.side, 0);
  for (const ev of collectEvents(report)) {
    planEvent(M, S, ev, poss);
    yield;
  }
  circulate(M, S, end, poss);
  yield;
  if (M.legs.length === 0) add(M, S, 'carry', S.side, S.holder, -1, end);

  // waypoints
  const X = new Float64Array(n);
  const Y = new Float64Array(n);
  const fixed = new Uint8Array(n);
  const ball: Pt = { x: W / 2, y: MID };
  const maxStep = V_WP * DT;
  for (let k = 0; k <= steps; k++) {
    if (k > 0 && (k & 7) === 0) yield; // about every 2 match minutes of waypoints: a slice is a few ms
    const t = k * DT;
    computeTargets(M, t, X, Y, fixed, ball);
    for (const act of actors) {
      const i = act.idx;
      if (k < M.kS[i] || k > M.kL[i]) continue;
      const px = M.px[i];
      const py = M.py[i];
      const valid = !Number.isNaN(X[i]);
      if (k === M.kS[i]) {
        px[k] = valid ? X[i] : 30;
        py[k] = valid ? (act.start > 0 ? (Y[i] < MID ? -2.5 : H + 2.5) : Y[i]) : MID;
        continue;
      }
      const prx = px[k - 1];
      const pry = py[k - 1];
      if (fixed[i] === 2 || !valid) {
        px[k] = prx;
        py[k] = pry;
        continue;
      }
      const dx = X[i] - prx;
      const dy = Y[i] - pry;
      const len = Math.hypot(dx, dy);
      const sc = len > maxStep ? maxStep / len : 1;
      px[k] = prx + dx * sc;
      py[k] = pry + dy * sc;
    }
    // referee: follows the ball at a distance, goes to the offender on a card
    let tx = clamp(ball.x - 5.5, 2, W - 2);
    let ty = clamp(ball.y + 5, 2, H - 2);
    for (const o of M.refOvs) {
      if (t >= o.t0 && t <= o.t1) {
        const a = actors[o.idx];
        if (k >= M.kS[o.idx] && k <= M.kL[o.idx]) {
          tx = homeX(a.side, M.px[o.idx][k]) + 3.4;
          ty = M.py[o.idx][k] + 3.2;
        }
        break;
      }
    }
    if (k === 0) {
      M.rx[0] = W / 2 - 6;
      M.ry[0] = MID + 4;
    } else {
      const dx = tx - M.rx[k - 1];
      const dy = ty - M.ry[k - 1];
      const len = Math.hypot(dx, dy);
      const sc = len > V_REF * DT ? (V_REF * DT) / len : 1;
      M.rx[k] = M.rx[k - 1] + dx * sc;
      M.ry[k] = M.ry[k - 1] + dy * sc;
    }
    // physio: runs on from the touchline to the injured player
    for (const p of M.physios) {
      if (k < p.kS || k > p.kL) continue;
      const a = actors[p.injured];
      const ix = homeX(a.side, M.px[p.injured][k]);
      const iy = M.py[p.injured][k];
      const edge = iy < MID ? -2.5 : H + 2.5;
      if (k === p.kS) {
        p.x[k] = ix;
        p.y[k] = edge;
        continue;
      }
      const dx = ix - 3.4 - p.x[k - 1];
      const dy = iy + (iy < MID ? -3.4 : 3.4) - p.y[k - 1];
      const len = Math.hypot(dx, dy);
      const sc = len > maxStep ? maxStep / len : 1;
      p.x[k] = p.x[k - 1] + dx * sc;
      p.y[k] = p.y[k - 1] + dy * sc;
    }
  }
  M.cache.clear();
  return M;
}

/* ---------------------------------------------------------------------------------------- sampling */

function hermite(arr: Float32Array, k: number, kS: number, kL: number, s: number): number {
  const p0 = arr[k];
  const p1 = arr[k + 1];
  const m0 = k <= kS ? 0 : (p1 - arr[k - 1]) / (2 * DT);
  const m1 = k + 1 >= kL ? 0 : (arr[k + 2] - p0) / (2 * DT);
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 * DT + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * m1 * DT;
}

/** Position (own frame) of actor i at t, with a little idle jitter when he is standing. false = not on the pitch. */
function ownPos(M: Motion, i: number, t: number, out: Pt): boolean {
  const a = M.actors[i];
  if (t < a.start || t >= a.end) return false;
  const kS = M.kS[i];
  const kL = M.kL[i];
  if (kL <= kS) return false;
  const f = t / DT;
  let k = Math.floor(f);
  if (k < kS) k = kS;
  if (k > kL - 1) k = kL - 1;
  const s = clamp(f - k, 0, 1);
  const px = M.px[i];
  const py = M.py[i];
  let x = hermite(px, k, kS, kL, s);
  let y = hermite(py, k, kS, kL, s);
  const seg = Math.hypot(px[k + 1] - px[k], py[k + 1] - py[k]) / DT;
  const idle = clamp(1 - seg / 1.5, 0, 1);
  if (idle > 0) {
    x += idle * 0.22 * Math.sin(M.jw[i] * t + M.jph[i]);
    y += idle * 0.22 * Math.cos(M.jw[i] * t * 0.8 + M.jph[i] * 1.3);
  }
  out.x = x;
  out.y = y;
  return true;
}

/** World position of a player at time tt (period of tt). */
function actorWorld(M: Motion, i: number, tt: number): Pt | null {
  const p: Pt = { x: 0, y: 0 };
  if (!ownPos(M, i, tt, p)) return null;
  return { x: worldX(M.actors[i].side, periodAt(M, tt), p.x), y: p.y };
}

const ease = (u: number, p: number) => 1 - Math.pow(1 - clamp(u, 0, 1), p);

export interface MBall {
  x: number;
  y: number;
  mode: LegMode;
  holder: number; // actor index carrying / just passing the ball, -1 = none
  leg: number; // index into motion.legs
}

function ballAt(M: Motion, t: number, out: MBall): void {
  out.leg = legIndex(M, t);
  const leg = M.legs[out.leg];
  out.mode = leg.mode;
  out.holder = -1;
  const u = clamp((t - leg.t0) / Math.max(1e-6, leg.t1 - leg.t0), 0, 1);
  const centre: Pt = { x: W / 2, y: MID };
  const at = (i: number, tt: number): Pt | null => {
    if (i < 0) return null;
    const p = actorWorld(M, i, tt);
    return p ? { x: p.x + dirW(M.actors[i].side, periodAt(M, tt)) * BALL_OFF, y: p.y } : null;
  };
  const pt = (p: Pt | undefined, tt: number): Pt | null => (p ? { x: worldX(leg.side, periodAt(M, tt), p.x), y: p.y } : null);
  let r: Pt | null;
  switch (leg.mode) {
    case 'carry':
      r = at(leg.from, t);
      out.holder = leg.from;
      break;
    case 'pass':
    case 'turnover': {
      const a = at(leg.from, leg.t0);
      const b = at(leg.to, leg.t1);
      r = a && b ? mix(a, b, ease(u, 1.7)) : (a ?? b);
      out.holder = u >= 0.98 ? leg.to : leg.from;
      break;
    }
    case 'shot': {
      const a = at(leg.from, leg.t0);
      const b = leg.to >= 0 ? at(leg.to, leg.t1) : pt(leg.p1, leg.t1);
      r = a && b ? mix(a, b, ease(u, 1.4)) : (a ?? b);
      out.holder = u < 0.12 ? leg.from : -1;
      break;
    }
    case 'rest':
      r = pt(leg.p0, t);
      break;
    default: {
      const a = pt(leg.p0, leg.t0);
      const b = at(leg.to, leg.t1);
      r = a && b ? mix(a, b, ease(u, 1.7)) : (a ?? b);
      out.holder = u >= 0.98 ? leg.to : -1;
    }
  }
  const p = r ?? centre;
  out.x = p.x;
  out.y = p.y;
}

/** The ball over the last `span` minutes (newest first), for the optional trail. */
export function ballTrail(M: Motion, t: number, count = 12, span = 0.7): Pt[] {
  const out: Pt[] = [];
  const b: MBall = { x: 0, y: 0, mode: 'carry', holder: -1, leg: 0 };
  for (let i = 0; i < count; i++) {
    ballAt(M, Math.max(0, t - (span * i) / Math.max(1, count - 1)), b);
    out.push({ x: b.x, y: b.y });
  }
  return out;
}

export interface MDot {
  idx: number;
  key: string;
  id: number;
  side: Side;
  x: number;
  y: number;
  on: boolean;
  alpha: number; // < 1 while a substitute enters or a player leaves
}

export interface MFrame {
  t: number;
  period: number;
  dots: MDot[];
  ball: MBall;
  ref: Pt;
  physio: { x: number; y: number; on: boolean };
  pass: { x0: number; y0: number; x1: number; y1: number; alpha: number };
  offside: { x: number; on: boolean };
  active: number[];
  goal: { side: Side; scorer: string; scorerId: number } | null;
  pulse: number; // actor idx celebrating, -1 none
}

/**
 * Which passes get a line: 'never'; 'key' = only the LAST pass of a chance / shot / goal build-up (assist -> shooter, the
 * only passes that end at REAL players of the report); 'always' = every pass, including the generated quiet circulation.
 */
export type PassMode = 'never' | 'key' | 'always';
export interface SampleOpts {
  passes?: PassMode;
  /** how long (timeline minutes) a pass line takes to fade out after the ball arrived */
  fade?: number;
}

export function createFrame(M: Motion): MFrame {
  return {
    t: 0,
    period: 1,
    dots: M.actors.map((a) => ({ idx: a.idx, key: a.key, id: a.id, side: a.side, x: 0, y: 0, on: false, alpha: 1 })),
    ball: { x: W / 2, y: MID, mode: 'carry', holder: -1, leg: 0 },
    ref: { x: W / 2, y: MID },
    physio: { x: 0, y: 0, on: false },
    pass: { x0: 0, y0: 0, x1: 0, y1: 0, alpha: 0 },
    offside: { x: 0, on: false },
    active: [],
    goal: null,
    pulse: -1,
  };
}

/** The whole picture at time t (match minutes, float). Pure: the same t always gives the same frame. */
export function sampleFrame(M: Motion, t: number, F: MFrame = createFrame(M), opts?: SampleOpts): MFrame {
  const tt = clamp(t, 0, M.end);
  const per = periodAt(M, tt);
  F.t = tt;
  F.period = per;
  const p: Pt = { x: 0, y: 0 };
  for (const d of F.dots) {
    const a = M.actors[d.idx];
    d.on = ownPos(M, d.idx, tt, p);
    if (d.on) {
      d.x = worldX(a.side, per, p.x);
      d.y = p.y;
      let al = 1;
      if (a.start > 0) al = Math.min(al, clamp((tt - a.start) / 0.5, 0, 1));
      if (Number.isFinite(a.end)) al = Math.min(al, clamp((a.end - tt) / 0.6, 0, 1));
      d.alpha = al;
    }
  }
  ballAt(M, tt, F.ball);

  const fr = clamp(tt / DT, 0, M.steps - 1);
  const k = Math.floor(fr);
  const s = fr - k;
  F.ref.x = worldX('home', per, lerp(M.rx[k], M.rx[k + 1], smooth(s)));
  F.ref.y = lerp(M.ry[k], M.ry[k + 1], smooth(s));

  F.physio.on = false;
  for (const ph of M.physios) {
    if (tt >= ph.t0 && tt < ph.t1 && ph.kL > ph.kS) {
      const kk = clamp(k, ph.kS, ph.kL - 1);
      const ss = clamp(fr - kk, 0, 1);
      F.physio.on = true;
      F.physio.x = worldX('home', per, lerp(ph.x[kk], ph.x[kk + 1], smooth(ss)));
      F.physio.y = lerp(ph.y[kk], ph.y[kk + 1], smooth(ss));
    }
  }

  // faint line of the last pass, fading out (default 'always' = the original behaviour; the screens ask for 'key')
  F.pass.alpha = 0;
  const passMode = opts?.passes ?? 'always';
  if (passMode === 'key') {
    const fade = Math.max(0.2, opts?.fade ?? 0.8);
    let best: Leg | null = null;
    for (const ev of M.events) {
      if (ev.keyLeg < 0) continue;
      const leg = M.legs[ev.keyLeg];
      if (leg && leg.t0 <= tt && tt - leg.t1 < fade && (!best || leg.t0 > best.t0)) best = leg;
    }
    if (best && best.from >= 0 && best.to >= 0) {
      const alpha = tt <= best.t1 ? 0.85 : 0.85 * (1 - (tt - best.t1) / fade);
      const a = actorWorld(M, best.from, best.t0);
      const b = actorWorld(M, best.to, best.t1);
      if (a && b && alpha > 0.02) {
        F.pass.x0 = a.x;
        F.pass.y0 = a.y;
        F.pass.x1 = b.x;
        F.pass.y1 = b.y;
        F.pass.alpha = alpha;
      }
    }
  }
  for (let j = F.ball.leg, c = 0; passMode === 'always' && j >= 0 && c < 6; j--, c++) {
    const leg = M.legs[j];
    if (leg.mode !== 'pass' && leg.mode !== 'turnover' && leg.mode !== 'shot') continue;
    const age = tt - leg.t1;
    const alpha = age <= 0 ? 0.85 : 0.85 * (1 - age / 1.4);
    if (alpha <= 0.02) break;
    const a = leg.from >= 0 ? actorWorld(M, leg.from, leg.t0) : null;
    const b = leg.to >= 0 ? actorWorld(M, leg.to, leg.t1) : leg.p1 ? { x: worldX(leg.side, periodAt(M, leg.t1), leg.p1.x), y: leg.p1.y } : null;
    if (a && b) {
      F.pass.x0 = a.x;
      F.pass.y0 = a.y;
      F.pass.x1 = b.x;
      F.pass.y1 = b.y;
      F.pass.alpha = alpha;
    }
    break;
  }

  // offside line: the last outfield defender of the team without the ball
  const legNow = M.legs[F.ball.leg];
  const def = otherSide(legNow.side);
  F.offside.on = false;
  let bestOwn = 1e9;
  for (const a of M.bySide[def]) {
    const d = F.dots[a.idx];
    if (!d.on || a.row <= 1 || tt >= a.end - EXIT_DUR) continue;
    const own = worldX(def, per, d.x); // the mirror is its own inverse: back to his own frame
    if (own < bestOwn) {
      bestOwn = own;
      F.offside.x = d.x;
      F.offside.on = legNow.mode !== 'rest';
    }
  }

  F.active = [];
  F.goal = null;
  F.pulse = -1;
  for (const ev of M.events) {
    if (tt >= ev.tc - 0.2 && tt < ev.tEnd) {
      F.active.push(ev.shooter);
      if (ev.assist >= 0) F.active.push(ev.assist);
    }
    if (ev.outcome === 'goal') {
      if (tt >= ev.tGoal - SHOT_DUR * 0.1 && tt < ev.tEnd) F.goal = { side: ev.side, scorer: ev.scorer, scorerId: ev.shooterId };
      if (tt >= ev.tGoal && tt < ev.tGoal + 0.9) F.pulse = ev.shooter;
    }
  }
  return F;
}

/* ---------------------------------------------------------------------------------------- markers */

export interface Mark {
  card?: 'yellow' | 'red';
  injured: boolean;
  goals: number;
  sub: boolean;
}

/** State markers per actor at a report minute: same rules as the old view (lineup minutes + card / injury events). */
export function markersAt(M: Motion, minute: number): Mark[] {
  return M.actors.map((a) => {
    const p = a.p;
    const mk: Mark = { injured: false, goals: 0, sub: a.sub };
    if ((p.redCardMinute ?? 0) > 0 && minute >= (p.redCardMinute as number)) mk.card = 'red';
    else if ((p.yellowCardMinute ?? 0) > 0 && minute >= (p.yellowCardMinute as number)) mk.card = 'yellow';
    if ((p.injuryMinute ?? 0) > 0 && minute >= (p.injuryMinute as number)) mk.injured = true;
    mk.goals = (p.goalMinutes ?? []).filter((x) => x <= minute).length;
    return mk;
  }).map((mk, i) => {
    for (const c of M.cards) if (c.idx === i && c.minute <= minute && mk.card !== 'red') mk.card = c.red ? 'red' : 'yellow';
    for (const j of M.injuries) if (j.idx === i && j.minute <= minute) mk.injured = true;
    return mk;
  });
}
