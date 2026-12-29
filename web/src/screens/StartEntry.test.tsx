// Round 7c: how a person gets to /start, and that an account WITHOUT a team stays quiet (no team call: the game answers 401, which would look like a logout).
// Entry points: Home with no team, Conta ("Adicionar equipa (N/3)"), Mais (nav registry), the lazy route.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ReactElement } from 'react';

const h = vi.hoisted(() => ({
  calls: [] as string[],
  teams: [] as { id: number; name: string; leagueId: number; leagueName?: string }[],
  upstreamError: undefined as string | undefined,
}));

// every api call is recorded; the answers are the smallest valid ones
vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  const answers: Record<string, unknown> = { myLastGames: { team: { id: 1, name: 'T' }, games: [] }, newGames: { gameList: [] }, teamMenuItems: {} };
  const api = new Proxy(
    {},
    {
      get: (_t, k) => (..._a: unknown[]) => {
        h.calls.push(String(k));
        return Promise.resolve(answers[String(k)] ?? {});
      },
    },
  );
  return { ...m, api };
});
vi.mock('../state/session', () => ({
  useSession: () => ({
    session: { authenticated: true, teams: h.teams, activeTeamId: h.teams[0]?.id, upstreamError: h.upstreamError },
    activeTeam: h.teams[0],
    networkError: false,
    refresh: async () => undefined,
    switchTeam: async () => undefined,
    logout: async () => undefined,
  }),
}));
vi.mock('../components/WalletCard', () => ({ WalletCard: () => <div>wallet-card</div> }));
vi.mock('../components/TeamEditor', () => ({ TeamEditor: () => <div>team-editor</div>, NameInbox: () => <div>name-inbox</div> }));

import { I18nProvider } from '../i18n';
import { ToastProvider } from '../components/ui';
import { Layout } from '../components/Layout';
import { MatchWatchProvider } from '../state/watch';
import { ALL_ITEMS, titleKeyFor } from '../domain/nav';
import { authedRoutes } from '../routes';
import { Home } from './Home';
import { Account } from './Settings';

const wrap = (ui: ReactElement, at = '/') =>
  render(
    <I18nProvider initial="en">
      <ToastProvider>
        <MemoryRouter initialEntries={[at]}>{ui}</MemoryRouter>
      </ToastProvider>
    </I18nProvider>,
  );
const team = (n: number) => ({ id: n, name: `Team ${n}`, leagueId: n, leagueName: `League ${n}` });

beforeEach(() => {
  localStorage.clear();
  h.calls.length = 0;
  h.teams = [];
  h.upstreamError = undefined;
});
afterEach(() => cleanup());

