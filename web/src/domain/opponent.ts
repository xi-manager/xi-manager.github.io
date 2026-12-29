import type { CompareTeamsModel, Game, RosterPlayer, TacticsModel } from '../api/types';
import { outcomeFor, type Outcome } from './format';

/** Lines of the team: 1 GK, 2 D, 3 MF, 4 F (same ids as lineupPosition / prefPlayPosition). */
export type Line = 1 | 2 | 3 | 4;
export const LINES: Line[] = [1, 2, 3, 4];
/** A 4-4-2 reference: how many of the best players of a line are averaged. Plain arithmetic, no tactical judgement. */
export const LINE_TOP_N: Record<Line, number> = { 1: 1, 2: 4, 3: 4, 4: 2 };

type Skilled = { skill?: number; prefPlayPosition: { id: number } };

export const skillOf = (p: { skill?: number }): number | null => (typeof p.skill === 'number' && Number.isFinite(p.skill) ? p.skill : null);

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Average skill of the top `n` players whose preferred position is `line`. Players without a visible skill are ignored. */
export function lineAverage(players: Skilled[], line: Line, n: number = LINE_TOP_N[line]): { avg: number | null; n: number } {
  const skills = players
    .filter((p) => p.prefPlayPosition.id === line)
    .map((p) => skillOf(p))
    .filter((s): s is number => s !== null)
    .sort((a, b) => b - a)
    .slice(0, n);
  if (skills.length === 0) return { avg: null, n: 0 };
  return { avg: round1(skills.reduce((a, b) => a + b, 0) / skills.length), n: skills.length };
}

export interface LineCompare {
  line: Line;
  mine: number | null;
  theirs: number | null;
  diff: number | null; // mine - theirs
  nMine: number;
  nTheirs: number;
}

export function compareLines(mine: Skilled[], theirs: Skilled[]): LineCompare[] {
  return LINES.map((line) => {
    const a = lineAverage(mine, line);
    const b = lineAverage(theirs, line);
    return { line, mine: a.avg, theirs: b.avg, diff: a.avg !== null && b.avg !== null ? round1(a.avg - b.avg) : null, nMine: a.n, nTheirs: b.n };
  });
}

/** My weakest line = the most negative difference (ties: GK, D, MF, F order); null when no line is below theirs. */
export function weakestLine(rows: LineCompare[]): LineCompare | null {
  let worst: LineCompare | null = null;
  for (const r of rows) if (r.diff !== null && r.diff < 0 && (!worst || r.diff < (worst.diff as number))) worst = r;
  return worst;
}

/** Top `n` opponents by skill (unknown skill last), ties by name: "players to watch". */
export function playersToWatch(players: RosterPlayer[], n = 3): RosterPlayer[] {
  return [...players].sort((a, b) => (skillOf(b) ?? -1) - (skillOf(a) ?? -1) || a.name.fullName.localeCompare(b.name.fullName)).slice(0, n);
}

/* --------------------------- head to head --------------------------- */

export interface Meeting {
  gameId: number;
  date: string;
  homeName: string;
  awayName: string;
  homeGoals: number;
  awayGoals: number;
  outcome: Outcome | null; // from MY point of view
}

export interface HeadToHead {
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number | null;
  goalsAgainst: number | null;
  last5: Outcome[];
  meetings: Meeting[];
  mineIs: 'team1' | 'team2';
}

const finalScore = (g: Game, side: 'home' | 'away'): number => (side === 'home' ? g.homeTeamScore?.FulltimeScore : g.awayTeamScore?.FulltimeScore) ?? 0;

/**
 * Re-maps compareTeams to MY point of view. The API calls the first team "team1"; when my team is team2 the
 * wins/losses and the aggregate goals swap. If my id is neither, team1 is treated as mine.
 */
