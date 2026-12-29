// Round 7c: the /start screen, one test group per path (play now, private league, friend's league), the team limit and the safety rules:
// nothing that creates a team is called before the confirm button, a double tap calls once, an error stays inside the open sheet.
// The api and the session are stubs; every call is recorded.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from './userEventLite';
import { MemoryRouter } from 'react-router-dom';
import type { LeagueInfo, LeaguesModel } from '../api/types';

const h = vi.hoisted(() => ({
  leagues: vi.fn(),
  searchLeague: vi.fn(),
  checkLeagueName: vi.fn(),
  createLeague: vi.fn(),
  applyTeam: vi.fn(),
  switchTeam: vi.fn(),
  refresh: vi.fn(),
  teams: [] as { id: number; name: string; leagueId: number }[],
}));

vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  const api = {
    leagues: () => h.leagues(),
    searchLeague: (b: unknown) => h.searchLeague(b),
    checkLeagueName: (n: unknown) => h.checkLeagueName(n),
    createLeague: (b: unknown) => h.createLeague(b),
    applyTeam: (b: unknown) => h.applyTeam(b),
  };
  return { ...m, api };
});
vi.mock('../state/session', () => ({
  useSession: () => ({
    session: { authenticated: true, teams: h.teams },
    switchTeam: (id: number) => h.switchTeam(id),
    refresh: () => h.refresh(),
  }),
}));

import { ApiError } from '../api';
import { I18nProvider } from '../i18n';
import { ToastProvider } from '../components/ui';
import { Start } from './Start';

type User = ReturnType<typeof userEvent.setup>;

const lg = (over: Partial<LeagueInfo> & { leagueId: number; name: string }): LeagueInfo => ({ totalNumberOfTeams: 10, numberOfActiveTeams: 8, aiTeams: 4, isPasswordProtected: false, xcoins: 0, seasonStart: '2026-12-29T20:00:00+01:00', seasonEnd: '2027-01-15T20:00:00+01:00', ...over });
const publicModel = (): LeaguesModel => ({
  leagueGroups: [
    {
      description: { type: 2, available: true },
      leagues: [lg({ leagueId: 300001, name: 'Zupra League 71', aiTeams: 6 }), lg({ leagueId: 366542, name: 'Zupra League 72', isPasswordProtected: true }), lg({ leagueId: 366543, name: 'Gold Cup League', xcoins: 20 })],
    },
    { description: { type: 0, available: false } },
    { description: { type: 1, available: true } },
  ],
});
const friendHits = (): { leagues: LeagueInfo[]; count: number } => ({
  leagues: [lg({ leagueId: 463501, name: 'Amigos do Rovers', owner: 'rovers', aiTeams: 0 }), lg({ leagueId: 463502, name: 'Liga dos Cunhados', owner: 'cunhado', aiTeams: 0, isPasswordProtected: true }), lg({ leagueId: 463503, name: 'Amigos Premium', owner: 'vip', aiTeams: 0, xcoins: 10 })],
  count: 3,
});

const wrap = () =>
  render(
    <I18nProvider initial="en">
      <ToastProvider>
        <MemoryRouter>
          <Start />
        </MemoryRouter>
      </ToastProvider>
    </I18nProvider>,
  );
const sheet = () => document.querySelector('dialog.sheet[open]') as HTMLElement | null;
const created = (teamId = '1000001', extra: Record<string, unknown> = {}) => ({ success: true, resultObjects: { teamId, ...extra } });
const click = async (user: User, name: RegExp | string) => user.click(screen.getByRole('button', { name }));
const writeApis = () => [h.applyTeam, h.createLeague, h.checkLeagueName, h.searchLeague, h.leagues];

beforeEach(() => {
  for (const f of [h.leagues, h.searchLeague, h.checkLeagueName, h.createLeague, h.applyTeam, h.switchTeam, h.refresh]) f.mockReset();
  h.teams = [];
  h.leagues.mockResolvedValue(publicModel());
  h.searchLeague.mockResolvedValue(friendHits());
  h.checkLeagueName.mockResolvedValue({ success: true });
  h.createLeague.mockResolvedValue(created('1000002', { leagueId: 1000005 }));
  h.applyTeam.mockResolvedValue(created());
  h.switchTeam.mockResolvedValue(undefined);
  h.refresh.mockResolvedValue(undefined);
});
afterEach(() => cleanup());

