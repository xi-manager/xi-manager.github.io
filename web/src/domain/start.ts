// "Get a team" (round 7c): pure helpers of the onboarding flow (no React, no api).
// Verified facts (docs/API_NOTES.md 2b / 2c): applyTeam {name, leagueId, leagueType: 2, password?} hands over a free AI team of a public league;
// createLeague {leagueName, name, password?} makes a PRIVATE league and the owner's team; an account holds at most 3 teams.
// The BFF refuses anything else, so the bodies below carry exactly those fields and nothing more.
import type { ApplyTeamBody, CreateLeagueBody, LeagueInfo, LeagueSearchModel, LeaguesModel, SearchLeagueBody, StatusInfo } from '../api/types';

export const MAX_TEAMS = 3;
export const NAME_MIN = 3;
export const NAME_MAX = 40;
export const PASSWORD_MAX = 40;
/** A private league cannot start its season before it has this many teams (verified). */
export const PRIVATE_LEAGUE_TEAMS = 6;
/** League type of "Play now" in listLeagues. */
export const INTERNATIONAL = 2;
/** applyTeam leagueType of a friend's league (found with searchLeague). */
export const FRIENDS = 0;
export type JoinType = typeof INTERNATIONAL | typeof FRIENDS;

export type NameIssue = 'empty' | 'short' | 'long' | 'chars';

export interface NameCheck {
  /** the text that will be sent (trimmed, inner runs of spaces collapsed) */
  value: string;
  ok: boolean;
  issue: NameIssue | null;
}

/** Team and league names: 3-40 characters after trimming, no control characters. The BFF checks the same limits (and answers 400 otherwise). */
export function checkName(raw: string): NameCheck {
  const value = raw.replace(/\s+/g, ' ').trim();
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(raw.replace(/[\t\r\n]/g, ' '))) return { value, ok: false, issue: 'chars' };
  if (value.length === 0) return { value, ok: false, issue: 'empty' };
  if (value.length < NAME_MIN) return { value, ok: false, issue: 'short' };
  if (value.length > NAME_MAX) return { value, ok: false, issue: 'long' };
  return { value, ok: true, issue: null };
}

/** An empty password means "none". Longer than 40 is refused by the BFF, so the form refuses it first. */
export function checkPassword(raw: string): { ok: boolean; value: string | undefined } {
  if (raw.length > PASSWORD_MAX) return { ok: false, value: undefined };
  return { ok: true, value: raw.length === 0 ? undefined : raw };
}