export function headToHead(cmp: CompareTeamsModel, myTeamId: number, limit = 12): HeadToHead {
  const mineIs: 'team1' | 'team2' = cmp.team2?.id === myTeamId && cmp.team1?.id !== myTeamId ? 'team2' : 'team1';
  const mineScore = mineIs === 'team1' ? cmp.team1Score : cmp.team2Score;
  const theirScore = mineIs === 'team1' ? cmp.team2Score : cmp.team1Score;
  const myId = mineIs === 'team1' ? cmp.team1?.id : cmp.team2?.id;
  const played = (cmp.pastMeetings ?? []).filter((g) => g.played !== false).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const meetings: Meeting[] = played.slice(0, limit).map((g) => ({
    gameId: g.gameId,
    date: g.date,
    homeName: g.homeTeam.name,
    awayName: g.awayTeam.name,
    homeGoals: finalScore(g, 'home'),
    awayGoals: finalScore(g, 'away'),
    outcome: outcomeFor(myId ?? myTeamId, g),
  }));
  return {
    wins: mineIs === 'team1' ? cmp.team1Wins : cmp.team2Wins,
    draws: cmp.draws,
    losses: mineIs === 'team1' ? cmp.team2Wins : cmp.team1Wins,
    goalsFor: mineScore ? mineScore.FulltimeScore : null,
    goalsAgainst: theirScore ? theirScore.FulltimeScore : null,
    last5: meetings.slice(0, 5).flatMap((m) => (m.outcome ? [m.outcome] : [])),
    meetings,
    mineIs,
  };
}

export type CompareKey = 'averageSkill' | 'averageForm' | 'squadValue' | 'averageAge' | 'econ' | 'managerRating';
export interface CompareRow {
  key: CompareKey;
  mine: number | null;
  theirs: number | null;
  higherIsBetter: boolean; // false = shown neutrally (no "better" mark)
}

const BETTER: Record<CompareKey, boolean> = { averageSkill: true, averageForm: true, squadValue: true, averageAge: false, econ: false, managerRating: false };
const ORDER: CompareKey[] = ['averageSkill', 'averageForm', 'squadValue', 'averageAge', 'econ', 'managerRating'];

const nOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** The comparison table rows, mine vs theirs (team1/team2 mapped to my side). */
export function compareRows(cmp: CompareTeamsModel, myTeamId: number): CompareRow[] {
  const h = headToHead(cmp, myTeamId, 0);
  const me = h.mineIs === 'team1' ? cmp.team1 : cmp.team2;
  const them = h.mineIs === 'team1' ? cmp.team2 : cmp.team1;
  return ORDER.map((key) => ({ key, mine: nOrNull(me?.[key]), theirs: nOrNull(them?.[key]), higherIsBetter: BETTER[key] }));
}

/** Bar widths (0-100) relative to the larger absolute value of the pair. */
export function barWidths(mine: number | null, theirs: number | null): { mine: number; theirs: number } {
  const a = Math.abs(mine ?? 0);
  const b = Math.abs(theirs ?? 0);
  const top = Math.max(a, b);
  if (top === 0) return { mine: 0, theirs: 0 };
  return { mine: Math.round((a / top) * 100), theirs: Math.round((b / top) * 100) };
}

/** The opponent of the next game: the team of tactics.game that is not mine (`teamId`). */
export function opponentOfNext(tactics: Pick<TacticsModel, 'teamId' | 'game'> | undefined | null): { id: number; name: string; date?: string } | null {
  const g = tactics?.game;
  if (!g) return null;
  const other = g.homeTeam.id === tactics?.teamId ? g.awayTeam : g.homeTeam;
  return { id: other.id, name: other.name, date: g.date };
}

/** Expected XI of the opponent: players the game places in lineup slots 1-4. */
export function expectedXI(players: RosterPlayer[] | undefined): RosterPlayer[] {
  return (players ?? []).filter((p) => p.lineupPosition && p.lineupPosition.id >= 1 && p.lineupPosition.id <= 4);
}
