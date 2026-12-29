// The "Adversário" screen, driven by real response shapes (fixtures teamSquad / compareTeams / tactics / squad).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import tacticsFixture from '../../fixtures/tactics.json';
import squadFixture from '../../fixtures/squad.json';
import teamSquadFixture from '../../fixtures/teamSquad.json';
import compareFixture from '../../fixtures/compareTeams.json';
import lastFiveFixture from '../../fixtures/lastFive.json';
import teamStatsFixture from '../../fixtures/teamStats.json';

const h = vi.hoisted(() => ({ me: 1000001, spy: { requiredStaff: { id: 3, title: 'Team spy' } } as unknown, stats: { requiredStaff: { id: 2, title: 'Analyst' } } as unknown, compareFails: false }));

vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  return {
    ...m,
    api: {
      tactics: async () => structuredClone(tacticsFixture),
      squad: async () => structuredClone(squadFixture),
      teamSquad: async () => structuredClone(teamSquadFixture),
      compareTeams: async () => {
        if (h.compareFails) throw new Error('compare down');
        return structuredClone(compareFixture);
      },
      lastFive: async () => h.spy,
      teamStats: async () => h.stats,
    },
  };
});
vi.mock('../state/session', () => ({ useSession: () => ({ session: { authenticated: true, teams: [], activeTeamId: h.me } }) }));

import { I18nProvider } from '../i18n';
import { Opponent } from './Opponent';

function renderAt(path: string) {
  return render(
    <I18nProvider initial="en">
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/opponent" element={<Opponent />} />
          <Route path="/opponent/:teamId" element={<Opponent />} />
          <Route path="*" element={<p>elsewhere</p>} />
        </Routes>
      </MemoryRouter>
    </I18nProvider>,
  );
}
const section = (heading: string) => screen.getByRole('heading', { name: heading }).closest('section') as HTMLElement;

beforeEach(() => {
  h.me = 1000001;
  h.compareFails = false;
  h.spy = { requiredStaff: { id: 3, title: 'Team spy' } };
  h.stats = { requiredStaff: { id: 2, title: 'Analyst' } };
});
afterEach(cleanup);

