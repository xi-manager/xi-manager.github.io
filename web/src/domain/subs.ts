// Planned substitutions (GET substitutions?game_id=, POST updateSubstitutions with the WHOLE model).
// Shape (real, a captured sample): {gameId, squad{playerList[], team, game, ...}, automaticSubs, subSlighltyInjured [sic], subs:[{minute, playerInId, playerOutId, type}]}.
// The model is cloned and only `subs`, `automaticSubs` and `subSlighltyInjured` change; everything else travels back untouched.
import type { Player } from '../api/types';

export interface PlannedSub {
  minute: number;
  playerInId: number;
  playerOutId: number;
  /** Condition: 0 = always (VERIFIED). 1 and 2 are the original app's "losing" / "losing by more than 1 goal" (NOT verified). */
  type: number;
}

export interface SubsModel {
  gameId: number;
  squad: { playerList: Player[]; [k: string]: unknown };
  automaticSubs: boolean;
  /** upstream spelling kept: `subSlighltyInjured` */
  subSlighltyInjured: boolean;
  subs: PlannedSub[];
  [k: string]: unknown;
}

/**
 * Condition types = the index of the original app's selector (read from its code, 2026-12-29):
 * 0 Always, 1 In lead by more than 1 goal, 2 In lead, 3 Draw or better, 4 Draw, 5 Draw or worse, 6 Losing, 7 Losing by more than 1 goal.
 * The server stores any number (tested 0..9, no validation); that these indexes are the meaning is taken from the original app.
 * Whether a substitution fires is decided by the game at match time (not testable before a match).
 */
export const COND_TYPES = [0, 1, 2, 3, 4, 5, 6, 7] as const;
export const COND_VERIFIED: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7];
export const isVerifiedCond = (type: number): boolean => COND_VERIFIED.includes(type);

/** The original app only offers 45, 50, ... 90 (second half). The server accepts any number, but only this range is known to work. */
export const SUB_MINUTES: number[] = Array.from({ length: 10 }, (_, i) => 45 + i * 5);

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** null when the answer is not a substitutions model. Missing optional flags default to false. */
export function parseSubs(raw: unknown): SubsModel | null {
  if (!isObj(raw)) return null;
  const gameId = num(raw.gameId);
  const squad = raw.squad;
  if (gameId === null || !isObj(squad) || !Array.isArray(squad.playerList) || !Array.isArray(raw.subs)) return null;
  const subs: PlannedSub[] = [];
  for (const s of raw.subs) {
    if (!isObj(s)) continue;
    const minute = num(s.minute);
    const playerInId = num(s.playerInId);
    const playerOutId = num(s.playerOutId);
    if (minute === null || playerInId === null || playerOutId === null) continue;
    subs.push({ minute, playerInId, playerOutId, type: num(s.type) ?? 0 });
  }
  const model = structuredClone(raw) as SubsModel;
  model.subs = subs;
  model.automaticSubs = raw.automaticSubs === true;
  model.subSlighltyInjured = raw.subSlighltyInjured === true;
  return model;
}

/** Real players only: the game appends placeholder entries ("Worst performing defender", id < 0). */
export const realPlayers = (m: SubsModel): Player[] => m.squad.playerList.filter((p) => p.playerId > 0);
/** Starting XI = lineup positions 1-4 (GK, D, MF, F). */
export const xiPlayers = (m: SubsModel): Player[] => realPlayers(m).filter((p) => p.lineupPosition.id >= 1 && p.lineupPosition.id <= 4);
/** Bench = lineup position 5 (Reserve). */
export const benchPlayers = (m: SubsModel): Player[] => realPlayers(m).filter((p) => p.lineupPosition.id === 5);

export type SubIssue = 'outNotInXI' | 'inNotOnBench' | 'samePlayer' | 'usedTwice' | 'minute' | 'condition' | 'missing';

/** Issues of one planned sub against the squad and the OTHER subs (a player may appear in only one sub, in either role). */
export function validateSub(sub: PlannedSub, others: PlannedSub[], m: SubsModel): SubIssue[] {
  const issues: SubIssue[] = [];
  if (!sub.playerOutId || !sub.playerInId) {
    issues.push('missing');
    return issues;
  }
  if (sub.playerOutId === sub.playerInId) issues.push('samePlayer');
  if (!xiPlayers(m).some((p) => p.playerId === sub.playerOutId)) issues.push('outNotInXI');
  if (!benchPlayers(m).some((p) => p.playerId === sub.playerInId)) issues.push('inNotOnBench');
  if (others.some((o) => o.playerOutId === sub.playerOutId || o.playerInId === sub.playerOutId || o.playerOutId === sub.playerInId || o.playerInId === sub.playerInId)) issues.push('usedTwice');
  if (!SUB_MINUTES.includes(sub.minute)) issues.push('minute');
  if (!(COND_TYPES as readonly number[]).includes(sub.type)) issues.push('condition');
  return issues;
}

/** Issues of the whole list, per index. */
export function validateAll(subs: PlannedSub[], m: SubsModel): SubIssue[][] {
  return subs.map((s, i) =>
    validateSub(
      s,
      subs.filter((_, j) => j !== i),
      m,
    ),
  );
}

export const sortSubs = (subs: PlannedSub[]): PlannedSub[] => [...subs].sort((a, b) => a.minute - b.minute || a.playerOutId - b.playerOutId);

/** What can change: compared with the model as loaded. */
export interface SubsEdit {
  subs: PlannedSub[];
  automaticSubs: boolean;
  subSlighltyInjured: boolean;
}
export const editOf = (m: SubsModel): SubsEdit => ({ subs: m.subs.map((s) => ({ ...s })), automaticSubs: m.automaticSubs, subSlighltyInjured: m.subSlighltyInjured });
export const sameEdit = (a: SubsEdit, b: SubsEdit): boolean => a.automaticSubs === b.automaticSubs && a.subSlighltyInjured === b.subSlighltyInjured && JSON.stringify(sortSubs(a.subs)) === JSON.stringify(sortSubs(b.subs));

/** The exact body POSTed to updateSubstitutions: the WHOLE loaded model with the edited parts. */
export function subsBody(loaded: SubsModel, edit: SubsEdit): SubsModel {
  const body = structuredClone(loaded);
  body.subs = sortSubs(edit.subs).map((s) => ({ minute: s.minute, playerInId: s.playerInId, playerOutId: s.playerOutId, type: s.type }));
  body.automaticSubs = edit.automaticSubs;
  body.subSlighltyInjured = edit.subSlighltyInjured;
  return body;
}
