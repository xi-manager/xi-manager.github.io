// The whole app map in one place: bottom tabs, "Mais" hub, section tab strips and page titles.
// Sections that are not built yet exist as routes too (placeholder screen), so the app already shows its full scope.
import type { Key } from '../i18n';

export type NavStatus = 'live' | 'soon' | 'staff' | 'notplanned' | 'unavailable' | 'never';

export interface NavItem {
  id: string;
  path: string; // may carry a hash (/market#bids)
  titleKey: Key;
  icon: string;
  status: NavStatus;
  /** One sentence: what the screen will contain (placeholders) or does contain. */
  descKey: Key;
}
export interface NavGroup {
  id: string;
  titleKey: Key;
  items: NavItem[];
}

const item = (id: string, path: string, titleKey: Key, icon: string, status: NavStatus, descKey: Key): NavItem => ({ id, path, titleKey, icon, status, descKey });

export const HUB: NavGroup[] = [
  { id: 'season', titleKey: 'y_seasonTitle', items: [item('season', '/season', 'y_seasonTitle', 'stats', 'live', 'y_descSeason')] },
  {
    id: 'squad',
    titleKey: 'navSquad',
    items: [
      item('lineup', '/squad', 'tabLineup', 'squad', 'live', 'descLineup'),
      item('tactics', '/squad/tactics', 'navTactics', 'tactics', 'live', 'descTactics'),
      item('subs', '/squad/subs', 'tabSubs', 'swap', 'live', 'descSubs'),
      item('training', '/squad/training', 'tabTraining', 'youth', 'live', 'descTraining'),
      item('analyser', '/squad/analyser', 'y_tabAnalyser', 'info', 'live', 'y_descAnalyser'),
      item('bestxi', '/squad/best-xi', 'y_tabBestXi', 'check', 'live', 'y_descBestXi'),
    ],
  },
  { id: 'opponent', titleKey: 'opponentTitle', items: [item('opponent', '/opponent', 'opponentTitle', 'opponent', 'live', 'descOpponent')] },
  {
    id: 'league',
    titleKey: 'leagueTitle',
    items: [
      item('table', '/league', 'table', 'league', 'live', 'descTable'),
      item('news', '/league/news', 'tabNews', 'press', 'live', 'descNews'),
      item('fixtures', '/league/fixtures', 'fixtures', 'matches', 'live', 'descFixtures'),
      item('scorers', '/league/scorers', 'tabScorers', 'ball', 'live', 'descScorers'),
      item('bets', '/league/bets', 'bt_tab', 'ball', 'live', 'bt_desc'),
    ],
  },
  { id: 'cup', titleKey: 'cupTitle', items: [item('cup', '/cup', 'cupTitle', 'cup', 'live', 'descCup')] },
  {
    id: 'transfers',
    titleKey: 'transfersTitle',
    items: [
      item('market', '/market', 'navMarket', 'market', 'live', 'descMarket'),
      item('bids', '/market#bids', 'bids', 'market', 'live', 'descBids'),
      item('watchlist', '/market/watchlist', 'y_tabWatch', 'star', 'live', 'y_descWatch'),
      item('history', '/market/history', 'tabHistory', 'clock', 'live', 'descHistory'),
    ],
  },
  {
    id: 'office',
    titleKey: 'officeTitle',
    items: [item('finance', '/office', 'tabFinance', 'office', 'live', 'descFinance'), item('sponsor', '/office/sponsor', 'tabSponsor', 'office', 'live', 'descSponsor'), item('staff', '/office/staff', 'tabStaff', 'squad', 'live', 'descStaff'), item('identity', '/office/identity', 'x_tabIdentity', 'youth', 'live', 'x_descIdentity')],
  },
  { id: 'youth', titleKey: 'youthTitle', items: [item('youth', '/youth', 'youthTitle', 'youth', 'live', 'descYouth')] },
  { id: 'press', titleKey: 'pressTitle', items: [item('press', '/press', 'pressTitle', 'press', 'live', 'descPress')] },
  { id: 'stats', titleKey: 'statsTitle', items: [item('stats', '/stats', 'statsTeamTab', 'stats', 'live', 'descStats'), item('statsLeague', '/stats/league', 'statsLeagueTab', 'stats', 'live', 'descStatsLeague'), item('trends', '/stats/trends', 'y_tabTrends', 'chart', 'live', 'y_descTrends')] },
  { id: 'settings', titleKey: 'settingsTitle', items: [item('settings', '/settings', 'settingsTitle', 'settings', 'live', 'descSettings'), item('account', '/account', 'account', 'user', 'live', 'descAccount'), item('start', '/start', 'y_startTitle', 'plus', 'live', 'y_descStart')] },
  { id: 'todo', titleKey: 'navTodo', items: [item('todo', '/more/todo', 'navTodo', 'info', 'live', 'descTodo')] },
];

