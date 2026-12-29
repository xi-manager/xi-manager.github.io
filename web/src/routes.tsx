// Route table of the signed-in app, as data (so a test can check that every section of the nav registry has a route).
// Heavy screens (statistics, history, finances/sponsor, press) are lazy-loaded chunks.
import { Suspense, lazy, type ReactElement } from 'react';
import { Navigate, useRoutes, type RouteObject } from 'react-router-dom';
import { Layout } from './components/Layout';
import { SectionLayout } from './components/SectionLayout';
import { Skeleton } from './components/ui';
import { Home } from './screens/Home';
import { LeagueFixtures, LeagueTable, Matches } from './screens/Matches';
import { MatchReport } from './screens/MatchReport';
import { Market } from './screens/Market';
import { More, Todo } from './screens/More';
import { Opponent } from './screens/Opponent';
import { Account, Settings } from './screens/Settings';
import { Squad } from './screens/Squad';
import { Staff } from './screens/Staff';
import { Subs } from './screens/Subs';
import { Tactics } from './screens/Tactics';
import { Training } from './screens/Training';
import { Cup, LeagueNews } from './screens/LeagueExtra';
import { Youth } from './screens/Youth';
import './theme/r6.css';
import './theme/r9.css';
import './theme/r10.css';
import './theme/r11.css';
import './theme/r12.css';
import './theme/r13.css';
import './theme/r15.css';
import './theme/faces.css';
import './theme/r16.css'; // last: overrides the older rules of the same specificity

const MyTeamStats = lazy(() => import('./screens/Stats').then((m) => ({ default: m.MyTeamStats })));
const LeagueStatsView = lazy(() => import('./screens/Stats').then((m) => ({ default: m.LeagueStatsView })));
const ScorersView = lazy(() => import('./screens/Stats').then((m) => ({ default: m.ScorersView })));
const History = lazy(() => import('./screens/History').then((m) => ({ default: m.History })));
const Finance = lazy(() => import('./screens/Office').then((m) => ({ default: m.Finance })));
const Sponsor = lazy(() => import('./screens/Office').then((m) => ({ default: m.Sponsor })));
const Identity = lazy(() => import('./screens/Identity').then((m) => ({ default: m.Identity })));
const Press = lazy(() => import('./screens/Press').then((m) => ({ default: m.Press })));
const FaceGallery = lazy(() => import('./screens/FaceGallery').then((m) => ({ default: m.FaceGallery })));
// round 7: dashboard, analyser, best XI, watchlist and trends are lazy chunks (Home stays light and makes no extra call)
const Season = lazy(() => import('./screens/Season').then((m) => ({ default: m.Season })));
const Analyser = lazy(() => import('./screens/Analyser').then((m) => ({ default: m.Analyser })));
const BestXI = lazy(() => import('./screens/BestXI').then((m) => ({ default: m.BestXI })));
const Watchlist = lazy(() => import('./screens/Watchlist').then((m) => ({ default: m.Watchlist })));
const Trends = lazy(() => import('./screens/Trends').then((m) => ({ default: m.Trends })));

// round 7c: "get a team" is a lazy chunk (only accounts without a team, or adding one, ever open it)
const Start = lazy(() => import('./screens/Start').then((m) => ({ default: m.Start })));

// round 7e: round betting is a lazy chunk (a tab of the League section)
const Bets = lazy(() => import('./screens/Bets').then((m) => ({ default: m.Bets })));

const lazyEl = (el: ReactElement): ReactElement => <Suspense fallback={<Skeleton rows={3} />}>{el}</Suspense>;

export const authedRoutes: RouteObject[] = [
  { path: '/login', element: <Navigate to="/" replace /> },
  {
    element: <Layout />,
    children: [
      { index: true, element: <Home /> },
      {
        path: 'squad',
        element: <SectionLayout id="squad" />,
        children: [
          { index: true, element: <Squad /> },
          { path: 'tactics', element: <Tactics /> },
          { path: 'subs', element: <Subs /> },
          { path: 'training', element: <Training /> },
          { path: 'analyser', element: lazyEl(<Analyser />) },
          { path: 'best-xi', element: lazyEl(<BestXI />) },
        ],
      },
      { path: 'tactics', element: <Navigate to="/squad/tactics" replace /> }, // old deep link
      { path: 'season', element: lazyEl(<Season />) },
      { path: 'games', element: <Matches /> },
      { path: 'match/:gameId', element: <MatchReport /> },
      {
        path: 'market',
        element: <SectionLayout id="market" />,
        children: [
          { index: true, element: <Market /> },
          { path: 'watchlist', element: lazyEl(<Watchlist />) },
          { path: 'history', element: lazyEl(<History />) },
        ],
      },
      { path: 'opponent', element: <Opponent /> },
      { path: 'opponent/:teamId', element: <Opponent /> },
      {
        path: 'league',
        element: <SectionLayout id="league" />,
        children: [
          { index: true, element: <LeagueTable /> },
          { path: 'fixtures', element: <LeagueFixtures /> },
          { path: 'news', element: <LeagueNews /> },
          { path: 'scorers', element: lazyEl(<ScorersView />) },
          { path: 'bets', element: lazyEl(<Bets />) },
        ],
      },
      { path: 'cup', element: <Cup /> },
      {
        path: 'office',
        element: <SectionLayout id="office" />,
        children: [
          { index: true, element: lazyEl(<Finance />) },
          { path: 'sponsor', element: lazyEl(<Sponsor />) },
          { path: 'staff', element: <Staff /> },
          { path: 'identity', element: lazyEl(<Identity />) },
        ],
      },
      { path: 'youth', element: <Youth /> },
      { path: 'press', element: lazyEl(<Press />) },
      {
        path: 'stats',
        element: <SectionLayout id="stats" />,
        children: [
          { index: true, element: lazyEl(<MyTeamStats />) },
          { path: 'league', element: lazyEl(<LeagueStatsView />) },
          { path: 'trends', element: lazyEl(<Trends />) },
        ],
      },
      { path: 'start', element: lazyEl(<Start />) },
      { path: 'settings', element: <Settings /> },
      { path: 'settings/faces', element: lazyEl(<FaceGallery />) },
      { path: 'account', element: <Account /> },
      { path: 'more', element: <More /> },
      { path: 'more/todo', element: <Todo /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
];

/** The signed-in part of the app. */
export function AuthedRoutes() {
  return useRoutes(authedRoutes);
}
