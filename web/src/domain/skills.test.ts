import { describe, expect, it } from 'vitest';
import { SKILLS, hasSkill, skillDesc, skillInfo, skillName, visibleSkillIds } from './skills';

describe('special skills table', () => {
  it('covers ids 1..24 with names in both languages and the game text (id 7 has none)', () => {
    expect(SKILLS).toHaveLength(24);
    expect(new Set(SKILLS.map((s) => s.id))).toEqual(new Set(Array.from({ length: 24 }, (_, i) => i + 1)));
    for (const s of SKILLS) {
      expect(s.pt.name).not.toBe('');
      expect(s.en.name).not.toBe('');
      if (s.noDesc) continue;
      expect(s.pt.desc).not.toBe('');
      expect(s.en.desc).not.toBe('');
    }
    expect(SKILLS.filter((s) => s.noDesc).map((s) => s.id)).toEqual([7]);
    expect(new Set(SKILLS.map((s) => s.short)).size).toBe(24); // legend codes are unique
  });

  it('names and descriptions per language', () => {
    expect(skillName(11, 'pt')).toBe('Batoteiro');
    expect(skillName(11, 'en')).toBe('Cheater');
    expect(skillName(9, 'pt')).toBe('Mercenário');
    expect(skillName(24, 'pt')).toBe('Coração de ouro');
    expect(skillDesc(9, 'en')).toContain('WITH a win bonus');
    expect(skillInfo(17)?.approx).toBe(true); // matched by name only: flagged
    expect(skillInfo(11)?.approx).toBeUndefined();
  });

  it('unknown ids give a neutral name, no description', () => {
    expect(skillInfo(25)).toBeNull();
    expect(skillName(25, 'pt')).toBe('Especialidade #25');
    expect(skillName(25, 'en')).toBe('Specialty #25');
    expect(skillDesc(25, 'pt')).toBe('');
  });

  it('visibleSkillIds drops 0, negatives, fractions and duplicates, keeps the game order', () => {
    expect(visibleSkillIds([0, 3, 3, -1, 2.5, 25, 1])).toEqual([3, 25, 1]);
    expect(visibleSkillIds(undefined)).toEqual([]);
    expect(visibleSkillIds([])).toEqual([]);
    expect(hasSkill([1, 15], 15)).toBe(true);
    expect(hasSkill(undefined, 15)).toBe(false);
  });
});