describe('Opponent screen (next game)', () => {
  it('resolves the opponent from the next game and shows the header with the manager', async () => {
    renderAt('/opponent');
    expect(await screen.findByRole('heading', { name: 'Sentinel Sounders' })).toBeTruthy();
    expect(screen.getByText('Manager: Xpert Eleven AI')).toBeTruthy();
    expect(screen.getByText(/Next match: /)).toBeTruthy();
  });

  it('head to head from MY point of view: bar, numbers, last five, twelve meetings that open the report', async () => {
    renderAt('/opponent');
    const sec = await waitFor(() => section('Head to head'));
    expect(within(sec).getByRole('img', { name: 'From your point of view: 75 wins, 21 draws, 72 defeats.' })).toBeTruthy();
    expect(within(sec).getByText('Goals: 259 scored, 289 conceded (all meetings).')).toBeTruthy();
    expect(within(sec).getByText('Last 12 meetings')).toBeTruthy();
    const links = [...sec.querySelectorAll('a[href^="/match/"]')];
    expect(links).toHaveLength(12);
    expect(links[0].getAttribute('href')).toBe('/match/20000002'); // newest first
    const last5 = [...sec.querySelectorAll('.row .wdl')].map((e) => e.textContent?.trim().charAt(0)); // the visible letter follows the language (en: W/D/L; pt: V/E/D)
    expect(last5).toEqual(['W', 'W', 'W', 'W', 'D']);
  });

  it('when my team is team2 in the response the wins and defeats swap', async () => {
    h.me = 1000006; // I am "team2" of the fixture (the fixture's team1 is the opponent here)
    renderAt('/opponent/1000001');
    const sec = await waitFor(() => section('Head to head'));
    expect(within(sec).getByRole('img', { name: 'From your point of view: 72 wins, 21 draws, 75 defeats.' })).toBeTruthy();
    expect(within(sec).getByText('Goals: 289 scored, 259 conceded (all meetings).')).toBeTruthy();
  });

  it('team comparison: me vs them with a bar per row; only skill, form and value say "better"', async () => {
    renderAt('/opponent');
    const sec = await waitFor(() => section('Team comparison'));
    const rows = sec.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(6);
    const value = within(sec).getByRole('row', { name: /Squad value/ });
    expect(value.getAttribute('data-better')).toBe('theirs'); // 7,238,894 vs 1,670,073
    expect(within(value).getByText('1,670,073')).toBeTruthy();
    const age = within(sec).getByRole('row', { name: /Average age/ });
    expect(age.getAttribute('data-better')).toBeNull(); // neutral
    expect(within(age).getByText('27.6')).toBeTruthy();
    expect(within(age).getByText('23.8')).toBeTruthy();
    expect(within(sec).getByRole('row', { name: /Average skill/ }).getAttribute('data-better')).toBeNull(); // 5 = 5
    expect(sec.querySelectorAll('.bar')).toHaveLength(12);
  });

  it('line by line: factual sentence about MY weakest line, no advice', async () => {
    renderAt('/opponent');
    const sec = await waitFor(() => section('Line by line'));
    expect(within(sec).getByText('Your Goalkeeper line is 2 levels below theirs')).toBeTruthy(); // tie: GK, D, F at -2
    const items = sec.querySelectorAll('li.linerow');
    expect(items).toHaveLength(4);
    expect(items[0].classList.contains('weak')).toBe(true);
    expect(items[2].textContent).toContain('-1.3');
    expect(sec.textContent).not.toMatch(/should|best tactic|will win/i);
  });

  it('"Search the market" opens the market with that position and the opponent line average as minimum skill', async () => {
    renderAt('/opponent');
    const sec = await waitFor(() => section('Line by line'));
    const hrefs = [...sec.querySelectorAll('a.btn')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/market?pos=1&skill=6', '/market?pos=2&skill=8', '/market?pos=3&skill=6', '/market?pos=4&skill=8']);
  });

  it('players to watch: top 3 by skill with their special skills', async () => {
    renderAt('/opponent');
    const sec = await waitFor(() => section('Their players to watch'));
    const rows = [...sec.querySelectorAll('button.prow')];
    expect(rows.map((r) => r.querySelector('b')?.textContent)).toEqual(['Tord Thodal', 'Leif Eskeland', 'Peder Hushovd']);
    expect(rows[1].querySelectorAll('svg.skillicon')).toHaveLength(2); // Eskeland: Gold heart, All-rounder
  });

  it('expected XI on a mirrored pitch: their goal at the top, they attack downwards towards MY goal', async () => {
    renderAt('/opponent');
    await screen.findByRole('heading', { name: 'Sentinel Sounders' });
    const pitch = await screen.findByRole('group', { name: 'Opponent expected XI' });
    expect(within(pitch).getByText('Their goal')).toBeTruthy();
    expect(within(pitch).getByText('Your goal')).toBeTruthy();
    expect(within(pitch).getByText('They attack ↓')).toBeTruthy();
    expect(pitch.querySelectorAll('button.token')).toHaveLength(9);
    const rows = pitch.querySelectorAll('.pitch-row');
    expect(rows[0].textContent).toContain('Stenslid'); // their goalkeeper at the top
    expect(rows[3].textContent).toContain('Thodal'); // forwards at the bottom
    expect(screen.getByText('Expected XI: 9/11 players known')).toBeTruthy();
  });

  it('roster: filter by position, sort, "?" for a hidden skill, details with the game text and unknown ids', async () => {
    renderAt('/opponent');
    const sec = await waitFor(() => section('Opponent squad'));
    expect(sec.querySelectorAll('button.prow')).toHaveLength(13);
    fireEvent.click(within(sec).getByRole('radio', { name: 'GK' }));
    const gks = [...sec.querySelectorAll('button.prow')];
    expect(gks.map((r) => r.querySelector('b')?.textContent)).toEqual(['Eystein Stenslid', 'Peter Scheie', 'Per-Mathias Knausen', 'Vebjørn Flesnes', 'Ben Walseth']); // by skill; hidden last
    expect(gks[4].textContent).toContain('?');
    fireEvent.click(within(sec).getByRole('radio', { name: 'Name' }));
    expect([...sec.querySelectorAll('button.prow')].map((r) => r.querySelector('b')?.textContent)[0]).toBe('Ben Walseth');
    fireEvent.click(within(sec).getByRole('radio', { name: 'Age' }));
    expect([...sec.querySelectorAll('button.prow')][0].querySelector('b')?.textContent).toBe('Vebjørn Flesnes'); // 18

    fireEvent.click([...sec.querySelectorAll('button.prow')][0]);
    const sheet = document.querySelector('dialog.sheet[open]') as HTMLElement;
    expect(within(sheet).getByRole('heading', { name: 'Vebjørn Flesnes' })).toBeTruthy();
    expect(within(sheet).getByText('Heart')).toBeTruthy();
    expect(within(sheet).getByText('Cool')).toBeTruthy();
    expect(within(sheet).getByText('Specialty #25')).toBeTruthy(); // unknown id, neutral
  });

  it('staff-gated data shows calm locked cards ("Requires hiring ..."), never an error', async () => {
    renderAt('/opponent');
    await screen.findByRole('heading', { name: 'Sentinel Sounders' });
    const cards = await screen.findAllByTestId('locked-card');
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText('Requires hiring Team spy (not available in XI Manager).')).toBeTruthy();
    expect(within(cards[1]).getByText('Requires hiring Analyst (not available in XI Manager).')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('if the staff answer has an unknown shape, the screen says it does not show it yet instead of breaking', async () => {
    h.spy = { somethingNew: true };
    h.stats = null;
    renderAt('/opponent');
    await screen.findByRole('heading', { name: 'Sentinel Sounders' });
    expect(await screen.findByText('Opponent last five matches: the game returned data that XI Manager does not show yet.')).toBeTruthy();
    expect(screen.queryAllByTestId('locked-card')).toHaveLength(0);
  });
});

describe('Opponent screen with the Team spy and the Analyst hired (trials)', () => {
  it('last five: formation and result chips, most used formation, goals for and against in the five', async () => {
    h.spy = structuredClone(lastFiveFixture);
    renderAt('/opponent');
    const sec = await waitFor(() => section('Opponent last five matches'));
    const results = [...sec.querySelectorAll('.row .wdl')].map((e) => e.textContent?.trim().charAt(0));
    expect(results).toEqual(['D', 'L', 'L', 'D', 'L']); // derived from the scores, newest first
    expect([...sec.querySelectorAll('.lf-row .chip')].map((c) => c.textContent)).toEqual(['3-4-3', '3-4-3', '3-4-3', '3-4-3', '3-4-3']);
    expect(within(sec).getByText('Most used formation: 3-4-3 (5 of 5 games).')).toBeTruthy();
    expect(within(sec).getByText('In the recent games: 1 goals scored, 12 conceded.')).toBeTruthy();
    const links = [...sec.querySelectorAll('a[href^="/match/"]')];
    expect(links.map((a) => a.textContent)).toEqual(['0 - 0', '0 - 4', '0 - 4', '1 - 1', '0 - 3']);
    expect(sec.querySelectorAll('.lf-row a.team-link')).toHaveLength(5); // every opponent is a team chip
    expect(within(sec).queryByTestId('locked-card')).toBeNull();
  });

  it('team statistics of the opponent (compact: result bar and goals per match)', async () => {
    h.stats = structuredClone(teamStatsFixture);
    renderAt('/opponent');
    const sec = await waitFor(() => section('Team stats'));
    expect(within(sec).getByRole('img', { name: /^Wins, draws and defeats\. 38% wins/ })).toBeTruthy();
    expect(within(sec).queryByRole('img', { name: /^Formations used/ })).toBeNull(); // the compact view leaves the long charts to Statistics
  });

  it('line-by-line comparison also as a column chart (you vs them)', async () => {
    renderAt('/opponent');
    const sec = await waitFor(() => section('Line by line'));
    expect(within(sec).getByRole('img', { name: /^Skill by line: you and them\./ })).toBeTruthy();
  });
});

describe('Opponent screen (any team of the league)', () => {
  it('works for a team that is not the next opponent, without the expected XI', async () => {
    renderAt('/opponent/1000006');
    expect(await screen.findByRole('heading', { name: 'Sentinel Sounders' })).toBeTruthy();
    // the id is the next opponent here, so the XI exists; for another id it must say so
    cleanup();
    renderAt('/opponent/777');
    await waitFor(() => expect(screen.getAllByRole('heading', { name: /Sentinel Sounders|Team/ }).length).toBeGreaterThan(0));
    expect(await screen.findByText('The expected XI only exists for the opponent of the next match.')).toBeTruthy();
  });

  it('shows the API error with a retry (compareTeams down)', async () => {
    h.compareFails = true;
    renderAt('/opponent');
    expect(await screen.findByText('compare down')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('my own team id is not an opponent', async () => {
    renderAt('/opponent/1000001');
    expect(await screen.findByText('This is your own team.')).toBeTruthy();
  });

  it('a bad id shows the empty state', async () => {
    renderAt('/opponent/abc');
    expect(await screen.findByText('No opponent selected')).toBeTruthy();
  });
});
