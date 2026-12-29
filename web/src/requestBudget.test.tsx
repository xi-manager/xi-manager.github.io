// Regression guard: the signed-in app must not hammer the server. Opens the whole app (mock API), lets 2 minutes of
// fake time pass and counts API calls per method. A request loop would show up as hundreds of calls.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('request budget', () => {
  it('the home screen makes a bounded number of API calls in 2 minutes', async () => {
    vi.stubEnv('VITE_MOCK', '1');
    vi.resetModules();
    const apiMod = await import('./api');
    await apiMod.api.login('demo', 'demo'); // the mock starts logged out
    const calls: Record<string, number> = {};
    const target = apiMod.api as unknown as Record<string, unknown>;
    for (const k of Object.keys(target)) {
      const orig = target[k];
      if (typeof orig === 'function') {
        target[k] = (...a: unknown[]) => {
          calls[k] = (calls[k] ?? 0) + 1;
          return (orig as (...x: unknown[]) => unknown).apply(apiMod.api, a);
        };
      }
    }
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { default: App } = await import('./App');
    render(<App />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    const total = Object.values(calls).reduce((a, b) => a + b, 0);
    // eslint-disable-next-line no-console
    console.log('API CALLS in 2 min:', total, JSON.stringify(calls));
    expect(total).toBeLessThan(120);
  }, 30_000); // boots the whole app: about 5.5 s on the Raspberry Pi, over the 5 s default (the assertion is about calls, not time)
});
