// Jogos = MY team's games (BRIEF 15 / IA1): next match, my upcoming fixtures, my results (open the report), my cup games.
// The whole-league table and calendar are NOT on this tab any more (they live under Liga).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({ fixture: null as unknown, cup: null as unknown, fails: false, calls: [] as string[] }));

vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  return {
    ...m,
    api: {
      fixture: async () => {
        h.calls.push('fixture');
        if (h.fails) throw new Error('fixture down');
        return structuredClone(h.fixture);
      },
      cup: async () => {
        h.calls.push('cup');
        return structuredClone(h.cup);
      },
    },
  };
});
vi.mock('../state/session', () => ({ useSession: () => ({ session: { authenticated: true, teams: [], activeTeamId: 1 } }) }));

import { I18nProvider, type Lang } from '../i18n';
import { Matches } from './Matches';

const sc = (n: number) => ({ FulltimeScore: n, HalftimeScore: 0, FulltimeChance: 0, HalftimeChance: 0, FulltimePossession: 50, HalftimePossession: 50 });
const game = (gameId: number, date: string, home: number, away: number, score?: [number, number]) => ({
  gameId,
  date,
  played: !!score,
  homeTeam: { id: home, name: `Team ${home}` },
  awayTeam: { id: away, name: `Team ${away}` },
  ...(score ? { homeTeamScore: sc(score[0]), awayTeamScore: sc(score[1]) } : {}),
});

const wrap = (lang: Lang = 'en') =>
  render(
    <I18nProvider initial={lang}>
      <MemoryRouter>
        <Matches />
      </MemoryRouter>
    </I18nProvider>,
  );
const section = (name: string) => screen.getByRole('heading', { name }).closest('section') as HTMLElement;

beforeEach(() => {
  h.calls = [];
  h.fails = false;
  h.cup = { season: 1, noRounds: 0, noTeams: 0, round: { games: [], type: 0, played: false, order: 0 }, nextRound: { games: [], type: 0, played: false, order: 0 } };
  h.fixture = {
    rounds: [
      { name: '1', games: [game(1, '2026-12-01T20:00:00+00:00', 1, 2, [2, 0]), game(2, '2026-12-01T20:00:00+00:00', 3, 4, [5, 5])] }, // game 2: not my team
      { name: '2', games: [game(3, '2026-12-08T20:00:00+00:00', 5, 1, [1, 1])] },
      { name: '3', games: [game(4, '2027-01-02T20:00:00+00:00', 1, 6)] },
      { name: '4', games: [game(5, '2027-01-09T20:00:00+00:00', 7, 1)] },
    ],
  };
});
afterEach(cleanup);

describe('Jogos: my team only', () => {
  it('next match with the opponent as a link; the other upcoming fixture below it', async () => {
    wrap();
    const next = await waitFor(() => section('Next match'));
    const links = within(next).getAllByRole('link', { name: 'See opponent: Team 6' });
    expect(links.length).toBeGreaterThan(0);
    expect(links.every((a) => a.getAttribute('href') === '/opponent/6')).toBe(true);
    const upcoming = section('Upcoming games');
    expect(within(upcoming).getAllByRole('link', { name: 'See opponent: Team 7' })[0].getAttribute('href')).toBe('/opponent/7');
    expect(within(upcoming).queryByText('Team 6')).toBeNull(); // the next match is not repeated
  });

  it('my results (newest first) open the report; the games of other teams are not listed; no league table', async () => {
    wrap();
    const results = await waitFor(() => section('Results'));
    const hrefs = [...results.querySelectorAll('a[href^="/match/"]')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/match/3', '/match/1']);
    expect(screen.queryByText('Team 3')).toBeNull();
    expect(screen.queryByText('Team 4')).toBeNull();
    expect([...results.querySelectorAll('.wdl')].map((e) => e.textContent)).toEqual(['D', 'W']); // draw at Team 5, win over Team 2
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('link', { name: 'League table and fixtures' }).getAttribute('href')).toBe('/league');
  });

  it('the result letters follow the language: V/E/D in Portuguese (a draw is "E", never "D")', async () => {
    wrap('pt');
    const results = await waitFor(() => section('Resultados'));
    expect([...results.querySelectorAll('.wdl')].map((e) => e.textContent)).toEqual(['E', 'V']);
    expect([...results.querySelectorAll('.wdl')].map((e) => e.className)).toEqual(['wdl D', 'wdl W']); // the class names stay W/D/L
  });

  it('cup games of my team are listed when the league has a cup', async () => {
    h.cup = {
      season: 1,
      noRounds: 2,
      noTeams: 4,
      round: { games: [game(6, '2027-01-05T20:00:00+00:00', 1, 9), game(7, '2027-01-05T20:00:00+00:00', 8, 10)], type: 1, played: false, order: 1 },
      nextRound: { games: [], type: 1, played: false, order: 2 },
    };
    wrap();
    const cup = await waitFor(() => section('Cup'));
    expect(within(cup).getByText('Team 9')).toBeTruthy();
    expect(within(cup).queryByText('Team 8')).toBeNull(); // not my game
  });

  it('no cup section when the league has none', async () => {
    wrap();
    await waitFor(() => section('Results'));
    expect(screen.queryByRole('heading', { name: 'Cup' })).toBeNull();
  });

  it('long result lists show 8 and offer the rest', async () => {
    const many = Array.from({ length: 10 }, (_, i) => game(100 + i, `2026-11-${String(i + 1).padStart(2, '0')}T20:00:00+00:00`, 1, 20 + i, [1, 0]));
    h.fixture = { rounds: [{ name: '1', games: many }] };
    wrap();
    const results = await waitFor(() => section('Results'));
    expect(results.querySelectorAll('.gm-res')).toHaveLength(8);
    fireEvent.click(within(results).getByRole('button', { name: 'Show all (10)' }));
    expect(results.querySelectorAll('.gm-res')).toHaveLength(10);
  });

  it('empty season and API error', async () => {
    h.fixture = { rounds: [] };
    wrap();
    expect(await screen.findByRole('link', { name: 'League table and fixtures' })).toBeTruthy();
    cleanup();
    h.fails = true;
    wrap();
    expect(await screen.findByText('fixture down')).toBeTruthy();
  });
});
