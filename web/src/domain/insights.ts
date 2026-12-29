// Parsers for the staff-gated "insight" endpoints (teamStats, lastFive, playerForm, leagueStats, leaguePlayerStats).
// They are tolerant: unknown or missing fields give null / empty lists, never exceptions. Shapes confirmed on real
// answers (a captured sample, 2026-12-29, staff trials active).
import { outcomeFor, type Outcome } from './format';
import { parseGameReports, type GameReports } from './tacticsReport';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export interface TeamLite {
  id: number;
  name: string;
}
function teamLite(v: unknown): TeamLite | null {
  if (!isObj(v)) return null;
  const id = num(v.id);
  const name = str(v.name);
  return id !== null && name !== null ? { id, name } : null;
}

/* ------------------------------ teamStats ------------------------------ */

export interface StandingsBlock {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
  goalsDiff: number;
}
export interface FormationUse {
  id: number;
  name: string;
  count: number;
  pct: number;
}
export interface GoalKind {
  name: string;
  scored: number;
  scoredPct: number;
  conceded: number;
  concededPct: number;
}
export interface TeamStatsData {
  winPct: number;
  drawPct: number;
  lossPct: number;
  goalsPerMatch: number | null;
  goalsAgainstPerMatch: number | null;
  formations: FormationUse[];
  goals: GoalKind[];
  home: StandingsBlock | null;
  away: StandingsBlock | null;
  total: StandingsBlock | null;
  favourite: TeamLite | null;
  worst: TeamLite | null;
  averageForm: number | null;
  averageSkill: number | null;
  averageAge: number | null;
  squadValue: number | null;
}

function block(v: unknown): StandingsBlock | null {
  if (!isObj(v)) return null;
  const played = num(v.gamesPlayed);
  if (played === null) return null;
  return {
    played,
    won: num(v.gamesWon) ?? 0,
    drawn: num(v.gamesDrawn) ?? 0,
    lost: num(v.gamesLost) ?? 0,
    points: num(v.points) ?? 0,
    goalsFor: num(v.goalsFor) ?? 0,
    goalsAgainst: num(v.goalsAgainst) ?? 0,
    goalsDiff: num(v.goalsDiff) ?? (num(v.goalsFor) ?? 0) - (num(v.goalsAgainst) ?? 0),
  };
}

/** null when the answer has no usable team statistics (e.g. it is a `requiredStaff` answer or something new). */
export function parseTeamStats(raw: unknown): TeamStatsData | null {
  if (!isObj(raw)) return null;
  const win = num(raw.winProcent);
  const draw = num(raw.drawProcent);
  const loss = num(raw.lossProcent);
  if (win === null || draw === null || loss === null) return null;
  const st = isObj(raw.statsStandings) ? raw.statsStandings : {};
  return {
    winPct: win,
    drawPct: draw,
    lossPct: loss,
    goalsPerMatch: num(raw.goalsPerMatch),
    goalsAgainstPerMatch: num(raw.goalsAgainstPerMatch),
    formations: arr(raw.formations)
      .filter(isObj)
      .map((f) => ({ id: num(f.formationID) ?? 0, name: str(f.name) ?? '?', count: num(f.count) ?? 0, pct: num(f.procent) ?? 0 })),
    goals: arr(raw.goals)
      .filter(isObj)
      .map((g) => ({ name: str(g.name) ?? '?', scored: num(g.scored) ?? 0, scoredPct: num(g.scoredProcent) ?? 0, conceded: num(g.conceded) ?? 0, concededPct: num(g.concededProcent) ?? 0 })),
    home: block(st.home),
    away: block(st.away),
    total: block(st.total),
    favourite: teamLite(raw.favouriteOpponent),
    worst: teamLite(raw.worstOpponent),
    averageForm: num(raw.averageForm),
    averageSkill: num(raw.averageSkill),
    averageAge: num(raw.averageAge),
    squadValue: num(raw.squadValue),
  };
}

/* ------------------------------- lastFive ------------------------------- */

export interface LastFiveGame {
  gameId: number;
  date: string;
  formation: string | null; // "3-4-3"
  atHome: boolean;
  opponent: TeamLite | null;
  goalsFor: number | null;
  goalsAgainst: number | null;
  outcome: Outcome | null; // derived from the full-time scores, never from `result`
  /** bought tactics report of the game (both sides), null = not bought */
  reports: GameReports | null;
}
export interface LastFiveData {
  team: TeamLite | null;
  games: LastFiveGame[]; // newest first
  record: { w: number; d: number; l: number };
  goalsFor: number;
  goalsAgainst: number;
  mostUsedFormation: { formation: string; count: number } | null;
}

/**
 * 343 -> "3-4-3". The game sends the formation as a number of 3 digits (4-4-2 = 442). 0 / missing -> null.
 * (`result` of a game in lastFive: 2 = defeat and 3 = draw for the team of the list, seen in 5 real games; 1 = win is
 * presumed. We do NOT rely on it: the outcome is derived from the scores.)
 */
export function formationText(n: unknown): string | null {
  const v = num(n);
  if (v === null || v <= 0) return null;
  const s = String(Math.trunc(v));
  return s.length >= 3 ? s.split('').join('-') : null;
}

