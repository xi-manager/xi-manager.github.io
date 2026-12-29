// Schematic 2D view model. The API gives NO coordinates: positions are generated from the real lineups
// (GK/D/MF/F rows, per-player in/out/card/injury minutes), per-minute possession, period (ends swap at
// half-time) and the real chance/goal/assist/card/injury events. Nothing here invents events or scores:
// the score comes from scoreAt() over the real goal events.
import type { GameFull, GameLineups, LineupPlayer, TeamColor } from '../api/types';
import { scoreAt, type ReplayItem } from './replay';

export const PITCH_W = 105;
export const PITCH_H = 68;
export type Side = 'home' | 'away';
export type Phase = 'build' | 'strike' | 'result';

export interface Dot {
  id: number;
  name: string;
  label: string; // shirt number or initials
  side: Side;
  row: number; // 1 GK, 2 D, 3 MF, 4 F
  x: number;
  y: number;
  card?: 'yellow' | 'red';
  injured?: boolean;
  goals?: number; // goals scored so far (from goalMinutes)
  sub?: boolean; // came on from the bench
  active?: boolean; // involved in the current chance/goal
}

export interface Frame {
  dots: Dot[];
  ball: { x: number; y: number };
  possession: Side | null;
  period: number;
  score: { home: number; away: number };
  goal?: { side: Side; scorer: string; scorerId?: number };
}

const ROW_X = [0, 6, 24, 42, 60]; // index = row; home attacks to the right in period 1
const ROW_SHIFT = [0, 0.1, 0.6, 1, 1.2];
const DEFAULT_ROWS: number[] = [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4];

