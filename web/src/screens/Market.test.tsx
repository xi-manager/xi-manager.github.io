// Market: bid / sell sheets must be usable one-handed and show server errors where the user can see them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import marketFixture from '../../fixtures/market.json';
import economyFixture from '../../fixtures/economy.json';
import squadFixture from '../../fixtures/squad.json';
import profileFixture from '../../fixtures/playerProfile.json';

const h = vi.hoisted(() => ({ placeBid: vi.fn(), sellPlayer: vi.fn(), profile: vi.fn() }));

vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  return {
    ...m,
    api: {
      economy: async () => structuredClone(economyFixture),
      bids: async () => ({}),
      transferList: async () => ({ ...structuredClone(marketFixture), hasMore: false }),
      squad: async () => structuredClone(squadFixture),
      playerProfile: (id: number) => h.profile(id),
      placeBid: h.placeBid,
      sellPlayer: h.sellPlayer,
    },
  };
});
vi.mock('../state/session', () => ({ useSession: () => ({ session: { authenticated: true, teams: [], activeTeamId: 1000001 } }) }));

import { I18nProvider } from '../i18n';
import { ToastProvider } from '../components/ui';
import { Market, quickAmounts } from './Market';

function renderMarket() {
  return render(
    <I18nProvider initial="en">
      <ToastProvider>
        <Market />
      </ToastProvider>
    </I18nProvider>,
  );
}
const sheet = () => document.querySelector('dialog.sheet[open]') as HTMLElement;

beforeEach(() => {
  h.placeBid.mockReset();
  h.sellPlayer.mockReset();
  h.profile.mockReset();
  h.profile.mockImplementation(async (id: number) => ({ ...structuredClone(profileFixture), playerId: id })); // sellable, value 152 900, range 40 000 .. 611 600
});
afterEach(cleanup);

describe('quickAmounts', () => {
  it('asking price, +5 %, +10 %, +25 % rounded up to 100, no duplicates', () => {
    expect(quickAmounts(56200)).toEqual([
      { value: 56200, pct: 0 },
      { value: 59100, pct: 5 },
      { value: 61900, pct: 10 },
      { value: 70300, pct: 25 },
    ]);
    // tiny prices collapse the steps instead of repeating a value
    expect(new Set(quickAmounts(100).map((o) => o.value)).size).toBe(quickAmounts(100).length);
  });
});