/** Things that will NOT be built (no route): shown at the end of "Mais" with the reason, as plain cards. */
export const UNAVAILABLE: NavItem[] = [item('chat', '', 'navChat', 'press', 'unavailable', 'descChat'), item('shop', '', 'navShop', 'lock', 'never', 'descShop')];

export const ALL_ITEMS: NavItem[] = HUB.flatMap((g) => g.items);

/** Routes that are placeholders (status 'soon'): path without hash -> item. */
export const PLACEHOLDERS: NavItem[] = ALL_ITEMS.filter((i) => i.status === 'soon');

export interface TabDef {
  path: string;
  labelKey: Key;
  /**
   * Other routes that live under this tab (BRIEF 15 / L3: at most 4 tabs per strip, so related pages share one). They keep their own URL
   * (deep links work), the tab stays highlighted, and a small switch at the top of the page (`SubSwitch`) moves between them.
   */
  also?: TabDef[];
}
export interface SectionDef {
  id: string;
  titleKey: Key;
  tabs: TabDef[];
}

export const SECTIONS: SectionDef[] = [
  {
    id: 'squad',
    titleKey: 'navSquad',
    tabs: [
      { path: '/squad', labelKey: 'tabLineup' },
      // Táticas + Substituições (the game plan) and Análise + Melhor onze share a tab each: 4 tabs fit one row at 360 px
      { path: '/squad/tactics', labelKey: 'navTactics', also: [{ path: '/squad/subs', labelKey: 'tabSubs' }] },
      { path: '/squad/training', labelKey: 'tabTraining' },
      { path: '/squad/analyser', labelKey: 'y_tabAnalyser', also: [{ path: '/squad/best-xi', labelKey: 'y_tabBestXi' }] },
    ],
  },
  {
    id: 'league',
    titleKey: 'leagueTitle',
    // the two rankings (teams, scorers) share the first tab: 4 tabs
    tabs: [{ path: '/league', labelKey: 'r16_tabTable', also: [{ path: '/league/scorers', labelKey: 'tabScorers' }] }, { path: '/league/fixtures', labelKey: 'fixtures' }, { path: '/league/news', labelKey: 'tabNews' }, { path: '/league/bets', labelKey: 'bt_tab' }],
  },
  { id: 'market', titleKey: 'transfersTitle', tabs: [{ path: '/market', labelKey: 'navMarket' }, { path: '/market/watchlist', labelKey: 'y_tabWatch' }, { path: '/market/history', labelKey: 'tabHistory' }] },
  { id: 'office', titleKey: 'officeTitle', tabs: [{ path: '/office', labelKey: 'tabFinance' }, { path: '/office/sponsor', labelKey: 'tabSponsor' }, { path: '/office/staff', labelKey: 'tabStaff' }, { path: '/office/identity', labelKey: 'x_tabIdentity' }] },
  { id: 'stats', titleKey: 'statsTitle', tabs: [{ path: '/stats', labelKey: 'statsTeamTab' }, { path: '/stats/league', labelKey: 'statsLeagueTab' }, { path: '/stats/trends', labelKey: 'y_tabTrends' }] },
];