describe('Home without a team', () => {
  it('says so, offers "Start right here" to /start, and makes NO api call', async () => {
    wrap(
      <MatchWatchProvider teamId={0} enabled={false}>
        <Home />
      </MatchWatchProvider>,
    );
    expect(screen.getByText('You have no team yet')).toBeTruthy();
    expect(screen.getByText(/Start right here: join an international league or create a private league for friends/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Start right here' }).getAttribute('href')).toBe('/start');
    expect(screen.queryByText(/create or join a team in the game/i)).toBeNull();
    await new Promise((r) => setTimeout(r, 30)); // let any effect that wrongly made a call do it
    expect(h.calls).toEqual([]);
  });

  it('a game error (upstreamError) is NOT shown as "no team": it keeps its own retry state', () => {
    h.upstreamError = 'the game answered HTTP 500 without a team list';
    wrap(
      <MatchWatchProvider teamId={0} enabled={false}>
        <Home />
      </MatchWatchProvider>,
    );
    expect(screen.queryByText('You have no team yet')).toBeNull();
    expect(screen.getByText(/the game answered HTTP 500 without a team list/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Start right here' })).toBeNull();
  });
});

describe('Conta: "Add a team (N/3)"', () => {
  it('shows with 2 teams and links to /start', () => {
    h.teams = [team(1), team(2)];
    wrap(<Account />);
    const link = screen.getByRole('link', { name: /Add a team \(2\/3\)/ });
    expect(link.getAttribute('href')).toBe('/start');
  });
  it('is hidden at 3 teams (the limit)', () => {
    h.teams = [team(1), team(2), team(3)];
    wrap(<Account />);
    expect(screen.queryByText(/Add a team/)).toBeNull();
    expect(screen.queryByTestId('add-team')).toBeNull();
  });
  it('without a team: the add button is there and the team-scoped cards (wallet, team editor, name inbox) are not', () => {
    wrap(<Account />);
    expect(screen.getByRole('link', { name: /Add a team \(0\/3\)/ })).toBeTruthy();
    expect(screen.queryByText('wallet-card')).toBeNull();
    expect(screen.queryByText('team-editor')).toBeNull();
    expect(screen.queryByText('name-inbox')).toBeNull();
  });
  it('with a team the cards stay', () => {
    h.teams = [team(1)];
    wrap(<Account />);
    expect(screen.getByText('wallet-card')).toBeTruthy();
    expect(screen.getByText('team-editor')).toBeTruthy();
    expect(screen.getByText('name-inbox')).toBeTruthy();
  });
  it('also works without a router around it (plain link)', () => {
    h.teams = [team(1)];
    render(
      <I18nProvider initial="en">
        <ToastProvider>
          <Account />
        </ToastProvider>
      </I18nProvider>,
    );
    expect(screen.getByText(/Add a team \(1\/3\)/).closest('a')?.getAttribute('href')).toBe('/start');
  });
});

describe('Layout: an account without a team', () => {
  const app = () => (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/squad" element={<p>SQUAD SCREEN</p>} />
        <Route path="/more" element={<p>MORE SCREEN</p>} />
        <Route path="/start" element={<p>START SCREEN</p>} />
      </Route>
    </Routes>
  );

  it('a team screen is replaced by "You need a team first" with a way to /start, and no team call is made (no polling, no alert counts)', async () => {
    wrap(app(), '/squad');
    expect(screen.getByTestId('need-team')).toBeTruthy();
    expect(screen.queryByText('SQUAD SCREEN')).toBeNull();
    expect(screen.getByRole('link', { name: 'Start right here' }).getAttribute('href')).toBe('/start');
    await new Promise((r) => setTimeout(r, 30));
    expect(h.calls).toEqual([]);
  });

  it('/start and Mais are reachable without a team', () => {
    wrap(app(), '/start');
    expect(screen.getByText('START SCREEN')).toBeTruthy();
    expect(screen.queryByTestId('need-team')).toBeNull();
    cleanup();
    wrap(app(), '/more');
    expect(screen.getByText('MORE SCREEN')).toBeTruthy();
  });

  it('with a team the screen is shown and the shell polls as before', async () => {
    h.teams = [team(1)];
    wrap(app(), '/squad');
    expect(screen.getByText('SQUAD SCREEN')).toBeTruthy();
    expect(screen.queryByTestId('need-team')).toBeNull();
    await waitFor(() => expect(h.calls).toEqual(expect.arrayContaining(['teamMenuItems', 'myLastGames', 'newGames'])));
  });

  it('a game error with an empty list is not "no team": the screen is not replaced', () => {
    h.upstreamError = 'cannot reach the game';
    wrap(app(), '/squad');
    expect(screen.getByText('SQUAD SCREEN')).toBeTruthy();
  });
});

describe('navigation', () => {
  it('Mais lists "Começar a jogar" and the route exists', () => {
    const it0 = ALL_ITEMS.find((i) => i.path === '/start');
    expect(it0).toMatchObject({ id: 'start', status: 'live', titleKey: 'y_startTitle' });
    expect(titleKeyFor('/start')).toBe('y_startTitle');
    const top = authedRoutes[1].children ?? [];
    expect(top.some((r) => r.path === 'start')).toBe(true);
  });
});
