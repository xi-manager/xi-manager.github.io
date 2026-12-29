import type { Player } from '../api/types';
import { isInXI } from './lineup';
import { SKILL, hasSkill } from './skills';

/** Tactic settings that have a related special skill (docs/ux/SKILLS.md "Relates to"). */
export type HelperSetting = 'cheat' | 'aggression' | 'pressure' | 'winMoney' | 'longball';

export interface HelperSpec {
  skillId: number;
  settings: HelperSetting[];
}

export const HELPER_SPECS: HelperSpec[] = [
  { skillId: SKILL.Cheater, settings: ['cheat'] },
  { skillId: SKILL.Tough, settings: ['aggression'] },
  { skillId: SKILL.Stamina, settings: ['pressure', 'aggression'] },
  { skillId: SKILL.MoneyMan, settings: ['winMoney'] },
  { skillId: SKILL.Header, settings: ['longball'] },
];

export interface HelperRow extends HelperSpec {
  count: number;
  players: Player[]; // the XI players that have the skill, best skill first
}

export const xiOf = (players: Player[]): Player[] => players.filter(isInXI);

/** Counts XI players per related skill. Pure information: no probabilities, no "best tactic". */
export function tacticHelper(players: Player[]): HelperRow[] {
  const xi = xiOf(players);
  return HELPER_SPECS.map((spec) => {
    const have = xi.filter((p) => hasSkill(p.specialSkills, spec.skillId)).sort((a, b) => b.skill - a.skill || a.playerId - b.playerId);
    return { ...spec, count: have.length, players: have };
  });
}