describe('Market on a phone', () => {
  it('tabs and position filter are real radio buttons', async () => {
    const { container } = renderMarket();
    await screen.findByRole('button', { name: /Mario Apanta/ });
    expect(container.querySelector('input[type="radio"]')).toBeNull();
    expect(screen.getByRole('radiogroup', { name: 'Market' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Position' })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'My players' }));
    expect(await screen.findAllByRole('button', { name: /List for sale: / })).not.toHaveLength(0);
  });

  it('bid sheet: asking price preset, quick amounts, primary action in the footer', async () => {
    renderMarket();
    fireEvent.click(await screen.findByRole('button', { name: /Mario Apanta/ }));
    const input = (await screen.findByLabelText('Bid amount')) as HTMLInputElement;
    expect(input.value).toBe('56200');
    const foot = sheet().querySelector('.sheet-foot') as HTMLElement;
    const place = within(foot).getByRole('button', { name: /Place bid/ }) as HTMLButtonElement;
    expect(place.disabled).toBe(false);

    fireEvent.click(within(sheet()).getByRole('button', { name: /^\+10%/ }));
    expect(input.value).toBe('61900');

    fireEvent.change(input, { target: { value: '100' } }); // below the asking price
    expect(place.disabled).toBe(true);
  });

  it('a rejected bid shows the server message verbatim INSIDE the sheet (the toast is behind a modal)', async () => {
    h.placeBid.mockResolvedValue({ success: false, errorMessage: 'The bid is lower than the current highest bid.' });
    renderMarket();
    fireEvent.click(await screen.findByRole('button', { name: /Mario Apanta/ }));
    await screen.findByLabelText('Bid amount');
    fireEvent.click(within(sheet()).getByRole('button', { name: /^\+10%/ }));
    fireEvent.click(within(sheet()).getByRole('button', { name: /Place bid/ }));
    await waitFor(() => expect(h.placeBid).toHaveBeenCalledWith(14274493, 61900));
    const inSheet = await within(sheet()).findByText('The bid is lower than the current highest bid.');
    expect(inSheet.closest('[role="alert"]')).not.toBeNull();
    expect(sheet()).toBeTruthy(); // still open, user can fix the amount
  });

  it('a successful bid closes the sheet and confirms', async () => {
    h.placeBid.mockResolvedValue({ success: true, resultObjects: {} });
    renderMarket();
    fireEvent.click(await screen.findByRole('button', { name: /Mario Apanta/ }));
    await screen.findByLabelText('Bid amount');
    fireEvent.click(within(sheet()).getByRole('button', { name: /Place bid/ }));
    expect(await screen.findByText('Bid placed.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByLabelText('Bid amount')).toBeNull());
    expect(h.placeBid).toHaveBeenCalledWith(14274493, 56200);
  });

  it('sell sheet: the server rule (e.g. 13 players) is shown inside the sheet', async () => {
    h.sellPlayer.mockResolvedValue({ success: false, errorMessage: 'You are not allowed to have less than 13 players in your squad!' });
    renderMarket();
    await screen.findByRole('button', { name: /Mario Apanta/ });
    fireEvent.click(screen.getByRole('radio', { name: 'My players' }));
    const sellButtons = await screen.findAllByRole('button', { name: /List for sale: / });
    fireEvent.click(sellButtons[0]);
    const input = (await screen.findByLabelText('Asking price')) as HTMLInputElement;
    const foot = sheet().querySelector('.sheet-foot') as HTMLElement;
    const submit = within(foot).getByRole('button', { name: 'List for sale' }) as HTMLButtonElement;
    await waitFor(() => expect(input.value).toBe('152900')); // default: the player's value, inside the allowed range
    expect(submit.disabled).toBe(false);
    fireEvent.change(input, { target: { value: '' } });
    expect(submit.disabled).toBe(true); // amount required
    fireEvent.change(input, { target: { value: '250000' } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(h.sellPlayer).toHaveBeenCalledWith(expect.any(Number), 250000));
    const msg = await within(sheet()).findByText('You are not allowed to have less than 13 players in your squad!');
    expect(msg.closest('[role="alert"]')).not.toBeNull();
  });

  it('sell sheet shows the allowed range and clamps the price into it (also what is sent)', async () => {
    h.sellPlayer.mockResolvedValue({ success: true, resultObjects: {} });
    renderMarket();
    await screen.findByRole('button', { name: /Mario Apanta/ });
    fireEvent.click(screen.getByRole('radio', { name: 'My players' }));
    fireEvent.click((await screen.findAllByRole('button', { name: /List for sale: / }))[0]);
    const input = (await screen.findByLabelText('Asking price')) as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe('152900'));
    expect(within(sheet()).getByTestId('sell-range').textContent).toBe('Allowed range: 40,000 to 611,600');
    fireEvent.change(input, { target: { value: '5' } });
    expect(within(sheet()).getByText('Outside the allowed range: 40,000 will be sent.')).toBeTruthy();
    fireEvent.blur(input);
    expect(input.value).toBe('40000'); // clamped on blur
    fireEvent.change(input, { target: { value: '9999999' } });
    fireEvent.click(within(sheet().querySelector('.sheet-foot') as HTMLElement).getByRole('button', { name: 'List for sale' }));
    await waitFor(() => expect(h.sellPlayer).toHaveBeenCalledWith(expect.any(Number), 611600)); // the maximum, not 9 999 999
  });

  it('an invalid range (min > max) warns and does not clamp; the server stays the authority', async () => {
    h.profile.mockImplementation(async (id: number) => ({ ...structuredClone(profileFixture), playerId: id, minSellPrice: 500000, maxSellPrice: 100000 }));
    h.sellPlayer.mockResolvedValue({ success: true, resultObjects: {} });
    renderMarket();
    await screen.findByRole('button', { name: /Mario Apanta/ });
    fireEvent.click(screen.getByRole('radio', { name: 'My players' }));
    fireEvent.click((await screen.findAllByRole('button', { name: /List for sale: / }))[0]);
    const input = (await screen.findByLabelText('Asking price')) as HTMLInputElement;
    expect(await within(sheet()).findByText('Invalid range, the game may refuse')).toBeTruthy();
    fireEvent.change(input, { target: { value: '300000' } });
    fireEvent.click(within(sheet().querySelector('.sheet-foot') as HTMLElement).getByRole('button', { name: 'List for sale' }));
    await waitFor(() => expect(h.sellPlayer).toHaveBeenCalledWith(expect.any(Number), 300000));
  });

  it('a player the game says is not sellable shows its own message verbatim and the sell button is disabled with the reason', async () => {
    h.profile.mockImplementation(async (id: number) => ({ ...structuredClone(profileFixture), playerId: id, transferStatus: { success: false, infoMessage: 'The player was bought recently and cannot be sold yet.', resultObjects: {}, errorCode: 0 } }));
    renderMarket();
    await screen.findByRole('button', { name: /Mario Apanta/ });
    fireEvent.click(screen.getByRole('radio', { name: 'My players' }));
    fireEvent.click((await screen.findAllByRole('button', { name: /List for sale: / }))[0]);
    expect(await within(sheet()).findByText('Not sellable right now')).toBeTruthy();
    expect(within(sheet()).getByText('The player was bought recently and cannot be sold yet.')).toBeTruthy();
    const submit = within(sheet().querySelector('.sheet-foot') as HTMLElement).getByRole('button', { name: 'List for sale' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(within(sheet()).getByText('Button disabled: the game does not allow selling this player right now.')).toBeTruthy();
    fireEvent.click(submit);
    expect(h.sellPlayer).not.toHaveBeenCalled();
  });

  it('if the profile cannot be read the owner may still try: the server decides', async () => {
    h.profile.mockRejectedValue(new Error('profile down'));
    h.sellPlayer.mockResolvedValue({ success: true, resultObjects: {} });
    renderMarket();
    await screen.findByRole('button', { name: /Mario Apanta/ });
    fireEvent.click(screen.getByRole('radio', { name: 'My players' }));
    fireEvent.click((await screen.findAllByRole('button', { name: /List for sale: / }))[0]);
    expect(await within(sheet()).findByText(/Could not read the player profile/)).toBeTruthy();
    fireEvent.change(await screen.findByLabelText('Asking price'), { target: { value: '75000' } });
    fireEvent.click(within(sheet().querySelector('.sheet-foot') as HTMLElement).getByRole('button', { name: 'List for sale' }));
    await waitFor(() => expect(h.sellPlayer).toHaveBeenCalledWith(expect.any(Number), 75000));
  });

  it('market rows and the bid sheet show special-skill icons with names for screen readers', async () => {
    renderMarket();
    await screen.findByRole('button', { name: /Mario Apanta/ });
    expect(document.querySelectorAll('.mcard svg.skillicon').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.mcard [role="img"][aria-label^="Special skills:"]').length).toBeGreaterThan(0);
  });
});
