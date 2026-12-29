// Home "Next match": the opponent's crest and name ARE the link to his page; there is no separate "See opponent" button.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  window.history.pushState({}, '', '/');
});

async function openHome() {
  localStorage.setItem('xi-manager.lang', 'en');
  vi.stubEnv('VITE_MOCK', '1');
  vi.resetModules();
  window.history.pushState({}, '', '/');
  const apiMod = await import('../api');
  await apiMod.api.login('demo', 'demo');
  const { default: App } = await import('../App');
  render(<App />);
}

describe('Home slimmed down (BRIEF 15 / IA3, IA4)', () => {
  it('no team list card, no developer paragraphs in the next-match card; quick actions are not the bottom tabs', async () => {
    await openHome();
    const { translate } = await import('../i18n');
    const card = (await screen.findByRole('heading', { name: translate('en', 'nextMatch') }, { timeout: 15000 })).closest('section') as HTMLElement;
    await within(card).findAllByRole('link', { name: /^See opponent: / });
    expect(screen.queryByRole('heading', { name: translate('en', 'yourTeams') })).toBeNull(); // the top bar switches teams; the list lives in Account
    expect(within(card).queryByText(translate('en', 'serverPlays'))).toBeNull();
    expect(within(card).queryByText(translate('en', 'checkingResults'))).toBeNull();
    const quick = document.querySelector('nav.actions3') as HTMLElement;
    expect([...quick.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/squad/tactics', '/squad/subs', '/opponent']);
  }, 30_000);
});

describe('Home next match', () => {
  it('only the opponent is a link, to /opponent/<id>, and there is no extra button', async () => {
    await openHome();
    const card = (await screen.findByRole('heading', { name: 'Next match' }, { timeout: 15000 })).closest('section') as HTMLElement;
    const links = await within(card).findAllByRole('link', { name: /^See opponent: / });
    expect(links).toHaveLength(1); // my own side is not a link
    expect(links[0].getAttribute('href')).toMatch(/^\/opponent\/\d+$/);
    expect(links[0].querySelector('svg.crest')).toBeTruthy(); // the crest is inside the link
    expect(within(card).queryByRole('link', { name: 'See opponent' })).toBeNull();
    expect(within(card).queryByRole('button', { name: /See opponent/ })).toBeNull();
    // "Ready for the match?": four lines, each a link to the screen where it is fixed
    const ready = within(card).getByTestId('ready-card');
    expect(within(ready).getByRole('heading', { name: 'Ready for the match?' })).toBeTruthy();
    const hrefs = within(ready).getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs.slice(0, 3)).toEqual(['/squad', '/squad/tactics', '/squad/subs']);
    expect(hrefs[3]).toMatch(/^\/opponent\/\d+$/);
    expect(within(ready).getByText('You have not looked at the opponent yet')).toBeTruthy();
  }, 30_000);
});
