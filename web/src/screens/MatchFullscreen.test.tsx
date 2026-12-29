// Full-screen match (phone / PC / iPad): the overlay always works; the browser's Fullscreen API is used when it exists; Esc and the button leave.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const GAME = 20000001; // the mock's one report

async function openMatch() {
  vi.stubEnv('VITE_MOCK', '1');
  vi.resetModules();
  window.history.pushState({}, '', `/match/${GAME}`);
  const apiMod = await import('../api');
  await apiMod.api.login('demo', 'demo');
  const { default: App } = await import('../App');
  render(<App />);
  return screen.findByRole('button', { name: 'Full screen' }, { timeout: 15000 });
}

const root = () => document.querySelector('.replay') as HTMLElement;

beforeEach(() => {
  localStorage.setItem('xi-manager.lang', 'en');
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  document.documentElement.classList.remove('immersive-on');
  delete (document.documentElement as unknown as { requestFullscreen?: unknown }).requestFullscreen;
  window.history.pushState({}, '', '/');
});

describe('full-screen match', () => {
  it('the button covers the shell (iPhone-style: no Fullscreen API) and Esc or the button leave it', async () => {
    const btn = await openMatch();
    expect(root().className).not.toContain('immersive');
    fireEvent.click(btn);
    expect(root().className).toContain('immersive');
    expect(document.documentElement.classList.contains('immersive-on')).toBe(true);
    expect(screen.getByRole('button', { name: 'Exit full screen' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(root().className).not.toContain('immersive'));
    expect(document.documentElement.classList.contains('immersive-on')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Exit full screen' }));
    expect(root().className).not.toContain('immersive');
  }, 30_000);

  it('where the browser has the Fullscreen API it is asked for, and leaving it by the browser gesture leaves the overlay', async () => {
    const req = vi.fn(async () => {
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => document.documentElement });
    });
    (document.documentElement as unknown as { requestFullscreen: unknown }).requestFullscreen = req;
    const btn = await openMatch();
    await act(async () => {
      fireEvent.click(btn);
    });
    expect(req).toHaveBeenCalledTimes(1);
    expect(root().className).toContain('immersive');
    // the browser's own way out (Esc / swipe): fullscreenElement goes away and the event fires
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => null });
    await act(async () => {
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    expect(root().className).not.toContain('immersive');
  }, 30_000);

  it('a refused request (iPhone, a policy) keeps the overlay', async () => {
    (document.documentElement as unknown as { requestFullscreen: unknown }).requestFullscreen = vi.fn(async () => {
      throw new Error('denied');
    });
    const btn = await openMatch();
    await act(async () => {
      fireEvent.click(btn);
    });
    expect(root().className).toContain('immersive');
  }, 30_000);
});
