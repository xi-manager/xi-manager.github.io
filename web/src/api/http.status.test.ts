// The game answers `{success:true, errorMessage:"..."}` to a bid under the minimum (seen live: nothing was placed). That is a failure.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpApi } from './http';

const answer = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }));
afterEach(() => vi.unstubAllGlobals());

describe('success with an error message', () => {
  it('is reported as a failure, with the game text', async () => {
    vi.stubGlobal('fetch', answer({ success: true, errorMessage: 'Your bid is lower than the minimum bid 133 100 econ!', resultObjects: {}, errorCode: 0 }));
    const r = await httpApi.placeBid(30000001, 111800);
    expect(r.success).toBe(false);
    expect(r.errorMessage).toBe('Your bid is lower than the minimum bid 133 100 econ!');
  });
  it('a clean success stays a success (also with an empty message or an info message)', async () => {
    vi.stubGlobal('fetch', answer({ success: true, resultObjects: {}, errorCode: 0 }));
    expect((await httpApi.placeBid(1, 2)).success).toBe(true);
    vi.stubGlobal('fetch', answer({ success: true, errorMessage: '', infoMessage: '119300', resultObjects: {} }));
    expect((await httpApi.sellPlayer(1, 2)).success).toBe(true);
    vi.stubGlobal('fetch', answer({ success: true, errorMessage: null, resultObjects: {} }));
    expect((await httpApi.placeBid(1, 2)).success).toBe(true);
  });
  it('a real failure stays a failure', async () => {
    vi.stubGlobal('fetch', answer({ success: false, errorMessage: 'You have to bet on all matches!' }));
    expect((await httpApi.placeBid(1, 2)).success).toBe(false);
  });
});
