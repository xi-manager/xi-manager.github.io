// Best-XI suggestion (round 7). Deterministic and NEVER applied by itself: the screen shows the proposal and the diff,
// and "Apply" goes through the existing verified updateSquad flow after a confirmation.
//
// Score of a player for a slot line:   skill * 10 + form      (form breaks ties between equal skills; it can never outweigh one skill point)
// minus a position penalty:            0 same line, 20 next line (D<->MF, MF<->F), 40 two lines apart (D<->F); goalkeepers only play in goal
// and nobody else does (unless the squad has no goalkeeper at all). The preferred position therefore counts, but a clearly better
// player of the next line can still start. Players the game marks as not fit (status type != 10) are left out when the squad can do without them.
import type { Player, PositionRef } from '../api/types';
import { SLOT, XI_SIZE, isInXI, posRef } from './lineup';
import { ROLE_KEYS, ROLE_SKILLS, roleHolder, setRole, suggestRole, type RoleKey } from './roles';
import { hasSkill } from './skills';

export interface Formation {
  id: string; // "4-4-2"
  d: number;
  m: number;
  f: number;
}

const f = (d: number, m: number, fw: number): Formation => ({ id: `${d}-${m}-${fw}`, d, m, f: fw });
export const FORMATIONS: Formation[] = [f(4, 4, 2), f(4, 3, 3), f(3, 5, 2), f(4, 5, 1), f(5, 3, 2), f(3, 4, 3), f(5, 4, 1)];

export const SKILL_WEIGHT = 10;
export const NEXT_LINE_PENALTY = 20;
export const FAR_LINE_PENALTY = 40;
/** status.type 10 = "fit to play" (PlayerCard shows a chip for any other value) */
export const FIT_STATUS = 10;

export const isFit = (p: Player): boolean => p.status.type === FIT_STATUS;

/** Score of `p` playing in slot line 2 (D), 3 (MF) or 4 (F); goalkeeper slot handled apart. */
export function lineScore(p: Player, slot: number): number {
  const pref = p.prefPlayPosition.id;
  const base = p.skill * SKILL_WEIGHT + p.form;
  if (slot === SLOT.GK) return pref === SLOT.GK ? base : Number.NEGATIVE_INFINITY;
  if (pref === SLOT.GK) return Number.NEGATIVE_INFINITY;
  const far = Math.abs(pref - slot);
  return base - (far === 0 ? 0 : far === 1 ? NEXT_LINE_PENALTY : FAR_LINE_PENALTY);
}

export interface Suggestion {
  formation: Formation;
  /** playerId -> slot id (1..4) for the eleven; everybody else is not listed */
  xi: Map<number, number>;
  /** players the game marks as unfit that were kept out */
  skippedUnfit: Player[];
  /** sum of the skills of the eleven */
  skillSum: number;
  /** average form of the eleven */
  formAvg: number;
  /** players of the eleven who play outside their preferred position */
  outOfPosition: number;
  /** players that would be unfit but had to be used (not enough fit players) */
  unfitUsed: Player[];
}

const cmp = (a: [number, number, Player], b: [number, number, Player]): number => b[0] - a[0] || a[1] - b[1] || a[2].playerId - b[2].playerId;

/**
 * The proposal for one formation: the best goalkeeper, then the (player, line) pairs of everybody else by descending score,
 * each taken when the player is free and the line still has room. Returns null when the squad cannot field a full XI with a goalkeeper.
 */
export function suggestXI(players: Player[], formation: Formation): Suggestion | null {
  const fit = players.filter(isFit);
  const unfit = players.filter((p) => !isFit(p));
  for (const pool of [fit, [...fit, ...unfit]]) {
    const s = build(pool, formation);
    if (s) {
      const used = new Set(s.xi.keys());
      return { ...s, skippedUnfit: unfit.filter((p) => !used.has(p.playerId)), unfitUsed: unfit.filter((p) => used.has(p.playerId)) };
    }
  }
  return null;
}