describe('step 1: choose', () => {
  it('shows the three paths and makes no call before one is chosen', () => {
    wrap();
    expect(screen.getByRole('button', { name: /Play now/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /private league/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Join a friend/ })).toBeTruthy();
    expect(screen.getByText(/You have 0 of 3 teams/)).toBeTruthy();
    for (const f of writeApis()) expect(f).not.toHaveBeenCalled();
  });
  it('the old "not supported" card is gone', () => {
    wrap();
    expect(screen.queryByText(/Not supported/i)).toBeNull();
  });
});

describe('play now (public international league)', () => {
  async function toTeamName(user: User, league = /Zupra League 71/) {
    await click(user, /Play now/);
    await screen.findByRole('button', { name: league });
    await click(user, league);
    await user.type(screen.getByLabelText('Team name'), '  Harbor Rovers ');
  }

  it('lists the public leagues: teams, AI teams, lock, and a league that costs X-Coins is disabled with the reason', async () => {
    const user = userEvent.setup();
    wrap();
    await click(user, /Play now/);
    const list = await screen.findByTestId('league-list');
    expect(h.leagues).toHaveBeenCalledTimes(1);
    expect(within(list).getByText('8/10 teams active · 6 AI')).toBeTruthy();
    const locked = within(list).getByRole('button', { name: /Zupra League 72/ });
    expect(within(locked).getByText('Password protected')).toBeTruthy();
    const paid = within(list).getByRole('button', { name: /Gold Cup League/ });
    expect((paid as HTMLButtonElement).disabled).toBe(true);
    expect(within(paid).getByText(/Costs X-Coins; XI Manager does not spend X-Coins here/)).toBeTruthy();
  });

  it('happy path: nothing is created before the confirm button; then ONE applyTeam, the new team becomes active, "Team created" with a way home', async () => {
    const user = userEvent.setup();
    wrap();
    await toTeamName(user);
    expect(screen.getByText('Valid name.')).toBeTruthy();
    await click(user, 'Continue');
    // the sheet says it in plain words, and still nothing was sent
    const s = sheet() as HTMLElement;
    expect(within(s).getByText(/This creates a REAL team on your game account\. It cannot be undone from here\. Accounts hold at most 3 teams \(you have 0\)\./)).toBeTruthy();
    expect(within(s).getByText(/Harbor Rovers/)).toBeTruthy();
    expect(h.applyTeam).not.toHaveBeenCalled();
    await user.click(within(s).getByRole('button', { name: 'Create team' }));
    await screen.findByRole('heading', { name: 'Team created' });
    expect(h.applyTeam).toHaveBeenCalledTimes(1);
    expect(h.applyTeam).toHaveBeenCalledWith({ name: 'Harbor Rovers', leagueId: 300001, leagueType: 2 }); // trimmed; no password, no teamId
    await waitFor(() => expect(h.switchTeam).toHaveBeenCalledWith(1000001)); // the new team is the active one ...
    await waitFor(() => expect(h.refresh).toHaveBeenCalledTimes(1)); // ... and the session is refreshed
    expect(screen.getByText(/The team «Harbor Rovers» is ready and is your active team/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to Home' }).getAttribute('href')).toBe('/');
    expect(sheet()).toBeNull();
  });

  it('Cancel in the sheet closes it and still sends nothing', async () => {
    const user = userEvent.setup();
    wrap();
    await toTeamName(user);
    await click(user, 'Continue');
    await user.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Cancel' }));
    expect(sheet()).toBeNull();
    expect(h.applyTeam).not.toHaveBeenCalled();
  });

  it('live validation: the name must have 3 to 40 characters and Continue stays disabled until it does', async () => {
    const user = userEvent.setup();
    wrap();
    await toTeamName(user);
    const input = screen.getByLabelText('Team name');
    await user.clear(input);
    await user.type(input, 'ab');
    expect(screen.getByText(/Too short: the minimum is 3/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true);
    await user.clear(input);
    await user.type(input, 'x'.repeat(41));
    expect(screen.getByText(/Too long: the maximum is 40/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true);
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('a protected league asks for the password and sends it', async () => {
    const user = userEvent.setup();
    wrap();
    await toTeamName(user, /Zupra League 72/);
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true); // no password yet
    await user.type(screen.getByLabelText('League password'), 'pass1234');
    await click(user, 'Continue');
    await user.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Create team' }));
    await screen.findByRole('heading', { name: 'Team created' });
    expect(h.applyTeam).toHaveBeenCalledWith({ name: 'Harbor Rovers', leagueId: 366542, leagueType: 2, password: 'pass1234' });
  });

  it('an open league never shows a password field and never sends one', async () => {
    const user = userEvent.setup();
    wrap();
    await toTeamName(user);
    expect(screen.queryByLabelText('League password')).toBeNull();
  });

  it('a double tap on the confirm button makes ONE call', async () => {
    const user = userEvent.setup();
    let finish: (v: unknown) => void = () => undefined;
    h.applyTeam.mockImplementation(() => new Promise((r) => (finish = r)));
    wrap();
    await toTeamName(user);
    await click(user, 'Continue');
    const go = within(sheet() as HTMLElement).getByRole('button', { name: 'Create team' });
    fireEvent.click(go);
    fireEvent.click(go);
    fireEvent.click(go);
    expect(h.applyTeam).toHaveBeenCalledTimes(1);
    expect((within(sheet() as HTMLElement).getByRole('button', { name: 'Creating…' }) as HTMLButtonElement).disabled).toBe(true);
    finish(created());
    await screen.findByRole('heading', { name: 'Team created' });
    expect(h.applyTeam).toHaveBeenCalledTimes(1);
  });

  it('the game refusing: its text stays INSIDE the open sheet, nothing is shown as created, and the owner can try again', async () => {
    const user = userEvent.setup();
    h.applyTeam.mockResolvedValueOnce({ success: false, errorMessage: 'Wrong league password.' });
    wrap();
    await toTeamName(user);
    await click(user, 'Continue');
    await user.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Create team' }));
    const s = sheet() as HTMLElement;
    expect(await within(s).findByText(/The game said: Wrong league password\./)).toBeTruthy();
    expect(within(s).getByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Team created' })).toBeNull();
    expect(h.switchTeam).not.toHaveBeenCalled();
    const retry = within(s).getByRole('button', { name: 'Create team' }) as HTMLButtonElement;
    expect(retry.disabled).toBe(false);
    await user.click(retry);
    await screen.findByRole('heading', { name: 'Team created' });
    expect(h.applyTeam).toHaveBeenCalledTimes(2);
  });

  it('a 429 (daily cap) or 400 of the server is shown as it is, inside the sheet', async () => {
    const user = userEvent.setup();
    h.applyTeam.mockRejectedValueOnce(new ApiError(429, 'daily limit reached for applyTeam (this client posts at most 3 per day)'));
    wrap();
    await toTeamName(user);
    await click(user, 'Continue');
    await user.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Create team' }));
    expect(await within(sheet() as HTMLElement).findByText(/daily limit reached for applyTeam/)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Team created' })).toBeNull();
  });

  it('no answer from the game (network): says it does not know, and tells the owner to check Home first', async () => {
    const user = userEvent.setup();
    h.applyTeam.mockRejectedValueOnce(new ApiError(0, 'network'));
    wrap();
    await toTeamName(user);
    await click(user, 'Continue');
    await user.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Create team' }));
    expect(await within(sheet() as HTMLElement).findByText(/check on Home whether the team already exists/)).toBeTruthy();
  });

  it('the team was created but could not be made active: the final screen says so (the team is NOT lost)', async () => {
    const user = userEvent.setup();
    h.switchTeam.mockRejectedValueOnce(new ApiError(0, 'network'));
    wrap();
    await toTeamName(user);
    await click(user, 'Continue');
    await user.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Create team' }));
    expect(await screen.findByText(/was created, but I could not activate it/)).toBeTruthy();
    expect(h.applyTeam).toHaveBeenCalledTimes(1);
  });

  it('no public league: says so and offers the private league instead', async () => {
    const user = userEvent.setup();
    h.leagues.mockResolvedValue({ leagueGroups: [{ description: { type: 2, available: true }, leagues: [] }] });
    wrap();
    await click(user, /Play now/);
    expect(await screen.findByText('There are no public leagues available now.')).toBeTruthy();
    await click(user, /private league/i);
    expect(screen.getByLabelText('League name')).toBeTruthy();
  });

  it('a failing league list shows the error with a retry', async () => {
    const user = userEvent.setup();
    h.leagues.mockRejectedValueOnce(new ApiError(502, 'bad gateway'));
    wrap();
    await click(user, /Play now/);
    expect(await screen.findByRole('alert')).toBeTruthy();
    await click(user, 'Try again');
    expect(await screen.findByTestId('league-list')).toBeTruthy();
  });
});

describe('private league', () => {
  async function fill(user: User, league = 'My Friends', team = 'Owner FC') {
    await click(user, /private league/i);
    await user.type(screen.getByLabelText('League name'), league);
    await user.type(screen.getByLabelText('Team name'), team);
  }

  it('checks the league name first (validation only), asks to confirm, then creates; the final screen has the league name + ID, a copy button and the "5 more teams" rule', async () => {
    const user = userEvent.setup();
    wrap();
    await fill(user);
    await click(user, 'Continue');
    await waitFor(() => expect(sheet()).not.toBeNull());
    expect(h.checkLeagueName).toHaveBeenCalledTimes(1);
    expect(h.checkLeagueName).toHaveBeenCalledWith('My Friends'); // the bare string
    expect(h.createLeague).not.toHaveBeenCalled(); // not before the confirm button
    const s = sheet() as HTMLElement;
    expect(within(s).getByText(/This creates a REAL team/)).toBeTruthy();
    expect(within(s).getByText(/no AI teams and needs 6 teams/)).toBeTruthy();
    await user.click(within(s).getByRole('button', { name: 'Create team' }));
    await screen.findByRole('heading', { name: 'Team created' });
    expect(h.createLeague).toHaveBeenCalledTimes(1);
    expect(h.createLeague).toHaveBeenCalledWith({ leagueName: 'My Friends', name: 'Owner FC' });
    await waitFor(() => expect(h.switchTeam).toHaveBeenCalledWith(1000002));
    const share = screen.getByTestId('private-share');
    expect(within(share).getByText('My Friends')).toBeTruthy();
    expect(within(share).getByText('1000005')).toBeTruthy();
    expect(within(share).getByText(/5 more teams are needed before the season can start/)).toBeTruthy();
    // copy: the name and the id go to the clipboard
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    fireEvent.click(within(share).getByRole('button', { name: /Copy name and ID/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('My Friends (ID 1000005)'));
  });

  it('a password is optional and, when typed, is sent', async () => {
    const user = userEvent.setup();
    wrap();
    await fill(user);
    await user.type(screen.getByLabelText('Password (optional)'), 'secret');
    await click(user, 'Continue');
    await waitFor(() => expect(sheet()).not.toBeNull());
    await user.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Create team' }));
    await screen.findByRole('heading', { name: 'Team created' });
    expect(h.createLeague).toHaveBeenCalledWith({ leagueName: 'My Friends', name: 'Owner FC', password: 'secret' });
  });

  it('the game refusing the league name: its own text under the form, no sheet, createLeague NOT called', async () => {
    const user = userEvent.setup();
    h.checkLeagueName.mockResolvedValue({ success: false, errorMessage: 'A league with that name already exists.' });
    wrap();
    await fill(user, 'Zupra League 71');
    await click(user, 'Continue');
    expect(await screen.findByTestId('league-name-error')).toBeTruthy();
    expect(screen.getByTestId('league-name-error').textContent).toMatch(/The game said: A league with that name already exists\./);
    expect(sheet()).toBeNull();
    expect(h.createLeague).not.toHaveBeenCalled();
  });

  it('Continue stays disabled until both names are valid', async () => {
    const user = userEvent.setup();
    wrap();
    await click(user, /private league/i);
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByLabelText('League name'), 'My Friends');
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByLabelText('Team name'), 'Owner FC');
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(false);
    expect(h.checkLeagueName).not.toHaveBeenCalled();
  });

  it('a name that was accepted once is not checked again when the sheet is reopened', async () => {
    const user = userEvent.setup();
    wrap();
    await fill(user);
    await click(user, 'Continue');
    await waitFor(() => expect(sheet()).not.toBeNull());
    await user.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Cancel' }));
    await click(user, 'Continue');
    await waitFor(() => expect(sheet()).not.toBeNull());
    expect(h.checkLeagueName).toHaveBeenCalledTimes(1);
  });

  it('createLeague answering a failure keeps the sheet open with the game text', async () => {
    const user = userEvent.setup();
    h.createLeague.mockResolvedValueOnce({ success: false, errorMessage: 'You can not create more leagues.' });
    wrap();
    await fill(user);
    await click(user, 'Continue');
    await waitFor(() => expect(sheet()).not.toBeNull());
    await user.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Create team' }));
    expect(await within(sheet() as HTMLElement).findByText(/You can not create more leagues\./)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Team created' })).toBeNull();
  });
});

describe('official league (applyTeam type 1, no leagueId)', () => {
  it('asks only for the team name; nothing is sent before the confirm button; then ONE call {name, leagueType: 1}', async () => {
    const user = userEvent.setup();
    wrap();
    expect(screen.getByRole('button', { name: /Official league/ })).toBeTruthy();
    await click(user, /Official league/);
    await user.type(screen.getByLabelText('Team name'), '  Official FC ');
    await click(user, 'Continue');
    expect(h.applyTeam).not.toHaveBeenCalled();
    const s = sheet() as HTMLElement;
    expect(within(s).getByText(/in an official league \(the game picks which\)/)).toBeTruthy();
    await user.click(within(s).getByRole('button', { name: 'Create team' }));
    await waitFor(() => expect(h.applyTeam).toHaveBeenCalledTimes(1));
    expect(h.applyTeam).toHaveBeenCalledWith({ name: 'Official FC', leagueType: 1 });
    expect(h.switchTeam).toHaveBeenCalledWith(1000001);
    await screen.findByText(/The game chose the league/);
  });
});

describe("join a friend's league (searchLeague + applyTeam type 0)", () => {
  async function search(user: User, text: string) {
    await click(user, /Join a friend/);
    await user.type(screen.getByLabelText('League name or ID'), text);
    await click(user, 'Search');
  }

  it('one box: a name searches by name, digits search by id; the call carries exactly one key', async () => {
    const user = userEvent.setup();
    wrap();
    await search(user, 'amigos');
    await screen.findByTestId('league-list');
    expect(h.searchLeague).toHaveBeenCalledWith({ name: 'amigos' });
    await user.clear(screen.getByLabelText('League name or ID'));
    await user.type(screen.getByLabelText('League name or ID'), '463501');
    await click(user, 'Search');
    await waitFor(() => expect(h.searchLeague).toHaveBeenCalledTimes(2));
    expect(h.searchLeague).toHaveBeenLastCalledWith({ id: 463501 });
  });

  it('result cards: owner, lock for a protected league, and a league that costs X-Coins is disabled with the reason', async () => {
    const user = userEvent.setup();
    wrap();
    await search(user, 'amigos');
    const list = await screen.findByTestId('league-list');
    expect(within(list).getByText('Owner: rovers')).toBeTruthy();
    expect(within(within(list).getByRole('button', { name: /Liga dos Cunhados/ })).getByText('Password protected')).toBeTruthy();
    const paid = within(list).getByRole('button', { name: /Amigos Premium/ }) as HTMLButtonElement;
    expect(paid.disabled).toBe(true);
    expect(within(paid).getByText(/Costs X-Coins/)).toBeTruthy();
    expect(screen.getByText('3 league(s) found')).toBeTruthy();
    expect(h.applyTeam).not.toHaveBeenCalled();
  });

  it('happy path: pick, name the team, confirm: applyTeam is NOT called before the confirm button, then once with leagueType 0; the final screen explains the 6-team rule', async () => {
    const user = userEvent.setup();
    wrap();
    await search(user, 'amigos');
    await click(user, /Amigos do Rovers/);
    expect(screen.getByText(/the season only starts when it has 6 teams/)).toBeTruthy(); // said before, in the form
    await user.type(screen.getByLabelText('Team name'), 'Guest FC');
    await click(user, 'Continue');
    const s = sheet() as HTMLElement;
    expect(within(s).getByText(/This creates a REAL team/)).toBeTruthy();
    expect(within(s).getByText(/Team «Guest FC» in the league «Amigos do Rovers»/)).toBeTruthy();
    expect(h.applyTeam).not.toHaveBeenCalled();
    await user.click(within(s).getByRole('button', { name: 'Create team' }));
    await screen.findByRole('heading', { name: 'Team created' });
    expect(h.applyTeam).toHaveBeenCalledTimes(1);
    expect(h.applyTeam).toHaveBeenCalledWith({ name: 'Guest FC', leagueId: 463501, leagueType: 0 });
    await waitFor(() => expect(h.switchTeam).toHaveBeenCalledWith(1000001));
    expect(screen.getByText('If the league has not started yet, the season only starts when it has 6 teams.')).toBeTruthy();
    expect(screen.queryByTestId('private-share')).toBeNull();
  });

  it('a protected league asks for the password and sends it with type 0', async () => {
    const user = userEvent.setup();
    wrap();
    await search(user, 'amigos');
    await click(user, /Liga dos Cunhados/);
    await user.type(screen.getByLabelText('Team name'), 'Guest FC');
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByLabelText('League password'), 'pass1234');
    await click(user, 'Continue');
    await user.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Create team' }));
    await screen.findByRole('heading', { name: 'Team created' });
    expect(h.applyTeam).toHaveBeenCalledWith({ name: 'Guest FC', leagueId: 463502, leagueType: 0, password: 'pass1234' });
  });

  it('a refusal of the game stays inside the sheet', async () => {
    const user = userEvent.setup();
    h.applyTeam.mockResolvedValueOnce({ success: false, errorMessage: 'Wrong league password.' });
    wrap();
    await search(user, 'amigos');
    await click(user, /Amigos do Rovers/);
    await user.type(screen.getByLabelText('Team name'), 'Guest FC');
    await click(user, 'Continue');
    await user.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Create team' }));
    expect(await within(sheet() as HTMLElement).findByText(/The game said: Wrong league password\./)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Team created' })).toBeNull();
  });

  it('"no league found" is an empty state with a hint, not an error', async () => {
    const user = userEvent.setup();
    h.searchLeague.mockResolvedValue({ leagues: [], count: 0 });
    wrap();
    await search(user, 'nobody');
    const empty = await screen.findByTestId('no-league');
    expect(within(empty).getByText('I did not find any league.')).toBeTruthy();
    expect(within(empty).getByText(/Check the name or the ID with your friend/)).toBeTruthy();
    expect(screen.queryByTestId('search-error')).toBeNull();
    expect(screen.queryByTestId('league-list')).toBeNull();
  });

  it('a failing search shows the error and keeps the form', async () => {
    const user = userEvent.setup();
    h.searchLeague.mockRejectedValueOnce(new ApiError(429, 'daily limit reached for searchLeague (this client posts at most 60 per day)'));
    wrap();
    await search(user, 'amigos');
    expect((await screen.findByTestId('search-error')).textContent).toMatch(/daily limit reached for searchLeague/);
    expect(screen.getByLabelText('League name or ID')).toBeTruthy();
  });

  it('Search stays disabled for one character; nothing is sent', async () => {
    const user = userEvent.setup();
    wrap();
    await click(user, /Join a friend/);
    await user.type(screen.getByLabelText('League name or ID'), 'a');
    expect((screen.getByRole('button', { name: 'Search' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Write at least 2 characters/)).toBeTruthy();
    expect(h.searchLeague).not.toHaveBeenCalled();
  });

  it('Back from the team form returns to the results of the search', async () => {
    const user = userEvent.setup();
    wrap();
    await search(user, 'amigos');
    await click(user, /Amigos do Rovers/);
    await click(user, 'Back');
    expect(await screen.findByTestId('league-list')).toBeTruthy();
    expect((screen.getByLabelText('League name or ID') as HTMLInputElement).value).toBe('amigos');
  });
});

describe('team limit', () => {
  it('at 3 teams the flow is replaced by an explanation: no path to choose, no call', async () => {
    h.teams = [1, 2, 3].map((n) => ({ id: n, name: `Team ${n}`, leagueId: n }));
    wrap();
    expect(screen.getByRole('heading', { name: 'You already have the maximum number of teams' })).toBeTruthy();
    expect(screen.getByText(/An account holds at most 3 teams and you have 3/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Play now/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /private league/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Join a friend/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Go to Home' })).toBeTruthy();
    for (const f of writeApis()) expect(f).not.toHaveBeenCalled();
  });
  it('with 2 teams the flow still works and the sheet says "you have 2"', async () => {
    const user = userEvent.setup();
    h.teams = [1, 2].map((n) => ({ id: n, name: `Team ${n}`, leagueId: n }));
    wrap();
    expect(screen.getByText(/You have 2 of 3 teams/)).toBeTruthy();
    await click(user, /Play now/);
    await click(user, /Zupra League 71/);
    await user.type(screen.getByLabelText('Team name'), 'Third Team');
    await click(user, 'Continue');
    expect(within(sheet() as HTMLElement).getByText(/\(you have 2\)/)).toBeTruthy();
  });
});
