// The freshness line (version, loaded at, updated at) lives ONLY in the footer of the shell, once, on every screen; the page bar has no "updated at".
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('shell footer', () => {
  it('shows the version line once, with the updated-at, and the page bar has no second copy', async () => {
    vi.stubEnv('VITE_MOCK', '1');
    vi.resetModules();
    const apiMod = await import('../api');
    await apiMod.api.login('demo', 'demo');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { default: App } = await import('../App');
    const { container } = render(<App />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    const lines = screen.getAllByTestId('build-line');
    expect(lines).toHaveLength(1);
    expect(lines[0].textContent).toMatch(/^v\d{4}-\d{2}-\d{2}\.\d+ · .+ \d{2}:\d{2}:\d{2} · (.+ \d{2}:\d{2}|.+…)$/);
    expect(container.querySelector('.pagebar .updated')).toBeNull();
  }, 30_000);
});
