// Match report panels "Equipas" and "Estatísticas": derived ONLY from fields the API sends
// (gameLineups, gameFull.game.referee / homeTactics / awayTactics / *Ranks, minutes[].events, minutes[].homeTeamPossession).
import type { GameFull, GameLineups, LineupPlayer, MatchEvent } from '../api/types';
import { formationText } from './insights';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export type Side = 'home' | 'away';

/* ------------------------------ lineups ------------------------------ */

export interface LineupRow {
  player: LineupPlayer;
  /** 1 GK, 2 D, 3 MF, 4 F for the starting XI; 5 = bench */
  pos: number;
  started: boolean;
  /** came on from the bench (minute) */
  cameOn: number | null;
  /** was replaced (minute) */
  wentOff: number | null;
  goals: number[];
  assists: number[];
  yellow: number | null;
  red: number | null;
  injury: number | null;
  rating: number | null;
}
export interface TeamLineup {
  side: Side;
  /** starting XI plus the bench players that played, in pitch order */
  used: LineupRow[];
  /** bench players that never played */
  unused: LineupRow[];
}

const pos0 = (n: number | undefined): number | null => (typeof n === 'number' && n > 0 ? n : null);

function row(p: LineupPlayer): LineupRow {
  const pos = p.lineupPosition?.id ?? 0;
  const started = pos >= 1 && pos <= 4;
  const cameOn = pos0(p.playerInMinute);
  return {
    player: p,
    pos,
    started,
    cameOn,
    wentOff: pos0(p.playerOutMinute),
    goals: (p.goalMinutes ?? []).filter((m) => m > 0),
    assists: (p.assistMinutes ?? []).filter((m) => m > 0),
    yellow: pos0(p.yellowCardMinute),
    red: pos0(p.redCardMinute),
    injury: pos0(p.injuryMinute) ?? pos0(p.injurySevereMinute),
    rating: typeof p.performance === 'number' && p.performance > 0 ? p.performance : null,
  };
}

/** One team's lineup: the XI by line (GK, D, MF, F), then the substitutes that came on; unused bench apart. */
export function teamLineup(players: LineupPlayer[], side: Side): TeamLineup {
  const rows = players.filter((p) => p.playerId > 0).map(row);
  const xi = rows.filter((r) => r.started).sort((a, b) => a.pos - b.pos);
  const subsOn = rows.filter((r) => !r.started && r.cameOn !== null).sort((a, b) => (a.cameOn ?? 0) - (b.cameOn ?? 0));
  const unused = rows.filter((r) => !r.started && r.cameOn === null);
  return { side, used: [...xi, ...subsOn], unused };
}

export function lineupsOf(l: GameLineups | null, report: GameFull): { home: TeamLineup; away: TeamLineup } {
  const home = l?.homeLineup?.players ?? report.homeTeam.players ?? [];
  const away = l?.awayLineup?.players ?? report.awayTeam.players ?? [];
  return { home: teamLineup(home, 'home'), away: teamLineup(away, 'away') };
}

/* ------------------------------ man of the match ------------------------------ */

export interface Motm {
  playerId: number | null;
  name: string;
  side: Side | null;
  /** true when the API sent no man of the match and this is simply the best rating of the lineups */
  derived: boolean;
  rating: number | null;
}

function fromRanks(ranks: unknown): { id: number | null; name: string } | null {
  if (!isObj(ranks)) return null;
  const m = ranks.manOfTheMatch;
  if (!isObj(m)) return null;
  const name = typeof m.name === 'string' ? m.name : isObj(m.name) && typeof m.name.fullName === 'string' ? m.name.fullName : '';
  const id = num(m.playerId);
  return name || id ? { id, name } : null;
}

/**
 * The game's own man of the match: `game.homeTeamRanks.manOfTheMatch` / `awayTeamRanks.manOfTheMatch` (model: {name, playerId, positionId}),
 * or a top-level `manOfTheMatch`. When the API sends none, the best rating of the lineups is offered as "best rating" (derived = true).
 */
