import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTER } from '../screens/Market';
import { filterFromSearch, marketHref } from './marketLink';

describe('opponent screen -> market link', () => {
  it('builds /market?pos=&skill= (skill is floored, omitted when unknown)', () => {
    expect(marketHref(2, 6.4)).toBe('/market?pos=2&skill=6');
    expect(marketHref(4, null)).toBe('/market?pos=4');
    expect(marketHref(1, 0)).toBe('/market?pos=1');
  });

  it('pre-selects the position and the minimum skill; ignores junk', () => {
    const f = filterFromSearch('?pos=3&skill=7', DEFAULT_FILTER);
    expect(f.position).toEqual({ id: 3 });
    expect(f.minSkill).toBe(7);
    expect(f.maxSkill).toBe(DEFAULT_FILTER.maxSkill);
    expect(filterFromSearch('?pos=9&skill=abc', DEFAULT_FILTER)).toEqual(DEFAULT_FILTER);
    expect(filterFromSearch('', DEFAULT_FILTER)).toEqual(DEFAULT_FILTER);
    expect(filterFromSearch('?skill=5', DEFAULT_FILTER).minSkill).toBe(5);
  });

  it('never mutates the defaults', () => {
    filterFromSearch('?pos=3&skill=7', DEFAULT_FILTER);
    expect(DEFAULT_FILTER.position).toEqual({ id: 0 });
    expect(DEFAULT_FILTER.minSkill).toBe(0);
  });
});
