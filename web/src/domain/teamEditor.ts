// Team editor (round 6d, VERIFIED on the real game 2026-12-29, docs/API_NOTES.md 2i):
//   GET editTeam -> {name, arena, fanclub, nameChangeAllowed, nameChangeReason, ...}
//   POST updateTeam {name, arena, fanclub} (all three, always). Arena and fanclub apply at once (free).
//   A NEW name becomes an application: "The request is now sent to the league admin for approval." and nameChangeAllowed turns false
//   until the admin answers. In a public league the admin is somebody else.
//   Admin inbox: GET leagueAdmin?page_index=0 -> teamNameApplications[{newTeamName, accepted, id, ...}] (only when I am the admin);
//   POST answerTeamNameChange with that object and accepted true | false.
// Shield / kit editing is NOT here (it may cost X-Coins).
import type { StatusInfo, UpdateTeamBody } from '../api/types';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export interface TeamInfo {
  name: string;
  arena: string;
  fanclub: string;
  nameChangeAllowed: boolean;
  nameChangeReason: string;
}

/** null when the answer has no team name. */
export function parseTeamInfo(raw: unknown): TeamInfo | null {
  if (!isObj(raw) || typeof raw.name !== 'string') return null;
  return { name: raw.name, arena: str(raw.arena), fanclub: str(raw.fanclub), nameChangeAllowed: raw.nameChangeAllowed === true, nameChangeReason: str(raw.nameChangeReason) };
}

export type TeamForm = Pick<TeamInfo, 'name' | 'arena' | 'fanclub'>;

export const formOf = (i: TeamInfo): TeamForm => ({ name: i.name, arena: i.arena, fanclub: i.fanclub });

export interface TeamChanges {
  name: boolean;
  arena: boolean;
  fanclub: boolean;
}

export function changesOf(info: TeamInfo, form: TeamForm): TeamChanges {
  return { name: form.name.trim() !== info.name, arena: form.arena.trim() !== info.arena, fanclub: form.fanclub.trim() !== info.fanclub };
}
export const anyChange = (c: TeamChanges): boolean => c.name || c.arena || c.fanclub;

export type TeamIssue = 'name' | 'arena' | 'fanclub' | 'nameLocked';

/** Empty fields are refused here; a name change is refused while the game says it is not allowed. */
export function teamIssues(info: TeamInfo, form: TeamForm): TeamIssue[] {
  const out: TeamIssue[] = [];
  if (!form.name.trim()) out.push('name');
  if (!form.arena.trim()) out.push('arena');
  if (!form.fanclub.trim()) out.push('fanclub');
  if (form.name.trim() !== info.name && !info.nameChangeAllowed) out.push('nameLocked');
  return out;
}

/** Body of POST updateTeam: ALL THREE fields, always (the unchanged name travels as it is). */
export function updateBody(form: TeamForm): UpdateTeamBody {
  return { name: form.name.trim(), arena: form.arena.trim(), fanclub: form.fanclub.trim() };
}

export type UpdateResult = { kind: 'ok' } | { kind: 'requested'; message: string } | { kind: 'error'; message: string };

/** What the game answered: saved, "request sent to the league admin" (a new name), or its error text verbatim. */
export function readUpdate(res: StatusInfo, nameChanged: boolean): UpdateResult {
  const text = res.errorMessage || res.infoMessage || '';
  const sent = /request is now sent to the league admin/i.test(text);
  if (res.success) return nameChanged ? { kind: 'requested', message: res.infoMessage || '' } : { kind: 'ok' };
  if (sent) return { kind: 'requested', message: text };
  return { kind: 'error', message: text };
}

/* ------------------------------------- admin inbox ------------------------------------- */

export interface NameApplication {
  id: number;
  /** the name asked for */
  newName: string;
  /** the team's current name, when the game gives it */
  currentName: string;
  /** the team concerned, when the game gives it */
  team: string;
  accepted: boolean;
  /** the object exactly as received: it travels back with `accepted` set */
  raw: Record<string, unknown>;
}

/**
 * `teamNameApplications` of GET leagueAdmin. null = the answer has no such list (I am not an admin there): the inbox is hidden.
 * Field names beyond newTeamName / accepted / id were not captured: the current name and the team are looked up tolerantly.
 */
export function parseApplications(raw: unknown): NameApplication[] | null {
  if (!isObj(raw) || !Array.isArray(raw.teamNameApplications)) return null;
  const out: NameApplication[] = [];
  for (const a of raw.teamNameApplications) {
    if (!isObj(a) || typeof a.newTeamName !== 'string') continue;
    const team = isObj(a.team) ? str(a.team.name) : str(a.teamName);
    const current = str(a.oldTeamName) || str(a.currentTeamName) || str(a.currentName) || str(a.oldName) || (isObj(a.team) ? str(a.team.name) : '');
    out.push({ id: typeof a.id === 'number' ? a.id : 0, newName: a.newTeamName, currentName: current, team, accepted: a.accepted === true, raw: structuredClone(a) });
  }
  return out;
}

/** Body of POST answerTeamNameChange: the application object EXACTLY as received, only `accepted` set. */
export function answerBody(app: NameApplication, accepted: boolean): Record<string, unknown> {
  return { ...structuredClone(app.raw), accepted };
}