/** null when the answer is not the {team, games[]} shape. */
export function parseLastFive(raw: unknown): LastFiveData | null {
  if (!isObj(raw) || !Array.isArray(raw.games)) return null;
  const team = teamLite(raw.team);
  const games: LastFiveGame[] = [];
  for (const g of raw.games) {
    if (!isObj(g)) continue;
    const home = teamLite(g.homeTeam);
    const away = teamLite(g.awayTeam);
    const gameId = num(g.gameId);
    if (!home || !away || gameId === null) continue;
    const hs = isObj(g.homeTeamScore) ? num(g.homeTeamScore.FulltimeScore) : null;
    const aw = isObj(g.awayTeamScore) ? num(g.awayTeamScore.FulltimeScore) : null;
    const meId = team?.id ?? (g.home === true ? home.id : away.id);
    const atHome = home.id === meId;
    const scored = hs !== null && aw !== null;
    games.push({
      gameId,
      date: str(g.date) ?? '',
      formation: formationText(g.formation),
      atHome,
      opponent: atHome ? away : home,
      goalsFor: scored ? (atHome ? hs : aw) : null,
      goalsAgainst: scored ? (atHome ? aw : hs) : null,
      outcome: scored ? outcomeFor(meId, { homeTeam: { id: home.id }, homeTeamScore: { FulltimeScore: hs as number }, awayTeamScore: { FulltimeScore: aw as number } }) : null,
      reports: parseGameReports(g.tacticsReport, atHome),
    });
  }
  games.sort((a, b) => b.date.localeCompare(a.date));
  const record = { w: 0, d: 0, l: 0 };
  let gf = 0;
  let ga = 0;
  const uses = new Map<string, number>();
  for (const g of games) {
    if (g.outcome === 'W') record.w++;
    else if (g.outcome === 'D') record.d++;
    else if (g.outcome === 'L') record.l++;
    gf += g.goalsFor ?? 0;
    ga += g.goalsAgainst ?? 0;
    if (g.formation) uses.set(g.formation, (uses.get(g.formation) ?? 0) + 1);
  }
  let most: LastFiveData['mostUsedFormation'] = null;
  for (const [formation, count] of uses) if (!most || count > most.count) most = { formation, count };
  return { team, games, record, goalsFor: gf, goalsAgainst: ga, mostUsedFormation: most };
}

/* ------------------------------ playerForm ------------------------------ */

export interface PlayerFormData {
  /** OLDEST first, newest LAST (verified: the last value equals the player's current `form`). */
  values: number[];
  averageForm: number | null;
  trainingSessions: number;
}

export function parsePlayerForm(raw: unknown): PlayerFormData | null {
  if (!isObj(raw) || !Array.isArray(raw.formList)) return null;
  const values = raw.formList.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return { values, averageForm: num(raw.averageForm), trainingSessions: num(raw.trainingSessions) ?? 0 };
}

/* ------------------------------- leagueStats ------------------------------- */

export interface LeagueStatRow {
  team: TeamLite;
  manager: string | null;
  value: number;
}
export interface LeagueStatsData {
  rows: LeagueStatRow[]; // in the order the game sends them (already ranked, highest first)
  allZero: boolean;
}

export function parseLeagueStats(raw: unknown): LeagueStatsData | null {
  if (!isObj(raw) || !Array.isArray(raw.teams)) return null;
  const rows: LeagueStatRow[] = [];
  for (const r of raw.teams) {
    if (!isObj(r)) continue;
    const team = teamLite(r.team);
    const value = num(r.value);
    if (!team || value === null) continue;
    rows.push({ team, manager: str(r.managerName), value });
  }
  return { rows, allZero: rows.length > 0 && rows.every((r) => r.value === 0) };
}

/* ---------------------------- leaguePlayerStats ---------------------------- */

export interface ScorerRow {
  playerId: number | null;
  name: string;
  team: TeamLite | null;
  value: number;
  /** `rank` of the game's scoring model (1 = first) when present */
  rank: number | null;
  age: number | null;
  posId: number | null;
}
export interface ScorersData {
  rows: ScorerRow[];
}

/** {entries:[], winAmount} - entries are empty at the start of a season; the entry shape is tolerant (never seen filled). */
export function parseScorers(raw: unknown): ScorersData | null {
  if (!isObj(raw) || !Array.isArray(raw.entries)) return null;
  const rows: ScorerRow[] = [];
  for (const e of raw.entries) {
    if (!isObj(e)) continue;
    const player = isObj(e.player) ? e.player : e;
    const nm = isObj(player.name) ? str(player.name.fullName) : str(player.name);
    const name = nm ?? str(e.playerName) ?? str(e.name);
    if (!name) continue;
    rows.push({
      playerId: num(player.playerId) ?? num(e.playerId),
      name,
      team: teamLite(e.team) ?? teamLite(player.team),
      // model models/scoring/Entry: {rank, rankValue, name, playerId, age, prefPlayPosition, team}
      value: num(e.rankValue) ?? num(e.value) ?? num(e.goals) ?? num(e.amount) ?? num(e.count) ?? 0,
      rank: num(e.rank),
      age: num(player.age) ?? num(e.age),
      posId: isObj(player.prefPlayPosition) ? num(player.prefPlayPosition.id) : null,
    });
  }
  rows.sort((a, b) => b.value - a.value || (a.rank ?? 99) - (b.rank ?? 99));
  return { rows };
}
