// Escritório > Pessoal: trials (days left), the free option is the ONLY thing that can be hired, paid options are information.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import staffFx from '../../fixtures/staff.json';

const h = vi.hoisted(() => ({ list: null as unknown, profile: null as unknown, hire: vi.fn(), staffProfile: vi.fn(), buy: vi.fn(), paidOn: false }));

vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  return {
    ...m,
    api: {
      staffList: async () => structuredClone(h.list),
      staffProfile: (id: number) => h.staffProfile(id),
      hireStaff: h.hire,
      hireStaffPaid: h.buy,
      wallet: async () => ({ xcoins: 286, econ: 1000, paidActions: h.paidOn, paidForcedByServer: false, paidDailyCap: 20, spentToday: 0 }),
    },
  };
});

import { I18nProvider } from '../i18n';
import { ToastProvider } from '../components/ui';
import { Staff } from './Staff';
import { resetWallet } from '../state/wallet';

const wrap = () =>
  render(
    <I18nProvider initial="en">
      <ToastProvider>
        <Staff />
      </ToastProvider>
    </I18nProvider>,
  );
const cardOf = (title: string) => screen.getByRole('heading', { name: new RegExp(title) }).closest('section') as HTMLElement;
const sheet = () => document.querySelector('dialog.sheet[open]') as HTMLElement;

beforeEach(() => {
  resetWallet();
  h.paidOn = false;
  h.buy.mockReset();
  h.buy.mockResolvedValue({ success: true });
  h.list = structuredClone(staffFx.hired);
  h.profile = structuredClone(staffFx.profile);
  h.hire.mockReset();
  h.hire.mockResolvedValue({ success: true });
  h.staffProfile.mockReset();
  h.staffProfile.mockImplementation(async (id: number) => ({ ...(structuredClone(h.profile) as object), id, name: id === 2 ? 'Barbaros Tevetoglu' : 'Someone' }));
});
afterEach(cleanup);

describe('Staff with the three trials hired', () => {
  it('cards for Economist, Analyst and Team spy with name, valid date, days left and what each unlocks', async () => {
    wrap();
    const eco = await waitFor(() => cardOf('Economist'));
    expect(within(eco).getByText('Hired')).toBeTruthy();
    expect(within(eco).getByText('Nafiz Türk')).toBeTruthy();
    expect(within(eco).getByText('Valid until')).toBeTruthy();
    expect(within(eco).getByText('Time left')).toBeTruthy();
    expect(within(eco).getByText(/Unlocks form and economy data/)).toBeTruthy();
    expect(within(cardOf('Analyst')).getByText(/Unlocks team and league statistics/)).toBeTruthy();
    expect(within(cardOf('Team spy')).getByText(/opponent's last five games/)).toBeTruthy();
    // hired: nothing to hire, so the profile (prices) is not even requested
    expect(h.staffProfile).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /Hire/ })).toBeNull();
  });
});

describe('Staff not hired', () => {
  beforeEach(() => {
    h.list = structuredClone(staffFx.free);
  });

  it('the free option can be hired after a confirmation; the body is {id, name, period} of that option', async () => {
    wrap();
    const analyst = await waitFor(() => cardOf('Analyst'));
    const btn = await within(analyst).findByRole('button', { name: 'Hire free period (12 days)' });
    fireEvent.click(btn);
    expect(within(sheet()).getByText('Period of 12 days, cost 0. It spends nothing.')).toBeTruthy();
    expect(h.hire).not.toHaveBeenCalled(); // nothing yet: the owner has to confirm
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(h.hire).toHaveBeenCalledTimes(1));
    expect(h.hire).toHaveBeenCalledWith({ id: 2, name: 'Barbaros Tevetoglu', period: 12 });
  });

  it('paid options are shown as information only (days and X-Coins) and never as an action', async () => {
    wrap();
    const analyst = await waitFor(() => cardOf('Analyst'));
    expect(await within(analyst).findByText('30 days: 40 X-Coins')).toBeTruthy();
    expect(within(analyst).getByText('90 days: 100 X-Coins')).toBeTruthy();
    // the only hire button is the free one
    expect(within(analyst).getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByText(/balance|saldo/i)).toBeNull(); // the X-Coin balance is never shown
  });

  it('when the game lists ONLY paid options there is no hire button and no call can be made', async () => {
    h.profile = { id: 2, name: 'Barbaros Tevetoglu', prices: [{ period: 30, cost: 40 }, { period: 90, cost: 100 }] };
    wrap();
    const analyst = await waitFor(() => cardOf('Analyst'));
    expect(await within(analyst).findByText('The game lists no free option right now.')).toBeTruthy();
    expect(within(analyst).queryByRole('button')).toBeNull();
    expect(h.hire).not.toHaveBeenCalled();
  });

  it('an option whose cost is unknown is never treated as free', async () => {
    h.profile = { id: 2, name: 'Barbaros Tevetoglu', prices: [{ period: 12 }] };
    wrap();
    const analyst = await waitFor(() => cardOf('Analyst'));
    expect(await within(analyst).findByText('12 days: the game gives no price')).toBeTruthy();
    expect(within(analyst).queryByRole('button')).toBeNull();
  });

  it('a refusal of the server is shown verbatim inside the confirmation sheet', async () => {
    h.hire.mockResolvedValue({ success: false, errorMessage: 'You already have this staff member.' });
    wrap();
    const analyst = await waitFor(() => cardOf('Analyst'));
    fireEvent.click(await within(analyst).findByRole('button', { name: 'Hire free period (12 days)' }));
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Confirm' }));
    const msg = await within(sheet()).findByText('You already have this staff member.');
    expect(msg.closest('.notice')).not.toBeNull();
  });
});

describe('paid staff (X-Coins, opt-in)', () => {
  const realProfile = (id: number) => ({ id, name: 'Nafiz Türk', type: 1, title: 'Economist', hired: true, prices: [{ cost: 9, duration: 14 }] }); // the real shape: duration, not period

  it('with the paid switch OFF there is no buy button, and nothing extra is requested for a hired member', async () => {
    wrap();
    const eco = await waitFor(() => cardOf('Economist'));
    expect(within(eco).queryByRole('button', { name: /Buy more days/ })).toBeNull();
    expect(h.staffProfile).not.toHaveBeenCalled();
    expect(h.buy).not.toHaveBeenCalled();
  });

  it('switch ON: the options load only when opened; the price goes through the spend sheet and nothing is bought before the confirm', async () => {
    h.paidOn = true;
    h.staffProfile.mockImplementation(async (id: number) => realProfile(id));
    wrap();
    const eco = await waitFor(() => cardOf('Economist'));
    const open = await within(eco).findByRole('button', { name: /Buy more days/ });
    expect(h.staffProfile).not.toHaveBeenCalled(); // not before the owner asks
    fireEvent.click(open);
    const opt = await within(eco).findByRole('button', { name: 'Buy 14 days for 9 X-Coins' });
    expect(h.staffProfile).toHaveBeenCalledTimes(1);
    fireEvent.click(opt);
    expect(h.buy).not.toHaveBeenCalled(); // only the confirmation sheet so far
    expect(await within(sheet()).findByTestId('spend-price')).toBeTruthy();
    expect(within(sheet()).getByText(/14 days of Economist/)).toBeTruthy();
    fireEvent.click(within(sheet()).getByRole('button', { name: /Spend 9 X-Coins/ }));
    await waitFor(() => expect(h.buy).toHaveBeenCalledTimes(1));
    expect(h.buy).toHaveBeenCalledWith({ id: 1, period: 14 }, 9);
  });
});