function build(pool: Player[], formation: Formation): Omit<Suggestion, 'skippedUnfit' | 'unfitUsed'> | null {
  const gks = pool.filter((p) => p.prefPlayPosition.id === SLOT.GK).sort((a, b) => lineScore(b, SLOT.GK) - lineScore(a, SLOT.GK) || a.playerId - b.playerId);
  if (gks.length === 0) return null;
  const xi = new Map<number, number>();
  xi.set(gks[0].playerId, SLOT.GK);
  const room: Record<number, number> = { [SLOT.D]: formation.d, [SLOT.MF]: formation.m, [SLOT.F]: formation.f };
  const pairs: [number, number, Player][] = [];
  for (const p of pool) {
    if (p.playerId === gks[0].playerId || p.prefPlayPosition.id === SLOT.GK) continue;
    for (const slot of [SLOT.D, SLOT.MF, SLOT.F]) pairs.push([lineScore(p, slot), slot, p]);
  }
  pairs.sort(cmp);
  for (const [, slot, p] of pairs) {
    if (xi.has(p.playerId) || room[slot] <= 0) continue;
    xi.set(p.playerId, slot);
    room[slot]--;
  }
  if (xi.size !== XI_SIZE) return null;
  const chosen = pool.filter((p) => xi.has(p.playerId));
  return {
    formation,
    xi,
    skillSum: chosen.reduce((a, p) => a + p.skill, 0),
    formAvg: Math.round((chosen.reduce((a, p) => a + p.form, 0) / chosen.length) * 10) / 10,
    outOfPosition: chosen.filter((p) => p.prefPlayPosition.id !== xi.get(p.playerId)).length,
  };
}

/** Every formation's proposal, best first (skill sum, then form, then fewer out-of-position players, then the order of FORMATIONS). */
export function rankFormations(players: Player[]): Suggestion[] {
  const all = FORMATIONS.map((fm, i) => ({ s: suggestXI(players, fm), i })).filter((x): x is { s: Suggestion; i: number } => x.s !== null);
  return all.sort((a, b) => b.s.skillSum - a.s.skillSum || b.s.formAvg - a.s.formAvg || a.s.outOfPosition - b.s.outOfPosition || a.i - b.i).map((x) => x.s);
}

/** The squad with the proposal applied. Players leaving the XI go to the bench (5); those who were not in the XI keep their slot. */
export function applySuggestion(players: Player[], positions: PositionRef[] | undefined, s: Suggestion): Player[] {
  return players.map((p) => {
    const slot = s.xi.get(p.playerId);
    if (slot !== undefined) return p.lineupPosition.id === slot ? p : { ...p, lineupPosition: { ...posRef(positions, slot) } };
    if (isInXI(p)) return { ...p, lineupPosition: { ...posRef(positions, SLOT.RESERVE) } };
    return p;
  });
}

export interface Change {
  player: Player;
  from: number;
  to: number;
}
export interface Diff {
  changes: Change[];
  /** in the proposal but not in the XI now */
  coming: Player[];
  /** in the XI now but not in the proposal */
  leaving: Player[];
  /** sum of skills of the XI now (null when the XI is not 11) and in the proposal */
  skillNow: number | null;
  skillNew: number;
  formNow: number | null;
  formNew: number;
  same: boolean;
}

/** What would change against the current lineup. `same` = the proposal is the lineup you already have. */
export function diffLineup(players: Player[], s: Suggestion): Diff {
  const changes: Change[] = [];
  for (const p of players) {
    const to = s.xi.get(p.playerId) ?? (isInXI(p) ? SLOT.RESERVE : p.lineupPosition.id);
    if (to !== p.lineupPosition.id) changes.push({ player: p, from: p.lineupPosition.id, to });
  }
  changes.sort((a, b) => a.to - b.to || b.player.skill - a.player.skill || a.player.playerId - b.player.playerId);
  const nowXI = players.filter(isInXI);
  const ok = nowXI.length === XI_SIZE;
  return {
    changes,
    coming: changes.filter((c) => c.to >= 1 && c.to <= 4 && !(c.from >= 1 && c.from <= 4)).map((c) => c.player),
    leaving: changes.filter((c) => c.from >= 1 && c.from <= 4 && !(c.to >= 1 && c.to <= 4)).map((c) => c.player),
    skillNow: ok ? nowXI.reduce((a, p) => a + p.skill, 0) : null,
    skillNew: s.skillSum,
    formNow: ok ? Math.round((nowXI.reduce((a, p) => a + p.form, 0) / nowXI.length) * 10) / 10 : null,
    formNew: s.formAvg,
    same: changes.length === 0,
  };
}

