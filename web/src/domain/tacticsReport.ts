// Tactics reports of the opponent's played games (POST buyTacticsReport, 35 000 game money, verified 2026-12-29).
// The answer is {homeTacticsReport, awayTacticsReport}; afterwards the same data sits in lastFive.games[].tacticsReport and in
// gameFull.homeTactics / awayTactics. Parsing is tolerant: unknown or missing fields give null, never an exception.
// Facts only: this file counts and names what the game reports. It never says what wins.

export const TACTICS_REPORT_PRICE = 35_000;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** 343 -> "3-4-3", "442" -> "4-4-2", "4-2-3-1" stays, {name:"4-4-2"} -> "4-4-2"; 0 / unknown -> null. */
export function reportFormation(v: unknown): string | null {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
    const s = String(Math.trunc(v));
    return s.length >= 3 ? s.split('').join('-') : null;
  }
  if (typeof v === 'string') {
    const s = v.trim();
    if (/^\d{3,4}$/.test(s)) return s.split('').join('-');
    if (/^\d(-\d){2,3}$/.test(s)) return s;
    return null;
  }
  if (isObj(v)) return reportFormation(v.name) ?? reportFormation(v.formation) ?? reportFormation(v.id);
  return null;
}

function flag(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  if (v === 0 || v === 1) return v === 1;
  return null;
}

export interface TacticsReport {
  formation: string | null;
  playStyle: number | null;
  aggression: number | null;
  offence: number | null;
  defence: number | null;
  pressure: boolean | null;
  longball: boolean | null;
  offsideTrap: boolean | null;
  cheat: boolean | null;
}

/** null when nothing recognisable is inside. */
export function parseReport(raw: unknown): TacticsReport | null {
  if (!isObj(raw)) return null;
  const r: TacticsReport = {
    formation: reportFormation(raw.formation ?? raw.formationId ?? raw.formationID),
    playStyle: num(raw.playStyle ?? raw.playstyle),
    aggression: num(raw.aggression),
    offence: num(raw.offence ?? raw.offense),
    defence: num(raw.defence ?? raw.defense),
    pressure: flag(raw.pressure),
    longball: flag(raw.longball ?? raw.longBall),
    offsideTrap: flag(raw.offsideTrap ?? raw.offside),
    cheat: flag(raw.cheat),
  };
  return Object.values(r).some((v) => v !== null) ? r : null;
}

export interface GameReports {
  home: TacticsReport | null;
  away: TacticsReport | null;
}

/**
 * The reports of one game from any of the shapes the game uses: {homeTacticsReport, awayTacticsReport} (the purchase answer),
 * {homeTactics, awayTactics} (gameFull) or {home, away}. A single bare report (no side given) is taken as the report of the
 * team the list is about (`listedAtHome`). null when the game has no report (not bought).
 */
export function parseGameReports(raw: unknown, listedAtHome = true): GameReports | null {
  if (!isObj(raw)) return null;
  const home = parseReport(raw.homeTacticsReport ?? raw.homeTactics ?? raw.home);
  const away = parseReport(raw.awayTacticsReport ?? raw.awayTactics ?? raw.away);
  if (home || away) return { home, away };
  const single = parseReport(raw);
  if (single) return listedAtHome ? { home: single, away: null } : { home: null, away: single };
  return null;
}

/* ------------------------------ plain language ------------------------------ */

export interface ReportLine {
  key: 'formation' | 'playStyle' | 'aggression' | 'offence' | 'defence' | 'pressure' | 'longball' | 'offsideTrap' | 'cheat';
  /** text value, or a boolean for the switches */
  text: string | null;
  on: boolean | null;
}

/** Rows to draw for one side, in a fixed order; values the game did not send are `null` ("sem dados"). */
export function reportLines(r: TacticsReport | null): ReportLine[] {
  const n = (v: number | null): string | null => (v === null ? null : String(v));
  return [
    { key: 'formation', text: r?.formation ?? null, on: null },
    { key: 'playStyle', text: n(r?.playStyle ?? null), on: null },
    { key: 'aggression', text: n(r?.aggression ?? null), on: null },
    { key: 'offence', text: n(r?.offence ?? null), on: null },
    { key: 'defence', text: n(r?.defence ?? null), on: null },
    { key: 'pressure', text: null, on: r?.pressure ?? null },
    { key: 'longball', text: null, on: r?.longball ?? null },
    { key: 'offsideTrap', text: null, on: r?.offsideTrap ?? null },
    { key: 'cheat', text: null, on: r?.cheat ?? null },
  ];
}

/* ------------------------------ aggregation ------------------------------ */

export interface ModeCount<T> {
  value: T;
  count: number;
}
export interface ReportSummary {
  /** games with a bought report out of the games listed */
  bought: number;
  total: number;
  /** the listed team's own side of each bought report */
  formation: ModeCount<string> | null;
  playStyle: ModeCount<number> | null;
  aggression: ModeCount<number> | null;
  pressure: number;
  longball: number;
  offsideTrap: number;
  cheat: number;
  /** how many bought games said anything about each switch (the denominator of "N de M") */
  known: { pressure: number; longball: number; offsideTrap: number; cheat: number };
}

function mode<T>(values: T[]): ModeCount<T> | null {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: ModeCount<T> | null = null;
  for (const [value, count] of counts) if (!best || count > best.count) best = { value, count };
  return best;
}

/** Summary over the bought games, from the point of view of the team the list is about (not the other team of each game). */
export function summarizeReports(games: { atHome: boolean; reports: GameReports | null }[]): ReportSummary {
  const sides: TacticsReport[] = [];
  for (const g of games) {
    const side = g.reports ? (g.atHome ? g.reports.home : g.reports.away) : null;
    if (side) sides.push(side);
  }
  const count = (pick: (r: TacticsReport) => boolean | null) => sides.filter((r) => pick(r) === true).length;
  const known = (pick: (r: TacticsReport) => boolean | null) => sides.filter((r) => pick(r) !== null).length;
  return {
    bought: games.filter((g) => g.reports !== null).length,
    total: games.length,
    formation: mode(sides.map((r) => r.formation).filter((v): v is string => v !== null)),
    playStyle: mode(sides.map((r) => r.playStyle).filter((v): v is number => v !== null)),
    aggression: mode(sides.map((r) => r.aggression).filter((v): v is number => v !== null)),
    pressure: count((r) => r.pressure),
    longball: count((r) => r.longball),
    offsideTrap: count((r) => r.offsideTrap),
    cheat: count((r) => r.cheat),
    known: { pressure: known((r) => r.pressure), longball: known((r) => r.longball), offsideTrap: known((r) => r.offsideTrap), cheat: known((r) => r.cheat) },
  };
}

/** Can the owner buy this report? Needs the price in funds; the BFF/game decide the rest. */
export function canBuyReport(funds: number | null, price = TACTICS_REPORT_PRICE): boolean {
  return funds !== null && funds >= price;
}
