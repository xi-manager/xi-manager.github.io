// Direct mode swaps the app's transport; window.fetch is left alone.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installDirect } from './install';
import { resetTransport, transport } from '../api/transport';

class Mem { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }

afterEach(() => { resetTransport(); vi.restoreAllMocks(); });

describe('installDirect', () => {
  it('answers /api calls itself and never touches window.fetch', async () => {
    const before = window.fetch;
    const core = installDirect(new Mem());
    expect(window.fetch).toBe(before);
    const r = await transport('/api/gate/status');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ required: false, unlocked: true });
    const s = await transport('/api/session', { cache: 'no-store' });
    expect(await s.json()).toMatchObject({ authenticated: false });
    core.stopBackground();
  });
  it('turns a virtual 4xx into a normal Response with the JSON error', async () => {
    const core = installDirect(new Mem());
    const r = await transport('/api/x/resign', { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } });
    expect(r.status).toBe(401); // not signed in: nothing is sent to the game
    expect(await r.json()).toEqual({ error: 'not logged in' });
    core.stopBackground();
  });
  it('reset restores the browser fetch', async () => {
    const spy = vi.fn(async () => new Response('ok'));
    vi.stubGlobal('fetch', spy);
    installDirect(new Mem()).stopBackground();
    resetTransport();
    await transport('/api/session');
    expect(spy).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