export const sectionOf = (pathname: string): SectionDef | null => SECTIONS.find((s) => pathname === `/${s.id}` || pathname.startsWith(`/${s.id}/`)) ?? null;

/** Index of the tab of `section` that matches `pathname` (exact; the first tab also owns the section root). */
export function activeTabIndex(section: SectionDef, pathname: string): number {
  const clean = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  const i = section.tabs.findIndex((t) => t.path === clean || (t.also ?? []).some((a) => a.path === clean));
  return i >= 0 ? i : 0;
}

/** Every route of a tab (its own path first, then the ones that share it). */
export const tabPaths = (tab: TabDef): string[] => [tab.path, ...(tab.also ?? []).map((a) => a.path)];

/** The pages that share a tab with `pathname` (own page first) when there is more than one, else null: drives the switch at the top of the page. */
export function subSwitchFor(pathname: string): TabDef[] | null {
  const clean = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  for (const s of SECTIONS) {
    for (const tab of s.tabs) {
      if (tab.also && tabPaths(tab).includes(clean)) return [{ path: tab.path, labelKey: tab.labelKey }, ...tab.also];
    }
  }
  return null;
}

/**
 * Swipe on a section: a mostly horizontal move of >= 60 px goes to the next (finger moves left) or previous tab.
 * Returns the target index or null (vertical scroll, too short, or at the edge).
 */
export function swipeTarget(dx: number, dy: number, index: number, count: number): number | null {
  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return null;
  const next = dx < 0 ? index + 1 : index - 1;
  return next >= 0 && next < count ? next : null;
}

export type PrimaryTab = 'home' | 'squad' | 'games' | 'market' | 'more';
export const PRIMARY_TABS: { id: PrimaryTab; to: string; key: Key; icon: string }[] = [
  { id: 'home', to: '/', key: 'navHome', icon: 'home' },
  { id: 'squad', to: '/squad', key: 'navSquad', icon: 'squad' },
  { id: 'games', to: '/games', key: 'navMatches', icon: 'matches' },
  { id: 'market', to: '/market', key: 'navMarket', icon: 'market' },
  { id: 'more', to: '/more', key: 'navMore', icon: 'more' },
];

/** Which bottom tab "owns" a path (everything not claimed by the first four belongs to Mais). */
export function primaryOf(pathname: string): PrimaryTab {
  if (pathname === '/') return 'home';
  if (pathname === '/squad' || pathname.startsWith('/squad/') || pathname === '/tactics') return 'squad';
  if (pathname === '/games' || pathname.startsWith('/games/') || pathname.startsWith('/match/')) return 'games';
  if (pathname === '/market' || pathname.startsWith('/market/')) return 'market';
  return 'more';
}

/** Page title key for the top bar. */
export function titleKeyFor(pathname: string): Key {
  const sec = sectionOf(pathname);
  if (sec) return sec.titleKey;
  const it = ALL_ITEMS.find((i) => i.path === pathname);
  if (it) return it.titleKey;
  if (pathname.startsWith('/squad')) return 'squadTitle';
  if (pathname === '/tactics') return 'tacticsTitle';
  if (pathname.startsWith('/games')) return 'matchesTitle';
  if (pathname.startsWith('/match')) return 'matchTitle';
  if (pathname.startsWith('/market')) return 'marketTitle';
  if (pathname.startsWith('/opponent')) return 'opponentTitle';
  if (pathname.startsWith('/league')) return 'leagueTitle';
  if (pathname.startsWith('/office')) return 'officeTitle';
  if (pathname.startsWith('/stats')) return 'statsTitle';
  if (pathname.startsWith('/more')) return 'navMore';
  if (pathname.startsWith('/settings/faces')) return 'facesTitle';
  if (pathname.startsWith('/settings')) return 'settingsTitle';
  return 'homeTitle';
}

/** Routes with a master/detail layout on wide screens (list left, detail pane right). */
export const PANE_PREFIXES = ['/squad', '/tactics', '/market', '/games', '/opponent'];
export const hasPane = (pathname: string): boolean => PANE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