/** Why one player is in the proposal: his rank by skill inside the slot line among everybody, and whether he is out of position. */
export function explainPick(players: Player[], s: Suggestion, p: Player): { slot: number; outOfPosition: boolean; skillRank: number } {
  const slot = s.xi.get(p.playerId) ?? 0;
  const rank = players.filter((q) => q.prefPlayPosition.id === slot && (q.skill > p.skill || (q.skill === p.skill && q.playerId < p.playerId))).length + 1;
  return { slot, outOfPosition: p.prefPlayPosition.id !== slot, skillRank: rank };
}

// ---- Roles for the proposed XI (round 7b) ---------------------------------------------------------------------------
// After the lineup is applied (in memory) each role gets a holder from the NEW eleven, because the game keeps one holder per role
// and an old holder who left the XI would otherwise stay captain from the bench. Never applied by itself.
//  1. the current holder stays when he is still in the XI and still has one of the role's skills with at least the best candidate's skill (no churn);
//  2. otherwise the best specialist of the role in the XI (same rule as the squad editor: skill, then preferred specialty, then lowest id);
//  3. otherwise (nobody has the specialty) the current holder if he is in the XI, else the best skilled XI player of the usual line:
//     captain any line (skill, then age), free kicks and playmaker midfield first, penalties forwards first; ties by form, then id.
export interface RoleProposal {
  role: RoleKey;
  player: Player;
  /** the specialty that justifies the choice (null = fallback by skill and line) */
  skillId: number | null;
  current: Player | undefined;
  changed: boolean;
}

const FALLBACK_LINES: Record<RoleKey, number[]> = {
  captain: [], // any line: only skill (then age) counts
  freeKicker: [SLOT.MF, SLOT.F, SLOT.D],
  playMaker: [SLOT.MF, SLOT.F, SLOT.D],
  penaltyTaker: [SLOT.F, SLOT.MF, SLOT.D],
};

function fallbackHolder(xi: Player[], role: RoleKey): Player | undefined {
  const outfield = xi.filter((p) => p.lineupPosition.id !== SLOT.GK);
  const pool = outfield.length > 0 ? outfield : xi;
  const rank = (p: Player): number => {
    if (FALLBACK_LINES[role].length === 0) return 0;
    const i = FALLBACK_LINES[role].indexOf(p.lineupPosition.id);
    return i < 0 ? 99 : i;
  };
  return [...pool].sort((a, b) => rank(a) - rank(b) || b.skill - a.skill || (role === 'captain' ? b.age - a.age : 0) || b.form - a.form || a.playerId - b.playerId)[0];
}

/** `players` must already carry the proposed lineup (see applySuggestion). */
export function suggestRoles(players: Player[]): RoleProposal[] {
  const xi = players.filter(isInXI);
  const out: RoleProposal[] = [];
  for (const role of ROLE_KEYS) {
    const current = roleHolder(players, role);
    const best = suggestRole(players, role);
    const keep = current && isInXI(current) && ROLE_SKILLS[role].some((id) => hasSkill(current.specialSkills, id)) && (!best || current.skill >= best.player.skill);
    let pick: Player | undefined;
    let skillId: number | null = null;
    if (keep) pick = current;
    else if (best) {
      pick = best.player;
      skillId = best.skillId;
    } else if (current && isInXI(current)) pick = current;
    else pick = fallbackHolder(xi, role);
    if (!pick) continue;
    if (skillId === null) skillId = ROLE_SKILLS[role].find((id) => hasSkill(pick!.specialSkills, id)) ?? null;
    out.push({ role, player: pick, skillId, current, changed: !current || current.playerId !== pick.playerId });
  }
  return out;
}

export function applyRoles(players: Player[], proposals: RoleProposal[]): Player[] {
  return proposals.filter((r) => r.changed).reduce((acc, r) => setRole(acc, r.role, r.player.playerId), players);
}