export interface Slot {
  p: LineupPlayer;
  row: number;
  order: number;
  start: number; // first visible minute
  end: number; // first minute NOT visible (Infinity = until the end)
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .slice(0, 2)
    .join('');

/** Starters take their lineup row; substitutes take the slot of the player who left at the same minute. */
export function buildSlots(players: LineupPlayer[] | undefined): Slot[] {
  const list = players ?? [];
  const starters = list.filter((p) => p.lineupPosition.id >= 1 && p.lineupPosition.id <= 4 && !((p.playerInMinute ?? 0) > 0));
  if (starters.length !== 11) {
    // lineup unknown/incomplete: neutral 4-4-2 placeholders (negative ids never match events)
    return DEFAULT_ROWS.map((row, i) => ({ p: { playerId: -(i + 1), name: { fullName: '' }, lineupPosition: { id: row } }, row, order: row * 100 + i, start: 0, end: Infinity }));
  }
  const slots: Slot[] = [...starters]
    .sort((a, b) => a.lineupPosition.id - b.lineupPosition.id || a.playerId - b.playerId)
    .map((p, i) => ({
      p,
      row: p.lineupPosition.id,
      order: i,
      start: 0,
      end: Math.min((p.playerOutMinute ?? 0) > 0 ? (p.playerOutMinute as number) : Infinity, (p.redCardMinute ?? 0) > 0 ? (p.redCardMinute as number) + 1 : Infinity),
    }));
  const taken = new Set<Slot>();
  for (const sub of list.filter((p) => (p.playerInMinute ?? 0) > 0).sort((a, b) => (a.playerInMinute ?? 0) - (b.playerInMinute ?? 0))) {
    const m = sub.playerInMinute as number;
    const out = [...slots].find((s) => !taken.has(s) && (s.p.playerOutMinute ?? 0) === m);
    if (out) taken.add(out);
    const row = out ? out.row : sub.lineupPosition.id >= 1 && sub.lineupPosition.id <= 4 ? sub.lineupPosition.id : (sub.prefPlayPosition?.id ?? 3);
    slots.push({
      p: sub,
      row: Math.min(4, Math.max(1, row)),
      order: out ? out.order + 0.5 : 99,
      start: m,
      end: Math.min((sub.playerOutMinute ?? 0) > 0 ? (sub.playerOutMinute as number) : Infinity, (sub.redCardMinute ?? 0) > 0 ? (sub.redCardMinute as number) + 1 : Infinity),
    });
  }
  return slots;
}

/** Dots visible at `minute`, spread evenly per row (no possession shift yet). */
export function baseDots(slots: Slot[], side: Side, minute: number): Dot[] {
  const visible = slots.filter((s) => minute >= s.start && minute < s.end);
  const out: Dot[] = [];
  for (let row = 1; row <= 4; row++) {
    const inRow = visible.filter((s) => s.row === row).sort((a, b) => a.order - b.order);
    inRow.forEach((s, i) => {
      const p = s.p;
      const dot: Dot = {
        id: p.playerId,
        name: p.name.fullName,
        label: p.shirtNumber && p.shirtNumber > 0 ? String(p.shirtNumber) : initials(p.name.fullName),
        side,
        row,
        x: side === 'home' ? ROW_X[row] : PITCH_W - ROW_X[row],
        y: ((i + 1) * PITCH_H) / (inRow.length + 1),
      };
      if ((p.redCardMinute ?? 0) > 0 && minute >= (p.redCardMinute as number)) dot.card = 'red';
      else if ((p.yellowCardMinute ?? 0) > 0 && minute >= (p.yellowCardMinute as number)) dot.card = 'yellow';
      if ((p.injuryMinute ?? 0) > 0 && minute >= (p.injuryMinute as number)) dot.injured = true;
      const scored = (p.goalMinutes ?? []).filter((m) => m <= minute).length;
      if (scored > 0) dot.goals = scored;
      if (s.start > 0) dot.sub = true;
      out.push(dot);
    });
  }
  return out;
}

function stateAt(report: GameFull, minute: number): { possession: Side | null; period: number } {
  let possession: Side | null = null;
  let period = 1;
  let lastMin = -1;
  for (const m of report.minutes) {
    if (m.minute <= minute && m.minute >= lastMin) {
      lastMin = m.minute;
      period = m.period;
      if (typeof m.homeTeamPossession === 'boolean') possession = m.homeTeamPossession ? 'home' : 'away';
    }
  }
  return { possession, period };
}

const rgb = (c?: TeamColor) => (c ? `rgb(${c.r}, ${c.g}, ${c.b})` : undefined);
const dist = (a: TeamColor, b: TeamColor) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
/** Real team colours when they are distinct enough; otherwise the token fallbacks (CSS vars). */
export function teamColors(report: GameFull): { home: string; away: string } {
  const h = report.homeTeam.color;
  const a = report.awayTeam.color;
  if (h && a && dist(h, a) > 90) return { home: rgb(h) as string, away: rgb(a) as string };
  return { home: 'var(--home-dot)', away: 'var(--away-dot)' };
}
export const inkFor = (c?: TeamColor): string => (c && (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255 > 0.55 ? '#10241a' : '#ffffff');

const sideOf = (report: GameFull, teamId: number): Side => (teamId === report.homeTeam.id ? 'home' : 'away');
const attackX = (side: Side) => (side === 'home' ? 88 : PITCH_W - 88);
const goalX = (side: Side) => (side === 'home' ? PITCH_W : 0);

export function frameAt(report: GameFull, lineups: GameLineups | null, items: ReplayItem[], minute: number, phase: Phase): Frame {
  const homeSlots = buildSlots(lineups?.homeLineup.players ?? report.homeTeam.players);
  const awaySlots = buildSlots(lineups?.awayLineup.players ?? report.awayTeam.players);
  const { possession, period } = stateAt(report, minute);
  const score = scoreAt(items, minute);
  const dots: Dot[] = [...baseDots(homeSlots, 'home', minute), ...baseDots(awaySlots, 'away', minute)];

  // 1) Team blocks move up the pitch with possession.
  for (const d of dots) {
    const dir = d.side === 'home' ? 1 : -1;
    const base = possession === null ? 0 : possession === d.side ? 7 : -3;
    d.x += dir * base * ROW_SHIFT[d.row];
  }
  let ball = { x: PITCH_W / 2 + (possession === 'home' ? 8 : possession === 'away' ? -8 : 0), y: PITCH_H / 2 };

  // 2) Card/injury markers from events (also covers reports without minute fields).
  for (const m of report.minutes) {
    if (m.minute > minute) continue;
    for (const ev of m.events) {
      if (ev.type === 10 && ev.offenderId) {
        const d = dots.find((x) => x.id === ev.offenderId);
        if (d && d.card !== 'red') d.card = ev.red ? 'red' : 'yellow';
      }
      if (ev.type === 20 && ev.injuredId) {
        const d = dots.find((x) => x.id === ev.injuredId);
        if (d) d.injured = true;
      }
    }
  }

  // 3) The current minute's chance: assist -> shooter -> outcome, in three phases.
  const cur = report.minutes.find((m) => m.minute === minute);
  let goal: Frame['goal'];
  if (cur) {
    const chance = cur.events.find((e) => e.type === 50);
    const goalEv = cur.events.find((e) => e.type === 60);
    const result = cur.events.find((e) => e.type === 70);
    const attacker = chance ?? goalEv;
    if (attacker) {
      const side = sideOf(report, attacker.teamId);
      const shooterId = goalEv?.scorerId ?? chance?.playerId;
      const shooter = shooterId ? dots.find((d) => d.id === shooterId) : undefined;
      const assister = goalEv?.assistId ? dots.find((d) => d.id === goalEv.assistId) : undefined;
      const sy = PITCH_H / 2 + (((shooterId ?? 0) % 7) - 3) * 3;
      const ax = attackX(side);
      if (assister) {
        assister.x = ax - (side === 'home' ? 14 : -14);
        assister.y = sy > PITCH_H / 2 ? sy - 14 : sy + 14;
        assister.active = true;
      }
      if (shooter) {
        shooter.active = true;
        if (phase !== 'build') {
          shooter.x = ax;
          shooter.y = sy;
        } else {
          shooter.x = ax - (side === 'home' ? 6 : -6);
          shooter.y = sy;
        }
      }
      for (const d of dots) if (d.side === side && d.row === 4 && !d.active) d.x += (side === 'home' ? 1 : -1) * 6;
      if (phase === 'build') ball = assister ? { x: assister.x, y: assister.y } : shooter ? { x: shooter.x, y: shooter.y } : { x: ax - (side === 'home' ? 12 : -12), y: sy };
      else {
        ball = shooter ? { x: shooter.x, y: shooter.y } : { x: ax, y: sy };
        if (phase === 'result') {
          const defGk = dots.find((d) => d.side !== side && d.row === 1);
          if (goalEv) {
            ball = { x: goalX(side), y: PITCH_H / 2 };
            goal = { side, scorer: goalEv.scorerName ?? '', scorerId: goalEv.scorerId };
          } else if (result?.resultType === 1) ball = defGk ? { x: defGk.x, y: defGk.y } : { x: side === 'home' ? PITCH_W - 6 : 6, y: PITCH_H / 2 };
          else if (result) ball = { x: goalX(side) + (side === 'home' ? 3 : -3), y: PITCH_H / 2 + 10 };
        }
      }
    }
  }

  // 4) Teams swap ends in the second half.
  if (period >= 2) {
    for (const d of dots) d.x = PITCH_W - d.x;
    ball = { x: PITCH_W - ball.x, y: ball.y };
  }
  return { dots, ball, possession, period, score, goal };
}

export interface PlayerLine {
  id: number;
  name: string;
  side: Side;
  row: number;
  goals: number;
  assists: number;
  yellow: boolean;
  red: boolean;
  rating: number;
}

/** Full-time list: players who took part (starters and used substitutes) with rating and key actions. */
export function playerLines(lineups: GameLineups | null): PlayerLine[] {
  if (!lineups) return [];
  const out: PlayerLine[] = [];
  const add = (players: LineupPlayer[], side: Side) => {
    for (const s of buildSlots(players)) {
      if (s.p.playerId < 0) continue;
      out.push({ id: s.p.playerId, name: s.p.name.fullName, side, row: s.row, goals: s.p.goalMinutes?.length ?? 0, assists: s.p.assistMinutes?.length ?? 0, yellow: (s.p.yellowCardMinute ?? 0) > 0, red: (s.p.redCardMinute ?? 0) > 0, rating: s.p.performance ?? 0 });
    }
  };
  add(lineups.homeLineup.players, 'home');
  add(lineups.awayLineup.players, 'away');
  return out;
}
