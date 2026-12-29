// Navigation: every section of the app map has a route (built or placeholder), deep links survive, tabs remember the last tab.
import { beforeEach, describe, expect, it } from 'vitest';
import { matchRoutes } from 'react-router-dom';
import { authedRoutes } from './routes';
import { ALL_ITEMS, HUB, PLACEHOLDERS, PRIMARY_TABS, SECTIONS, UNAVAILABLE, activeTabIndex, hasPane, primaryOf, sectionOf, subSwitchFor, swipeTarget, tabPaths, titleKeyFor } from './domain/nav';
import { applyUiPrefs, lastTab, rememberTab, saveDensity, saveTheme, storedDensity, storedTheme } from './domain/uiPrefs';

/** The path pattern of the deepest matched route ('(index)' for an index route); undefined when nothing matches. */
const matched = (path: string) => {
  const m = matchRoutes(authedRoutes, path);
  if (!m) return undefined;
  const r = m[m.length - 1].route;
  return r.path ?? (r.index ? '(index)' : '(layout)');
};

describe('route table', () => {
  it('every item of the "Mais" hub has a route that is not the catch-all', () => {
    for (const it of ALL_ITEMS) {
      const path = it.path.split('#')[0];
      expect(matched(path), `${it.id} -> ${path}`).toBeDefined();
      expect(matched(path), `${it.id} -> ${path}`).not.toBe('*');
    }
  });

  it('keeps the deep links: /squad, /squad/tactics, /squad/subs, /opponent/:id, /match/:id, /market, /games', () => {
    for (const p of ['/squad', '/squad/tactics', '/squad/subs', '/squad/training', '/opponent', '/opponent/1000006', '/match/20000001', '/market', '/market/history', '/games', '/more']) {
      expect(matched(p), p).toBeDefined();
      expect(matched(p), p).not.toBe('*');
    }
    // the old /tactics link still works (redirect to /squad/tactics)
    expect(matched('/tactics')).toBe('tactics');
    // an unknown path goes to the catch-all, which redirects home
    expect(matched('/does-not-exist')).toBe('*');
  });

  it('the hub shows the full scope: every section is real now (round 6), what will not be built is listed apart', () => {
    const groups = HUB.map((g) => g.id);
    for (const g of ['squad', 'opponent', 'league', 'cup', 'transfers', 'office', 'youth', 'press', 'stats', 'settings', 'todo']) expect(groups).toContain(g);
    expect(PLACEHOLDERS).toEqual([]);
    expect(UNAVAILABLE.map((u) => u.id)).toEqual(['chat', 'shop']); // round 7e: betting is built (League tab), no longer "not planned"
    // the sections that used to be placeholders have their routes
    for (const p of ['/squad/subs', '/squad/training', '/league/news', '/cup', '/market/history', '/office', '/office/sponsor', '/youth', '/press', '/more/todo']) {
      expect(matched(p), p).toBeDefined();
      expect(matched(p), p).not.toBe('*');
    }
  });

  it('bottom tabs: Início, Plantel, Jogos, Mercado, Mais', () => {
    expect(PRIMARY_TABS.map((t) => t.id)).toEqual(['home', 'squad', 'games', 'market', 'more']);
  });
});

describe('round 7 routes', () => {
  it('dashboard, analyser, best XI, watchlist and trends have their own routes and sit in their section tabs', () => {
    for (const p of ['/season', '/squad/analyser', '/squad/best-xi', '/market/watchlist', '/stats/trends']) {
      expect(matched(p), p).toBeDefined();
      expect(matched(p), p).not.toBe('*');
    }
    expect(sectionOf('/market/watchlist')?.tabs.map((t) => t.path)).toEqual(['/market', '/market/watchlist', '/market/history']);
    expect(sectionOf('/stats/trends')?.tabs.map((t) => t.path)).toEqual(['/stats', '/stats/league', '/stats/trends']);
    // the "Mais" hub lists them all
    for (const id of ['season', 'analyser', 'bestxi', 'watchlist', 'trends']) expect(ALL_ITEMS.map((i) => i.id), id).toContain(id);
    expect(titleKeyFor('/season')).toBe('y_seasonTitle');
    expect(primaryOf('/season')).toBe('more');
    expect(primaryOf('/market/watchlist')).toBe('market');
    expect(hasPane('/season')).toBe(false);
  });
});

describe('round 7e routes: betting', () => {
  it('/league/bets has a route, is the last tab of the League section and is listed in the hub', () => {
    expect(matched('/league/bets')).toBe('bets');
    expect(sectionOf('/league/bets')?.id).toBe('league');
    // BRIEF 15 / L3: four tabs; the scorers share the first tab with the table (a switch inside the page links them)
    expect(sectionOf('/league/bets')?.tabs.map((t) => t.path)).toEqual(['/league', '/league/fixtures', '/league/news', '/league/bets']);
    expect(sectionOf('/league/scorers')?.id).toBe('league');
    expect(matched('/league/scorers')).toBe('scorers');
    expect(ALL_ITEMS.find((i) => i.id === 'bets')?.path).toBe('/league/bets');
    expect(titleKeyFor('/league/bets')).toBe('leagueTitle');
    expect(primaryOf('/league/bets')).toBe('more');
  });
});