/** One public league of the "Play now" list, with the reason it cannot be chosen (when it cannot). */
export interface PlayLeague {
  id: number;
  name: string;
  total: number | null;
  active: number | null;
  ai: number | null;
  seasonStart: string | null;
  seasonEnd: string | null;
  locked: boolean;
  xcoins: number;
  /** manager who owns the league (searchLeague), when given */
  owner: string | null;
  /** null = can be chosen */
  blocked: 'xcoins' | 'full' | null;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** `needAi`: public leagues hand over a free AI team (no AI team = nothing to take). Friends' private leagues have no AI teams, so that rule does not apply to them. */
function toPlayLeague(l: LeagueInfo, needAi = true): PlayLeague | null {
  const id = num(l?.leagueId);
  if (id === null || id <= 0 || typeof l.name !== 'string' || l.name.trim() === '') return null;
  const xcoins = num(l.xcoins) ?? 0;
  const ai = num(l.aiTeams);
  return {
    id,
    name: l.name.trim(),
    total: num(l.totalNumberOfTeams),
    active: num(l.numberOfActiveTeams),
    ai,
    seasonStart: typeof l.seasonStart === 'string' ? l.seasonStart : null,
    seasonEnd: typeof l.seasonEnd === 'string' ? l.seasonEnd : null,
    locked: l.isPasswordProtected === true,
    xcoins,
    owner: typeof l.owner === 'string' && l.owner.trim() !== '' ? l.owner.trim() : null,
    // leagues that cost X-Coins are never called; a public league with no AI team has nothing to hand over (inferred: aiTeams = free teams)
    blocked: xcoins > 0 ? 'xcoins' : needAi && ai !== null && ai <= 0 ? 'full' : null,
  };
}

/**
 * Public leagues of type 2 ("international", Play now) from listLeagues. Types 1 (official) and 0 (friends) are ignored:
 * their flows are not verified. Usable leagues first (most AI teams first), blocked ones after, each group by name.
 */
export function playLeagues(model: LeaguesModel | null | undefined): PlayLeague[] {
  const groups = Array.isArray(model?.leagueGroups) ? model.leagueGroups : [];
  const group = groups.find((g) => g?.description?.type === INTERNATIONAL && g.description.available !== false);
  const out = (group?.leagues ?? []).map((l) => toPlayLeague(l)).filter((x): x is PlayLeague => x !== null);
  return out.sort((a, b) => Number(a.blocked !== null) - Number(b.blocked !== null) || (b.ai ?? 0) - (a.ai ?? 0) || a.name.localeCompare(b.name));
}

export const canChoose = (l: PlayLeague): boolean => l.blocked === null;

/** Result of searchLeague: every league found (free ones first, then the ones that cost X-Coins), in the order the game gave. */
export function friendLeagues(model: LeagueSearchModel | null | undefined): PlayLeague[] {
  const list = Array.isArray(model?.leagues) ? model.leagues : [];
  const out = list.map((l) => toPlayLeague(l, false)).filter((x): x is PlayLeague => x !== null);
  return [...out.filter((l) => l.blocked === null), ...out.filter((l) => l.blocked !== null)];
}

export type SearchIssue = 'short' | 'long' | 'chars';
export type SearchQuery = { ok: true; body: SearchLeagueBody; kind: 'id' | 'name' } | { ok: false; issue: SearchIssue };

/**
 * One search box, like the original app: only digits = the league id, anything else = a name (2-40 characters).
 * The body has exactly ONE key (the BFF refuses anything else).
 */
export function searchQuery(raw: string): SearchQuery {
  const value = raw.replace(/\s+/g, ' ').trim();
  if (/^\d+$/.test(value)) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 && value.length <= 10 ? { ok: true, kind: 'id', body: { id } } : { ok: false, issue: 'chars' };
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return { ok: false, issue: 'chars' };
  if (value.length < 2) return { ok: false, issue: 'short' };
  if (value.length > NAME_MAX) return { ok: false, issue: 'long' };
  return { ok: true, kind: 'name', body: { name: value } };
}

/** How many more teams the account may hold. */
export const teamsLeft = (count: number): number => Math.max(0, MAX_TEAMS - count);
export const canAddTeam = (count: number): boolean => count < MAX_TEAMS;

export function applyBody(name: string, leagueId: number, password?: string, leagueType: JoinType = INTERNATIONAL): ApplyTeamBody {
  return { name, leagueId, leagueType, ...(password ? { password } : {}) };
}
/** Official league (verified live 2026-12-29): only the team name and leagueType 1; the game chooses the league and hands over a real team at once. */
export function officialBody(name: string): ApplyTeamBody {
  return { name, leagueType: 1 };
}
export function createBody(leagueName: string, name: string, password?: string): CreateLeagueBody {
  return { leagueName, name, ...(password ? { password } : {}) };
}

/** The game answers ids as strings ("1000001"); both forms are read. null when missing or not a positive integer. */
export function readId(v: unknown): number | null {
  const n = typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : typeof v === 'number' ? v : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

export interface Created {
  teamId: number;
  leagueId: number | null;
}
export type CreateOutcome = { kind: 'ok'; created: Created } | { kind: 'fail'; message: string };

/** Reads the answer of applyTeam / createLeague. A "success" without a team id is treated as a failure (nothing to switch to). */
export function readCreated(res: StatusInfo | null | undefined): CreateOutcome {
  if (!res || res.success !== true) return { kind: 'fail', message: res?.errorMessage || res?.infoMessage || '' };
  const ro = (res.resultObjects ?? {}) as { teamId?: unknown; leagueId?: unknown };
  const teamId = readId(ro.teamId);
  if (teamId === null) return { kind: 'fail', message: res.infoMessage || '' };
  return { kind: 'ok', created: { teamId, leagueId: readId(ro.leagueId) } };
}

/** The game's answer to checkLeagueName: ok, or its own text. */
export function readNameCheck(res: StatusInfo | null | undefined): { ok: boolean; message: string } {
  if (res?.success === true) return { ok: true, message: '' };
  return { ok: false, message: res?.errorMessage || res?.infoMessage || '' };
}

/** Screens that work for an account WITHOUT a team (everything else reads team data, which the game answers with 401 for such an account). */
export const TEAMLESS_PATHS: readonly string[] = ['/', '/start', '/more', '/more/todo', '/settings', '/account'];

/** True when the screen at `pathname` must be replaced by "you need a team first" (no team, and the empty list is not just a game error). */
export function needsTeam(pathname: string, teamCount: number, upstreamError?: string): boolean {
  if (teamCount > 0 || upstreamError) return false;
  const clean = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  return !TEAMLESS_PATHS.includes(clean);
}

/** Text to hand to friends of a private league. */
export const shareText = (leagueName: string, leagueId: number | null): string => (leagueId ? `${leagueName} (ID ${leagueId})` : leagueName);
