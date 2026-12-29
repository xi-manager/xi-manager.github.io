import type { MarketFilter } from '../api/types';

/** Link from the opponent screen to the market: /market?pos=2&skill=6 (position id 1-4, minimum skill). */
export function marketHref(position: number, minSkill: number | null): string {
  const q = new URLSearchParams({ pos: String(position) });
  if (minSkill !== null && minSkill > 0) q.set('skill', String(Math.floor(minSkill)));
  return `/market?${q.toString()}`;
}

/** Initial market filter: the defaults, adjusted by ?pos= / ?skill= when present and valid. */
export function filterFromSearch(search: string, base: MarketFilter): MarketFilter {
  const q = new URLSearchParams(search);
  const pos = Number(q.get('pos'));
  const skill = Number(q.get('skill'));
  const f: MarketFilter = { ...base, position: { ...base.position }, specialSkills: [...base.specialSkills] };
  if (Number.isInteger(pos) && pos >= 1 && pos <= 4) f.position = { id: pos };
  if (q.has('skill') && Number.isInteger(skill) && skill > 0 && skill <= 99) f.minSkill = skill;
  return f;
}