export function manOfTheMatch(report: GameFull, lineups: { home: TeamLineup; away: TeamLineup }): Motm | null {
  const g = report.game as unknown as Record<string, unknown>;
  const top = (report as unknown as Record<string, unknown>).manOfTheMatch;
  const cands: { r: { id: number | null; name: string } | null; side: Side | null }[] = [
    { r: fromRanks({ manOfTheMatch: top }), side: null },
    { r: fromRanks(g.homeTeamRanks), side: 'home' },
    { r: fromRanks(g.awayTeamRanks), side: 'away' },
  ];
  const found = cands.filter((c) => c.r !== null);
  if (found.length > 0) {
    const all = [...lineups.home.used, ...lineups.away.used];
    // when both ranks carry one, keep the better rated
    const scored = found.map((c) => {
      const r = c.r as { id: number | null; name: string };
      const hit = all.find((x) => x.player.playerId === r.id);
      return { c, rating: hit?.rating ?? null, side: c.side ?? (hit ? (lineups.home.used.includes(hit) ? 'home' : 'away') : null) };
    });
    scored.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    const best = scored[0];
    const r = best.c.r as { id: number | null; name: string };
    const hit = all.find((x) => x.player.playerId === r.id);
    return { playerId: r.id, name: r.name || hit?.player.name.fullName || '', side: best.side, derived: false, rating: best.rating };
  }
  let best: { r: LineupRow; side: Side } | null = null;
  for (const [side, tl] of [['home', lineups.home], ['away', lineups.away]] as const) {
    for (const r of tl.used) if (r.rating !== null && (!best || r.rating > (best.r.rating ?? 0))) best = { r, side };
  }
  return best ? { playerId: best.r.player.playerId, name: best.r.player.name.fullName, side: best.side, derived: true, rating: best.r.rating } : null;
}

/* ------------------------------ referee and tactics ------------------------------ */

export interface Referee {
  name: string;
  skill: number | null;
  hardness: number | null;
}

export function refereeOf(report: GameFull): Referee | null {
  const r = (report.game as unknown as Record<string, unknown>).referee;
  if (!isObj(r)) return null;
  const name = typeof r.name === 'string' ? r.name : '';
  const skill = num(r.skill);
  const hardness = num(r.hardness);
  return name || skill !== null || hardness !== null ? { name, skill, hardness } : null;
}

export interface TacticsReport {
  /** "4-4-2" or null */
  formation: string | null;
  playStyle: number | null;
  aggression: number | null;
  offence: number | null;
  defence: number | null;
  pressure: boolean | null;
  longball: boolean | null;
  offsideTrap: boolean | null;
  cheat: boolean | null;
  injurySubs: boolean | null;
  assistantSubs: boolean | null;
  winMoney: number | null;
  captain: string | null;
  playMaker: string | null;
}

const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);
function personName(v: unknown): string | null {
  if (!isObj(v)) return null;
  if (isObj(v.name) && typeof v.name.fullName === 'string') return v.name.fullName;
  return typeof v.name === 'string' ? v.name : null;
}

/** `homeTactics` / `awayTactics` of gameFull (model HomeTactics: formation, playStyle, aggression, offence, defence, cheat, captain, playMaker...). null when absent. */
export function tacticsOf(report: GameFull, side: Side): TacticsReport | null {
  const t = (report as unknown as Record<string, unknown>)[side === 'home' ? 'homeTactics' : 'awayTactics'];
  if (!isObj(t)) return null;
  return {
    formation: formationText(t.formation),
    playStyle: num(t.playStyle),
    aggression: num(t.aggression),
    offence: num(t.offence),
    defence: num(t.defence),
    pressure: bool(t.pressure),
    longball: bool(t.longball),
    offsideTrap: bool(t.offsideTrap),
    cheat: bool(t.cheat),
    injurySubs: bool(t.injurySubs),
    assistantSubs: bool(t.assistantSubs),
    winMoney: num(t.winMoney),
    captain: personName(t.captain),
    playMaker: personName(t.playMaker),
  };
}

