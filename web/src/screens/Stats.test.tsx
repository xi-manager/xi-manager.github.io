// Estatísticas: "A minha equipa" (teamStats) and "Liga" (leagueStats 1..3 + scorers), with the real-shape fixtures.
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import teamStatsFx from '../../fixtures/teamStats.json';
import leagueFx from '../../fixtures/leagueStats.json';

const h = vi.hoisted(() => ({ stats: null as unknown, board: {} as Record<string, unknown>, scorers: null as unknown, statsFails: false }));

vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  return {
    ...m,
    api: {
      teamStats: async () => {
        if (h.statsFails) throw new Error('stats down');
        return structuredClone(h.stats);
      },
      leagueStats: async (type: number) => structuredClone(h.board[String(type)]),
      leaguePlayerStats: async () => structuredClone(h.scorers),
    },
  };
});
vi.mock('../state/session', () => ({ useSession: () => ({ session: { authenticated: true, teams: [], activeTeamId: 1000001 } }) }));

import { I18nProvider } from '../i18n';
import { LeagueStatsView, MyTeamStats } from './Stats';

const wrap = (ui: ReactElement) => render(<I18nProvider initial="en"><MemoryRouter>{ui}</MemoryRouter></I18nProvider>);

beforeEach(() => {
  h.stats = structuredClone(teamStatsFx);
  h.board = structuredClone(leagueFx) as unknown as Record<string, unknown>;
  h.scorers = { entries: [], winAmount: 0 };
  h.statsFails = false;
});
afterEach(cleanup);

describe('Estatísticas > A minha equipa (Analyst)', () => {
  it('win/draw/loss percentages, goals per match, formations and goal kinds', async () => {
    wrap(<MyTeamStats />);
    expect(await screen.findByRole('heading', { name: 'Team statistics' })).toBeTruthy();
    const stats = screen.getByTestId('team-stats');
    expect(within(stats).getByRole('img', { name: 'Wins, draws and defeats. 38% wins, 17% draws, 45% defeats.' })).toBeTruthy();
    expect(within(stats).getByText('38%')).toBeTruthy();
    expect(within(stats).getByRole('img', { name: 'Goals per match. Scored 1.2 per match, conceded 1.6 per match.' })).toBeTruthy();
    // formations: only the ones with games (4-4-2, 3-5-2, 4-3-3), with their percentage
    const form = within(stats).getByRole('img', { name: /^Formations used\./ });
    expect(form).toBeTruthy();
    fireEvent.click(within(within(stats).getByText('Formations used').closest('figure') as HTMLElement).getByRole('button', { name: 'Show table' }));
    const ftable = screen.getByRole('table', { name: 'Formations used' });
    expect(within(ftable).getByText('3-5-2 (61.4%)')).toBeTruthy();
    expect(within(ftable).getAllByRole('row')).toHaveLength(1 + 3); // head + the three formations with games
    expect(screen.queryByText(/^4-5-1/)).toBeNull(); // 0 games: not drawn
    expect(within(stats).getByRole('img', { name: /^How goals are scored and conceded\./ })).toBeTruthy();
  });

  it('home / away / total table and the favourite and worst opponent as team chips', async () => {
    wrap(<MyTeamStats />);
    const table = await screen.findByRole('table', { name: 'Home and away' });
    const rows = within(table).getAllByRole('row');
    expect(rows.map((r) => r.textContent)).toEqual([
      'TeamPWDLGFGAGDPts',
      'Home1,582648268666' + '2,1062,391-2852,212',
      'Away1,582550284748' + '1,8002,706-9061,934',
      'Total3,1641,1985521,414' + '3,9065,097-1,1914,146',
    ]);
    const fav = screen.getByText('Favourite opponent').closest('div') as HTMLElement;
    expect(within(fav).getByRole('link', { name: 'See opponent: Sentinel Sounders' }).getAttribute('href')).toBe('/opponent/1000006');
    const worst = screen.getByText('Worst opponent').closest('div') as HTMLElement;
    expect(within(worst).getByRole('link', { name: 'See opponent: Harbor Replicas' }).getAttribute('href')).toBe('/opponent/1000015');
  });

  it('when the Analyst is not hired (trial over) it falls back to the calm locked card', async () => {
    h.stats = { requiredStaff: { id: 2, title: 'Analyst' } };
    wrap(<MyTeamStats />);
    const card = await screen.findByTestId('locked-card');
    expect(card.textContent).toContain('Requires hiring Analyst (not available in XI Manager).');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('an unknown answer says it is not shown yet; an API error offers a retry', async () => {
    h.stats = { something: 'new' };
    wrap(<MyTeamStats />);
    expect(await screen.findByText('My team: the game returned data that XI Manager does not show yet.')).toBeTruthy();
    cleanup();
    h.statsFails = true;
    wrap(<MyTeamStats />);
    expect(await screen.findByText('stats down')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('Estatísticas > Liga (leagueStats type 1 to 5)', () => {
  it('league tables named honestly ("Table N"), a table whose values are all 0 is not offered, and an empty scorers state', async () => {
    wrap(<LeagueStatsView />);
    const t1 = await screen.findByRole('table', { name: 'Strongest team' });
    const rows = within(t1).getAllByRole('row');
    expect(rows).toHaveLength(11);
    expect(rows[1].textContent).toContain('Old Quarter Gold');
    expect(rows[1].textContent).toContain('13');
    // my team is highlighted
    const mine = within(t1).getByText('Rovers United').closest('tr') as HTMLElement;
    expect(mine.getAttribute('aria-current')).toBe('true');
    expect(screen.getByText(/The game's own tables, in this order/)).toBeTruthy();

    // table 2 is all zeros in the fixture: it is hidden (no radio, no "all zero" notice); tables 1 and 3 remain
    expect(screen.queryByRole('radio', { name: 'Richest team' })).toBeNull();
    expect(screen.queryByText('Every value in this table is 0 (no data yet).')).toBeNull();
    expect(screen.getByRole('radio', { name: 'Strongest team' })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Highest form' }));
    const t3 = await screen.findByRole('table', { name: 'Highest form' });
    expect(within(t3).getAllByRole('row')[1].textContent).toContain('14');

    // scorers: {entries:[], winAmount:0} = empty state with a next step, not an error
    expect(await screen.findByText('No scorers yet')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a filled scorers table lists players with their team and goals', async () => {
    h.scorers = { entries: [{ player: { playerId: 1, name: { fullName: 'Jon Doe' } }, team: { id: 1000006, name: 'Sentinel Sounders' }, value: 5 }] };
    wrap(<LeagueStatsView />);
    const table = await screen.findByRole('table', { name: 'Scorers, table 1' });
    expect(within(table).getByText('Jon Doe')).toBeTruthy();
    expect(within(table).getByText('Sentinel Sounders')).toBeTruthy();
  });

  it('locked league statistics fall back to the locked card', async () => {
    h.board = { '1': { requiredStaff: { id: 2, title: 'Analyst' } } };
    wrap(<LeagueStatsView />);
    expect((await screen.findAllByTestId('locked-card')).length).toBeGreaterThan(0);
  });
});
