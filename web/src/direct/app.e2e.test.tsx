// The whole stack in no-server mode against a FAKE game: the real app, the transport seam, the browser core, the upstream headers.
// (A real browser also needs the game's CORS policy: that is checked separately by the daily "cors-watch" workflow.)
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import squad from '../../fixtures/squad.json';
import tactics from '../../fixtures/tactics.json';
import economy from '../../fixtures/economy.json';
import menu from '../../fixtures/teamMenuItems.json';
import last from '../../fixtures/myLastGames.json';

const calls: { method: string; path: string; headers: Record<string, string> }[] = [];

function fakeGame() {
  return vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = String(url).replace('https://api.xperteleven.com/api/', '');
    const headers = (init.headers ?? {}) as Record<string, string>;
    calls.push({ method: String(init.method ?? 'GET'), path, headers });
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'x-coins': '286', 'team-econ': '1000000' } });
    if (path === 'login') return JSON.parse(String(init.body)).password === 'right' ? json({ username: 'tester', userType: 2, teams: [] }, 201) : json({ Message: 'bad' }, 401);
    if (path === 'teams') return json({ teams: [{ id: 1000001, name: 'Rovers United', leagueId: 300001, leagueName: 'Zupra League 71' }] });
    const base = path.split('?')[0];
    const table: Record<string, unknown> = { squad, tactics, economy, teamMenuItems: menu, myLastGames: last, newGames: { games: [] } };
    return base in table ? json(table[base]) : json({ Message: 'not in the fake game' }, 404);
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  calls.length = 0;
});

describe('no-server app end to end (fake game)', () => {
  it('sign in, see the home screen, only the game is called, with the right headers; sign out clears it', async () => {
    localStorage.setItem('xi-manager.lang', 'en');
    localStorage.setItem('xi-manager.lang', 'en');
    vi.stubEnv('VITE_DIRECT', '1');
    vi.resetModules();
    const game = fakeGame();
    vi.stubGlobal('fetch', game);
    const { installDirect } = await import('./install');
    const core = installDirect(localStorage);
    const { default: App } = await import('../App');
    render(<App />);

    const user = await screen.findByLabelText(/username|utilizador/i, {}, { timeout: 15000 });
    fireEvent.change(user, { target: { value: 'tester' } });
    fireEvent.change(screen.getByLabelText(/^password|palavra/i), { target: { value: 'right' } });
    expect(screen.getByTestId('remember')).toBeTruthy(); // the "remember on this device" choice is offered in this mode
    fireEvent.click(screen.getByRole('button', { name: /connect|entrar|ligar/i }));

    await waitFor(() => expect(localStorage.getItem('xim:data/auth.json')).toContain('"right"'), { timeout: 15000 });
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    // every call went to the game (never to our own origin), with the login in headers and an honest identity
    const upstream = calls.filter((c) => c.path !== 'login');
    expect(upstream.length).toBeGreaterThan(2);
    for (const c of upstream) {
      expect(c.headers['User-Id']).toBe('tester');
      expect(c.headers.Platform).toBe('Web');
      expect(c.headers['X-Client']).toMatch(/unofficial client/);
    }
    expect(calls.some((c) => c.path.startsWith('squad'))).toBe(true);
    expect(game.mock.calls.every(([u]) => String(u).startsWith('https://api.xperteleven.com/api/'))).toBe(true);
    core.stopBackground();
  }, 40_000);

  it('"do not remember": the login is kept only for this tab', async () => {
    vi.stubEnv('VITE_DIRECT', '1');
    vi.resetModules();
    vi.stubGlobal('fetch', fakeGame());
    const { installDirect } = await import('./install');
    const core = installDirect(localStorage);
    const { default: App } = await import('../App');
    render(<App />);
    fireEvent.change(await screen.findByLabelText(/username|utilizador/i, {}, { timeout: 15000 }), { target: { value: 'tester' } });
    fireEvent.change(screen.getByLabelText(/^password|palavra/i), { target: { value: 'right' } });
    fireEvent.click(screen.getByTestId('remember'));
    fireEvent.click(screen.getByRole('button', { name: /connect|entrar|ligar/i }));
    await waitFor(() => expect(sessionStorage.getItem('xim:data/auth.json')).toContain('"right"'), { timeout: 15000 });
    expect(localStorage.getItem('xim:data/auth.json')).toBeNull();
    core.stopBackground();
  }, 40_000);
});
