// A 401 that comes from the GAME (e.g. leagueAdmin of a league where the owner is not the admin) must not log the owner out;
// only the BFF's own 401 ("not logged in") does. Owner report 2026-12-29: opening the account page ended the session.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpApi, isGame401, onUnauthorized } from './http';

const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

afterEach(() => vi.unstubAllGlobals());

describe('isGame401', () => {
  it('only the game shape {Message} counts as a game answer', () => {
    expect(isGame401({ Message: 'An error has occurred.' })).toBe(true);
    expect(isGame401({ error: 'not logged in' })).toBe(false);
    expect(isGame401({ error: 'x', Message: 'y' })).toBe(false);
    expect(isGame401(undefined)).toBe(false);
  });
});

describe('401 handling', () => {
  it('a game 401 (leagueAdmin) throws a normal ApiError and does NOT notify the session', async () => {
    vi.stubGlobal('fetch', answer(401, { Message: 'An error has occurred.' }));
    const seen = vi.fn();
    const off = onUnauthorized(seen);
    await expect(httpApi.leagueAdmin(0)).rejects.toMatchObject({ status: 401 });
    expect(seen).not.toHaveBeenCalled();
    off();
  });
  it('the BFF 401 (not logged in) still notifies the session', async () => {
    vi.stubGlobal('fetch', answer(401, { error: 'not logged in' }));
    const seen = vi.fn();
    const off = onUnauthorized(seen);
    await expect(httpApi.squad()).rejects.toMatchObject({ status: 401 });
    expect(seen).toHaveBeenCalledTimes(1);
    off();
  });
});