describe('sections, tabs and swipe', () => {
  it('Plantel has Onze | Táticas | Substituições | Treino | Análise | Melhor onze', () => {
    const s = sectionOf('/squad/tactics');
    expect(s?.id).toBe('squad');
    // BRIEF 15 / L3: at most 4 tabs per strip. Tactics+Substitutions and Analysis+Best XI share a tab each; every route still works
    expect(s?.tabs.map((t) => t.path)).toEqual(['/squad', '/squad/tactics', '/squad/training', '/squad/analyser']);
    for (const sec of SECTIONS) expect(sec.tabs.length, sec.id).toBeLessThanOrEqual(4);
    expect(activeTabIndex(s!, '/squad/analyser')).toBe(3);
    expect(activeTabIndex(s!, '/squad/best-xi')).toBe(3); // the same tab is highlighted for the deep link
    expect(activeTabIndex(s!, '/squad')).toBe(0);
    expect(activeTabIndex(s!, '/squad/tactics')).toBe(1);
    expect(activeTabIndex(s!, '/squad/subs/')).toBe(1);
    expect(activeTabIndex(s!, '/squad/training')).toBe(2);
    expect(SECTIONS.map((x) => x.id)).toEqual(['squad', 'league', 'market', 'office', 'stats']);
    for (const p of ['/squad/subs', '/squad/best-xi', '/league/scorers']) expect(matched(p), p).not.toBe('*');
    expect(tabPaths(s!.tabs[3])).toEqual(['/squad/analyser', '/squad/best-xi']);
  });

  it('pages that share a tab get a switch at the top; the others do not', () => {
    expect(subSwitchFor('/squad/tactics')?.map((p) => p.path)).toEqual(['/squad/tactics', '/squad/subs']);
    expect(subSwitchFor('/squad/subs')?.map((p) => p.path)).toEqual(['/squad/tactics', '/squad/subs']);
    expect(subSwitchFor('/squad/best-xi')?.map((p) => p.path)).toEqual(['/squad/analyser', '/squad/best-xi']);
    expect(subSwitchFor('/league/scorers')?.map((p) => p.path)).toEqual(['/league', '/league/scorers']);
    expect(subSwitchFor('/squad')).toBeNull();
    expect(subSwitchFor('/squad/training')).toBeNull();
    expect(subSwitchFor('/market')).toBeNull();
  });

  it('swipe: horizontal and long enough moves to the neighbour tab; vertical scrolls and edges do nothing', () => {
    expect(swipeTarget(-90, 5, 0, 3)).toBe(1); // finger moves left: next tab
    expect(swipeTarget(90, 5, 1, 3)).toBe(0);
    expect(swipeTarget(-40, 0, 0, 3)).toBeNull(); // too short
    expect(swipeTarget(-90, 80, 0, 3)).toBeNull(); // mostly vertical
    expect(swipeTarget(90, 0, 0, 3)).toBeNull(); // already first
    expect(swipeTarget(-90, 0, 2, 3)).toBeNull(); // already last
  });

  it('which bottom tab owns a path', () => {
    expect(primaryOf('/')).toBe('home');
    expect(primaryOf('/squad/tactics')).toBe('squad');
    expect(primaryOf('/match/1')).toBe('games');
    expect(primaryOf('/market/history')).toBe('market');
    expect(primaryOf('/stats/league')).toBe('more');
    expect(primaryOf('/opponent/5')).toBe('more');
    expect(titleKeyFor('/squad/tactics')).toBe('navSquad');
  });

  it('master/detail screens: squad, market, matches, opponent (and tactics)', () => {
    for (const p of ['/squad', '/squad/tactics', '/market', '/games', '/opponent', '/opponent/3']) expect(hasPane(p), p).toBe(true);
    for (const p of ['/', '/more', '/stats', '/office/staff']) expect(hasPane(p), p).toBe(false);
  });
});

describe('remembered tab and appearance preferences', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-density');
  });

  it('remembers the last tab of a section, only for paths of that section', () => {
    expect(lastTab('squad')).toBeNull();
    rememberTab('squad', '/squad/tactics');
    expect(lastTab('squad')).toBe('/squad/tactics');
    rememberTab('squad', '/market'); // ignored
    expect(lastTab('squad')).toBe('/squad/tactics');
  });

  it('theme and density are saved and applied to <html>', () => {
    expect([storedTheme(), storedDensity()]).toEqual(['auto', 'comfortable']);
    saveTheme('light');
    saveDensity('compact');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.getAttribute('data-density')).toBe('compact');
    applyUiPrefs('auto', 'comfortable');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(storedTheme()).toBe('light'); // the stored choice stays until the owner changes it
  });
});