/** Formation counted from the starting XI when `homeTactics.formation` is missing: "4-4-2". */
export function formationFromLineup(tl: TeamLineup): string | null {
  const c = [0, 0, 0, 0, 0];
  for (const r of tl.used) if (r.started) c[r.pos]++;
  if (c[1] + c[2] + c[3] + c[4] !== 11 || c[1] !== 1) return null;
  return `${c[2]}-${c[3]}-${c[4]}`;
}

/* ------------------------------ statistics ------------------------------ */

export interface ShotCounts {
  /** chance events (type 50) */
  chances: number;
  /** result type 1: saved / ball to the goalkeeper */
  defended: number;
  /** result type 2: off target */
  offTarget: number;
  goals: number;
  yellow: number;
  red: number;
}

const evSide = (report: GameFull, e: MatchEvent): Side | null => (e.teamId === report.homeTeam.id ? 'home' : e.teamId === report.awayTeam.id ? 'away' : null);

export function shotCounts(report: GameFull): Record<Side, ShotCounts> {
  const z = (): ShotCounts => ({ chances: 0, defended: 0, offTarget: 0, goals: 0, yellow: 0, red: 0 });
  const out: Record<Side, ShotCounts> = { home: z(), away: z() };
  for (const m of report.minutes) {
    for (const e of m.events) {
      const s = evSide(report, e);
      if (!s) continue;
      if (e.type === 50) out[s].chances++;
      else if (e.type === 70) {
        if (e.resultType === 1) out[s].defended++;
        else if (e.resultType === 2) out[s].offTarget++;
      } else if (e.type === 60) out[s].goals++;
      else if (e.type === 10) {
        if (e.red) out[s].red++;
        else out[s].yellow++;
      }
    }
  }
  return out;
}

/** "Goal: Header after a corner by [PLAYER]([ASSIST]), [TEAM]" -> "Header after a corner" (the game's own wording). */
export function goalKind(text: string | undefined): string {
  if (!text) return '';
  return text
    .replace(/^Goal:\s*/i, '')
    .split(/\s+by\s+\[/i)[0]
    .trim();
}

export interface GoalKindRow {
  kind: string;
  home: number;
  away: number;
}

/** Goals by kind (from the goal texts), biggest first. */
export function goalKinds(report: GameFull): GoalKindRow[] {
  const map = new Map<string, GoalKindRow>();
  for (const m of report.minutes) {
    for (const e of m.events) {
      if (e.type !== 60) continue;
      const s = evSide(report, e);
      if (!s) continue;
      const kind = goalKind(e.goalText) || '?';
      let r = map.get(kind);
      if (!r) {
        r = { kind, home: 0, away: 0 };
        map.set(kind, r);
      }
      r[s]++;
    }
  }
  return [...map.values()].sort((a, b) => b.home + b.away - (a.home + a.away) || a.kind.localeCompare(b.kind));
}

export interface PossessionPoint {
  minute: number;
  /** running share of the listed minutes in which the HOME team had the ball (%) */
  home: number;
  away: number;
}

/**
 * Possession over the match. The API lists `homeTeamPossession` (a boolean) for the minutes it reports: the line is the running
 * share of those minutes with the home team on the ball (the away line is the complement), so it ends close to the final possession.
 */
export function possessionSeries(report: GameFull): PossessionPoint[] {
  const out: PossessionPoint[] = [];
  let listed = 0;
  let home = 0;
  for (const m of [...report.minutes].sort((a, b) => a.minute - b.minute)) {
    if (typeof m.homeTeamPossession !== 'boolean') continue;
    listed++;
    if (m.homeTeamPossession) home++;
    const h = Math.round((home / listed) * 100);
    out.push({ minute: m.minute, home: h, away: 100 - h });
  }
  return out;
}
