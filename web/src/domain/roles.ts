import type { Player } from '../api/types';
import { SKILL, hasSkill } from './skills';
import { isInXI } from './lineup';

/** Squad player `roles` fields (confirmed): one holder per role, saved with the whole squad model (updateSquad). */
export type RoleKey = 'captain' | 'freeKicker' | 'penaltyTaker' | 'playMaker';
export const ROLE_KEYS: RoleKey[] = ['captain', 'freeKicker', 'penaltyTaker', 'playMaker'];

/** Skills that make a player a good candidate for a role, in order of preference (tie-break). */
export const ROLE_SKILLS: Record<RoleKey, number[]> = {
  captain: [SKILL.Leader],
  playMaker: [SKILL.Intelligent],
  freeKicker: [SKILL.Freekick, SKILL.Shooter],
  penaltyTaker: [SKILL.Cool],
};

export const hasRole = (p: Player, role: RoleKey): boolean => p.roles?.[role] === true;

export const roleHolder = (players: Player[], role: RoleKey): Player | undefined => players.find((p) => hasRole(p, role));

/**
 * Gives `role` to `playerId` (null clears it). Only one player can hold a role: every other player loses it.
 * Returns a new list; players are copied only when they change.
 */
export function setRole(players: Player[], role: RoleKey, playerId: number | null): Player[] {
  return players.map((p) => {
    const want = playerId !== null && p.playerId === playerId;
    if (hasRole(p, role) === want) return p;
    const base = p.roles ?? { captain: false, freeKicker: false, penaltyTaker: false, playMaker: false };
    return { ...p, roles: { ...base, [role]: want } };
  });
}

export function sameRoles(a: Player[], b: Player[]): boolean {
  const m = new Map(b.map((p) => [p.playerId, p]));
  return a.every((p) => {
    const o = m.get(p.playerId);
    return !!o && ROLE_KEYS.every((r) => hasRole(p, r) === hasRole(o, r));
  });
}

export interface RoleSuggestion {
  player: Player;
  skillId: number; // the specialty that justifies the suggestion
}

/**
 * Deterministic suggestion (never applied automatically): among the XI players that have one of the role's skills,
 * the one with the highest `skill`; ties go to the preferred skill (e.g. Free-kick before Long shooter), then to the
 * lowest playerId. Returns null when nobody in the XI qualifies.
 */
export function suggestRole(players: Player[], role: RoleKey): RoleSuggestion | null {
  const wanted = ROLE_SKILLS[role];
  let best: (RoleSuggestion & { pref: number }) | null = null;
  for (const p of players.filter(isInXI)) {
    const pref = wanted.findIndex((id) => hasSkill(p.specialSkills, id));
    if (pref < 0) continue;
    const cand = { player: p, skillId: wanted[pref], pref };
    if (
      !best ||
      p.skill > best.player.skill ||
      (p.skill === best.player.skill && (pref < best.pref || (pref === best.pref && p.playerId < best.player.playerId)))
    ) {
      best = cand;
    }
  }
  return best ? { player: best.player, skillId: best.skillId } : null;
}
