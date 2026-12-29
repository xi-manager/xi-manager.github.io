// Round 6e flows: wallet and the paid switch, "Confirmar gasto", press writing, tactics reports, evaluation, renaming, shield / kit editor.
// Every confirm flow: nothing is sent before the confirmation; the exact body / header is checked; 428 re-prompts; 429 shows its message.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactElement } from 'react';
import type { CanvasOptions, PlayerProfile, WalletInfo } from '../api';

const h = vi.hoisted(() => ({
  wallet: null as unknown as WalletInfo,
  walletCalls: 0,
  paidSettings: vi.fn(),
  press: null as unknown,
  pressWrite: vi.fn(),
  pressComment: vi.fn(),
  kudos: vi.fn(),
  economy: { funds: 1_000_000, balance: 1_000_000, bids: 0, events: [] as unknown[] },
  buyTacticsReport: vi.fn(),
  transfer: vi.fn(),
  evaluate: vi.fn(),
  changePlayerName: vi.fn(),
  canvasOptions: vi.fn(),
  canvasSave: vi.fn(),
}));

vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  return {
    ...m,
    api: {
      wallet: async () => {
        h.walletCalls++;
        return structuredClone(h.wallet);
      },
      paidSettings: (b: unknown) => h.paidSettings(b),
      pressList: async () => structuredClone(h.press),
      pressWrite: (b: unknown) => h.pressWrite(b),
      pressComment: (b: unknown) => h.pressComment(b),
      kudos: (id: unknown) => h.kudos(id),
      economy: async () => structuredClone(h.economy),
      buyTacticsReport: (id: unknown) => h.buyTacticsReport(id),
      transfer: (id: unknown) => h.transfer(id),
      evaluate: (id: unknown) => h.evaluate(id),
      changePlayerName: (b: unknown, s: unknown) => h.changePlayerName(b, s),
      canvasOptions: (t: unknown) => h.canvasOptions(t),
      canvasSave: (b: unknown, s: unknown) => h.canvasSave(b, s),
    },
  };
});
vi.mock('../state/session', () => ({ useSession: () => ({ session: { authenticated: true, teams: [], activeTeamId: 1000001 } }) }));

import { ApiError } from '../api';
import { I18nProvider } from '../i18n';
import { resetWallet } from '../state/wallet';
import { SpendSheet } from '../components/SpendSheet';
import { WalletCard } from '../components/WalletCard';
import { RenamePlayer } from '../components/RenamePlayer';
import { EvaluatePanel } from '../components/EvaluatePanel';
import { BuyReportSheet, ReportSummaryView, ReportTable } from '../components/TacticsReports';
import { parseGameReports, summarizeReports } from '../domain/tacticsReport';
import { Press } from './Press';
import { Identity } from './Identity';

const wrap = (ui: ReactElement) =>
  render(
    <I18nProvider initial="en">
      <MemoryRouter>{ui}</MemoryRouter>
    </I18nProvider>,
  );
const dialogs = () => screen.getAllByRole('dialog');
const topDialog = () => dialogs()[dialogs().length - 1];
/** the spend sheet shows "before -> after" only once the wallet has been read */
const walletReady = () => waitFor(() => expect(screen.getByTestId('spend-balance').textContent).toContain('→'));
const reportFundsReady = () => waitFor(() => expect(screen.getByTestId('tq-funds').textContent).toContain('→'));

const wallet = (over: Partial<WalletInfo> = {}): WalletInfo => ({ xcoins: 300, econ: 1_000_000, paidActions: true, paidDailyCap: 20, spentToday: 0, paidForcedByServer: false, ...over });

beforeEach(() => {
  resetWallet();
  h.wallet = wallet();
  h.walletCalls = 0;
  h.economy = { funds: 1_000_000, balance: 1_000_000, bids: 0, events: [] };
  for (const f of [h.paidSettings, h.pressWrite, h.pressComment, h.kudos, h.buyTacticsReport, h.transfer, h.evaluate, h.changePlayerName, h.canvasOptions, h.canvasSave]) f.mockReset();
  h.press = {
    press: [
      {
        newsId: 5,
        newsDate: '2026-12-28T10:00:00+01:00',
        team: { id: 9, name: 'Harbor Town', manager: { name: { fullName: 'Some Manager' } } },
        title: 'My title',
        content: 'Body text of the article',
        numberOfComments: 0,
        comments: [],
        kudosCount: 2,
        kudosAvailable: true,
        official: false,
      },
    ],
    bonusStatus: { resultObjects: { DATE: '2099-01-01T08:00:00+01:00' } },
  };
});
afterEach(cleanup);

/* ------------------------------ spend sheet ------------------------------ */

describe('Confirmar gasto', () => {
  const open = (onSpend: (p: number) => Promise<{ success: boolean; errorMessage?: string }>, onDone = vi.fn()) => {
    wrap(<SpendSheet open onClose={() => undefined} what="Change the name of A to B." price={5} onSpend={onSpend} onDone={onDone} />);
    return onDone;
  };

  it('shows what it buys, the exact price, balance before -> after and the daily cap left; cancel is the first button', async () => {
    open(vi.fn());
    await walletReady();
    expect(screen.getByTestId('spend-balance').textContent).toBe('300 → 295 X-Coins');
    expect(screen.getByTestId('spend-price').textContent).toBe('5 X-Coins');
    expect(screen.getByTestId('spend-cap').textContent).toBe('20 of 20 X-Coins');
    expect(screen.getByText('Change the name of A to B.')).toBeTruthy();
    const buttons = within(topDialog()).getAllByRole('button');
    const names = buttons.map((b) => b.textContent);
    expect(names.indexOf('Cancel')).toBeLessThan(names.indexOf('Spend 5 X-Coins'));
    expect(screen.queryByRole('checkbox')).toBeNull(); // a single button, no checkbox
  });

  it('a spend passes the exact price to the call, refreshes the wallet and reports what was spent', async () => {
    const onSpend = vi.fn().mockResolvedValue({ success: true });
    const onDone = open(onSpend);
    await walletReady();
    const callsBefore = h.walletCalls;
    h.wallet = wallet({ xcoins: 295, spentToday: 5 });
    fireEvent.click(screen.getByRole('button', { name: 'Spend 5 X-Coins' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(5));
    expect(onSpend).toHaveBeenCalledTimes(1);
    expect(onSpend).toHaveBeenCalledWith(5);
    expect(h.walletCalls).toBeGreaterThan(callsBefore); // wallet refreshed after the paid action
  });

  it('a 428 re-opens the sheet with the real price and sends nothing more until it is confirmed again', async () => {
    const onSpend = vi.fn().mockRejectedValueOnce(new ApiError(428, 'confirmation required', { error: 'confirmation required', price: 8, xcoins: 300 })).mockResolvedValueOnce({ success: true });
    const onDone = open(onSpend);
    await walletReady();
    fireEvent.click(screen.getByRole('button', { name: 'Spend 5 X-Coins' }));
    expect(await screen.findByText('The price changed: it is now 8 X-Coins. Confirm again.')).toBeTruthy();
    expect(screen.getByTestId('spend-price').textContent).toBe('8 X-Coins');
    expect(screen.getByTestId('spend-balance').textContent).toBe('300 → 292 X-Coins');
    expect(onSpend).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Spend 8 X-Coins' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(8));
    expect(onSpend).toHaveBeenNthCalledWith(2, 8);
  });

  it('a refusal (403 / 429) is shown verbatim and nothing is reported as spent', async () => {
    const onSpend = vi.fn().mockRejectedValue(new ApiError(429, 'daily X-Coin cap reached (18/20)'));
    const onDone = open(onSpend);
    await walletReady();
    fireEvent.click(screen.getByRole('button', { name: 'Spend 5 X-Coins' }));
    expect(await screen.findByText('daily X-Coin cap reached (18/20)')).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('is disabled with the reason when paid actions are off, the balance is too small or the cap would be passed', async () => {
    h.wallet = wallet({ paidActions: false });
    open(vi.fn());
    await screen.findByText('Paid features are off.');
    expect((screen.getByRole('button', { name: 'Spend 5 X-Coins' }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    resetWallet();
    h.wallet = wallet({ xcoins: 3 });
    open(vi.fn());
    await screen.findByText('You do not have enough X-Coins.');
    expect((screen.getByRole('button', { name: 'Spend 5 X-Coins' }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    resetWallet();
    h.wallet = wallet({ spentToday: 18 });
    open(vi.fn());
    await screen.findByText('This spend would pass the daily limit.');
    expect((screen.getByRole('button', { name: 'Spend 5 X-Coins' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

/* -------------------------------- wallet -------------------------------- */

describe('Conta: carteira e interruptor das funções pagas', () => {
  it('shows X-Coins, game money and "off"; no buy button and no store link', async () => {
    h.wallet = wallet({ paidActions: false });
    wrap(<WalletCard />);
    expect((await screen.findByTestId('wallet-xcoins')).textContent).toBe('300 X-Coins');
    expect(screen.getByTestId('wallet-econ').textContent).toBe('1,000,000');
    expect(screen.getByTestId('wallet-paid').textContent).toBe('Paid features: off');
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button', { name: /buy|comprar|shop|loja/i })).toBeNull();
    expect(screen.getByText('Information only: X-Coins cannot be bought in this app.')).toBeTruthy();
  });

  it('turning ON opens the plain warning with the daily cap; one confirm button sends the acknowledgement', async () => {
    h.wallet = wallet({ paidActions: false });
    h.paidSettings.mockImplementation(async (b: { enabled: boolean; dailyCap?: number }) => {
      h.wallet = wallet({ paidActions: b.enabled, paidDailyCap: b.dailyCap ?? 20 });
      return { paidActions: b.enabled, paidForcedByServer: false, paidDailyCap: b.dailyCap ?? 20 };
    });
    wrap(<WalletCard />);
    const sw = await screen.findByRole('switch', { name: /Paid features/ });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sw);
    expect(h.paidSettings).not.toHaveBeenCalled(); // nothing before the confirmation
    const dlg = topDialog();
    expect(within(dlg).getByText(/can have real-money value/)).toBeTruthy();
    expect(within(dlg).getByText(/Buying X-Coins is not possible in this app/)).toBeTruthy();
    const cap = within(dlg).getByLabelText(/Daily limit/) as HTMLInputElement;
    expect(cap.value).toBe('20');
    fireEvent.change(cap, { target: { value: '0' } });
    expect((within(dlg).getByRole('button', { name: 'Turn on paid features' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(cap, { target: { value: '30' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Turn on paid features' }));
    await waitFor(() => expect(h.paidSettings).toHaveBeenCalledWith({ enabled: true, acknowledge: 'X-COINS-CAN-HAVE-REAL-MONEY-VALUE', dailyCap: 30 }));
    await waitFor(() => expect(screen.getByTestId('wallet-paid').textContent).toBe('Paid features: on (daily limit 30 X-Coins)'));
    expect(screen.getByText('Spent today: 0 X-Coins · 30 left until the limit.')).toBeTruthy();
  });

  it('turning OFF needs no sheet and sends only {enabled:false}', async () => {
    h.paidSettings.mockImplementation(async () => {
      h.wallet = wallet({ paidActions: false });
      return { paidActions: false, paidForcedByServer: false, paidDailyCap: 20 };
    });
    wrap(<WalletCard />);
    fireEvent.click(await screen.findByRole('switch', { name: /Paid features/ }));
    await waitFor(() => expect(h.paidSettings).toHaveBeenCalledWith({ enabled: false }));
    await waitFor(() => expect(screen.getByTestId('wallet-paid').textContent).toBe('Paid features: off'));
  });

  it('forced ON by the server: the switch is read only', async () => {
    h.wallet = wallet({ paidForcedByServer: true });
    wrap(<WalletCard />);
    await screen.findByTestId('wallet-paid');
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByText(/paid features are always on/)).toBeTruthy();
  });
});

/* ---------------------------------- press ---------------------------------- */

describe('Imprensa: escrever, comentar, gostos', () => {
  it('the article: bonus counter, the next bonus date, a confirmation sheet first, the exact body, the credited amount', async () => {
    h.pressWrite.mockResolvedValue({ success: true, resultObjects: { econ: 200000 } });
    wrap(<Press />);
    await screen.findByRole('button', { name: 'Read article: My title' });
    expect(screen.getByTestId('bonus-date').textContent).toMatch(/^Next bonus possible from /);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Hello league' } });
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'a'.repeat(100) } });
    expect(screen.getByTestId('bonus-counter').textContent).toBe('100/250 characters for the bonus');
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'a'.repeat(250) } });
    expect(screen.getByTestId('bonus-counter').textContent).toBe('250 characters: enough for the bonus');
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(h.pressWrite).not.toHaveBeenCalled(); // the confirmation sheet comes first
    const dlg = topDialog();
    expect(within(dlg).getByText('This is visible to the league.')).toBeTruthy();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(h.pressWrite).toHaveBeenCalledWith({ title: 'Hello league', content: 'a'.repeat(250) }));
    expect(await screen.findByText('Article published. Bonus credited: 200,000.')).toBeTruthy();
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe(''); // the composer is cleared
  });

  it('cancelling the confirmation sends nothing; an empty article cannot be sent', async () => {
    wrap(<Press />);
    await screen.findByRole('button', { name: 'Read article: My title' });
    expect((screen.getByRole('button', { name: 'Publish' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'T' } });
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'Some text' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    fireEvent.click(within(topDialog()).getByRole('button', { name: 'Cancel' }));
    expect(h.pressWrite).not.toHaveBeenCalled();
  });

  it('the daily limit (429) shows the server message inside the confirmation sheet, which stays open', async () => {
    h.pressWrite.mockRejectedValue(new ApiError(429, 'daily limit reached for press (this client posts at most 1 per day)'));
    wrap(<Press />);
    await screen.findByRole('button', { name: 'Read article: My title' });
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'T' } });
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'Some text' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    fireEvent.click(within(topDialog()).getByRole('button', { name: 'Publish' }));
    expect(await within(topDialog()).findByText('daily limit reached for press (this client posts at most 1 per day)')).toBeTruthy();
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('T'); // nothing lost
  });

  it('a comment: counter, confirmation, body {pressId, text}', async () => {
    h.pressComment.mockResolvedValue({ success: true });
    wrap(<Press />);
    fireEvent.click(await screen.findByRole('button', { name: 'Read article: My title' }));
    const article = topDialog();
    const box = within(article).getByLabelText('Your comment (up to 500 characters)') as HTMLTextAreaElement;
    expect((within(article).getByRole('button', { name: 'Comment' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(box, { target: { value: ' Nice read ' } });
    expect(within(article).getByText('9/500')).toBeTruthy();
    fireEvent.click(within(article).getByRole('button', { name: 'Comment' }));
    expect(h.pressComment).not.toHaveBeenCalled();
    const confirm = topDialog();
    expect(within(confirm).getByText('This is visible to the league.')).toBeTruthy();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Comment' }));
    await waitFor(() => expect(h.pressComment).toHaveBeenCalledWith({ pressId: 5, text: 'Nice read' }));
  });

  it('kudos: ONE tap sends the bare article id (no confirmation sheet); the answer is also written inside the article sheet', async () => {
    h.kudos.mockResolvedValue({ success: true });
    wrap(<Press />);
    fireEvent.click(await screen.findByRole('button', { name: 'Read article: My title' }));
    expect(dialogs()).toHaveLength(1);
    fireEvent.click(within(topDialog()).getByRole('button', { name: 'Give kudos' }));
    await waitFor(() => expect(h.kudos).toHaveBeenCalledWith(5));
    expect(h.kudos).toHaveBeenCalledTimes(1);
    expect(typeof h.kudos.mock.calls[0][0]).toBe('number');
    expect(dialogs()).toHaveLength(1); // no second (confirmation) sheet
    expect((await within(topDialog()).findByTestId('kudos-msg')).getAttribute('role')).toBe('status');
  });

  it('kudos refused by the server (429): the message stays visible inside the article sheet', async () => {
    h.kudos.mockRejectedValue(new ApiError(429, 'daily limit reached for kudos'));
    wrap(<Press />);
    fireEvent.click(await screen.findByRole('button', { name: 'Read article: My title' }));
    fireEvent.click(within(topDialog()).getByRole('button', { name: 'Give kudos' }));
    const msg = await within(topDialog()).findByTestId('kudos-msg');
    expect(msg.textContent).toBe('daily limit reached for kudos');
    expect(msg.getAttribute('role')).toBe('alert');
  });
});

/* ------------------------------ tactics reports ------------------------------ */

describe('Relatório táctico do adversário', () => {
  const answer = {
    homeTacticsReport: { formation: 343, playStyle: 4, aggression: 1, offence: 1, defence: 1, pressure: true, longball: false, offsideTrap: false, cheat: false },
    awayTacticsReport: { formation: 442, playStyle: 3, aggression: 2, offence: 1, defence: 2, pressure: false, longball: true, offsideTrap: true, cheat: true },
  };

  it('the confirmation shows the price and the funds; the body is the bare game id; the answer is handed back parsed', async () => {
    h.buyTacticsReport.mockResolvedValue(answer);
    const onBought = vi.fn();
    wrap(<BuyReportSheet target={{ gameId: 20000002, homeName: 'Sentinel Sounders', awayName: 'Rovers United' }} onClose={() => undefined} onBought={onBought} />);
    await reportFundsReady();
    expect(screen.getByTestId('tq-funds').textContent).toBe('1,000,000 → 965,000');
    expect(screen.getByTestId('tq-price').textContent).toBe('35,000');
    expect(h.buyTacticsReport).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Buy for 35,000' }));
    await waitFor(() => expect(onBought).toHaveBeenCalledTimes(1));
    expect(h.buyTacticsReport).toHaveBeenCalledWith(20000002);
    expect(typeof h.buyTacticsReport.mock.calls[0][0]).toBe('number');
    expect(onBought.mock.calls[0][0]).toBe(20000002);
    expect(onBought.mock.calls[0][1]).toMatchObject({ home: { formation: '3-4-3', pressure: true }, away: { formation: '4-4-2', cheat: true } });
  });

  it('too little money: the button is off with the reason; a refusal of the game is shown verbatim', async () => {
    h.economy = { funds: 10_000, balance: 10_000, bids: 0, events: [] };
    wrap(<BuyReportSheet target={{ gameId: 1, homeName: 'A', awayName: 'B' }} onClose={() => undefined} onBought={() => undefined} />);
    expect(await screen.findByText('The funds are not enough for this report.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Buy for 35,000' }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    h.economy = { funds: 1_000_000, balance: 1_000_000, bids: 0, events: [] };
    h.buyTacticsReport.mockResolvedValue({ success: false, errorMessage: 'Not a played game.' });
    const onBought = vi.fn();
    wrap(<BuyReportSheet target={{ gameId: 1, homeName: 'A', awayName: 'B' }} onClose={() => undefined} onBought={onBought} />);
    await reportFundsReady();
    fireEvent.click(screen.getByRole('button', { name: 'Buy for 35,000' }));
    expect(await screen.findByText('Not a played game.')).toBeTruthy();
    expect(onBought).not.toHaveBeenCalled();
  });

  it('both sides in plain language, with "no data" where the game said nothing', () => {
    const reports = parseGameReports({ homeTacticsReport: answer.homeTacticsReport, awayTacticsReport: { formation: 442 } });
    wrap(<ReportTable reports={reports!} homeName="Sentinel Sounders" awayName="Rovers United" />);
    const table = screen.getByRole('table', { name: 'Tactics: Sentinel Sounders against Rovers United' });
    const row = (label: string) => within(table).getByRole('row', { name: new RegExp(`^${label}`) });
    expect(row('Formation').textContent).toContain('3-4-3');
    expect(row('Formation').textContent).toContain('4-4-2');
    expect(row('Pressure').textContent).toContain('Yes');
    expect(row('Pressure').textContent).toContain('no data');
    expect(row('Play style').textContent).toContain('level 4');
  });

  it('summary: most used formation and "uses pressure in 3 of 5", facts only', () => {
    const g = (atHome: boolean, f: number, pressure: boolean) => ({ atHome, reports: parseGameReports({ homeTacticsReport: { formation: f, pressure }, awayTacticsReport: { formation: f, pressure } }) });
    const summary = summarizeReports([g(true, 343, true), g(false, 343, true), g(true, 442, false), g(false, 343, true), g(true, 343, false)]);
    wrap(<ReportSummaryView summary={summary} teamName="Sentinel Sounders" />);
    expect(screen.getByText('Most used formation: 3-4-3 (4 of 5)')).toBeTruthy();
    expect(screen.getByText('Uses pressure in 3 of 5')).toBeTruthy();
    expect(screen.getByText('Facts only: what the game says the team used, no advice.')).toBeTruthy();
    cleanup();
    wrap(<ReportSummaryView summary={summarizeReports([{ atHome: true, reports: null }])} teamName="X" />);
    expect(screen.getByText('You have not bought a report for these games yet.')).toBeTruthy();
  });
});

/* -------------------------------- evaluation -------------------------------- */

describe('Avaliar jogador do mercado', () => {
  const base = { transferId: 14274497, evaluatableStatus: { success: true }, evaluated: false, evaluationCost: 19250 };
  const revealed = { evaluatedPlayer: { confirmedSkill: 9, avgPrice: 1_100_000, maxBidPrice: 1_500_000, compatText: 'Works best with a playmaker', compatAngle: 120, specialSkills: [2, 18] } };

  it('offers "Avaliar (19 250)", asks to confirm with the funds, sends the bare transfer id and shows what was revealed', async () => {
    h.transfer.mockResolvedValue(base);
    h.evaluate.mockResolvedValue(revealed);
    const onSpent = vi.fn();
    wrap(<EvaluatePanel transferId={14274497} price={1_000_000} funds={1_000_000} onSpent={onSpent} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Evaluate (19,250)' }));
    expect(h.evaluate).not.toHaveBeenCalled();
    const dlg = topDialog();
    expect(within(dlg).getByTestId('ev-cost').textContent).toBe('19,250');
    expect(within(dlg).getByTestId('ev-funds').textContent).toBe('1,000,000 → 980,750');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Evaluate for 19,250' }));
    await waitFor(() => expect(h.evaluate).toHaveBeenCalledWith(14274497));
    expect(typeof h.evaluate.mock.calls[0][0]).toBe('number');
    const result = await screen.findByTestId('ev-result');
    expect(within(result).getByText('Evaluated')).toBeTruthy();
    expect(within(result).getByTestId('ev-skill').textContent).toBe('9');
    expect(within(result).getByTestId('ev-compat').textContent).toBe('Works best with a playmaker');
    expect(result.querySelector('svg.x-gauge')).not.toBeNull(); // the compatibility gauge
    expect(within(result).getByText('Needle at 120° of 180°')).toBeTruthy();
    expect(within(result).getByTestId('ev-avg').textContent).toContain('average 1,100,000, asking 1,000,000');
    expect(within(result).getByTestId('ev-avg').textContent).toContain('asking 9% below');
    expect(within(result).getByText('Confirmed special skills')).toBeTruthy();
    expect(onSpent).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /^Evaluate \(/ })).toBeNull(); // marked as evaluated: no second purchase
  });

  it('no button when the game says it was already evaluated (the data is shown when the answer carries it) or cannot be', async () => {
    h.transfer.mockResolvedValue({ ...base, evaluated: true, ...revealed });
    wrap(<EvaluatePanel transferId={1} price={1_000_000} funds={1_000_000} />);
    expect(await screen.findByTestId('ev-result')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Evaluate \(/ })).toBeNull();
    cleanup();
    h.transfer.mockResolvedValue({ ...base, evaluatableStatus: { success: false, errorMessage: 'The auction is over.' } });
    wrap(<EvaluatePanel transferId={2} price={1_000_000} funds={1_000_000} />);
    expect(await screen.findByText('Cannot be evaluated: The auction is over.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Evaluate \(/ })).toBeNull();
  });

  it('not enough funds: the confirm button is off and says why; a failed transfer call hides the panel quietly', async () => {
    h.transfer.mockResolvedValue(base);
    wrap(<EvaluatePanel transferId={3} price={1_000_000} funds={1000} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Evaluate (19,250)' }));
    expect(within(topDialog()).getByText('The funds are not enough for the evaluation.')).toBeTruthy();
    expect((within(topDialog()).getByRole('button', { name: 'Evaluate for 19,250' }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    h.transfer.mockRejectedValue(new Error('down'));
    wrap(<EvaluatePanel transferId={4} price={1} funds={1} />);
    await waitFor(() => expect(h.transfer).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

/* ---------------------------------- renaming ---------------------------------- */

describe('Mudar o nome de um jogador (X-Coins)', () => {
  const profile = { playerId: 7, name: { fullName: 'Old Name' }, nameChange: true, nameChangeCost: 5 } as unknown as PlayerProfile;

  it('hidden behind the switch: with paid actions off there is only the one-line hint', async () => {
    h.wallet = wallet({ paidActions: false });
    wrap(<RenamePlayer profile={profile} />);
    expect((await screen.findByTestId('rename-off')).textContent).toContain('Paid features are off.');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('with the switch on: 2-40 letters, the confirmation sheet and the call with the header price', async () => {
    h.changePlayerName.mockResolvedValue({ success: true, resultObjects: { xcoins: 295 } });
    const onRenamed = vi.fn();
    wrap(<RenamePlayer profile={profile} onRenamed={onRenamed} />);
    const field = await screen.findByLabelText('New name (2 to 40 letters)');
    const go = screen.getByRole('button', { name: 'Change the name (5 X-Coins)' }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    fireEvent.change(field, { target: { value: 'A' } });
    expect(go.disabled).toBe(true);
    fireEvent.change(field, { target: { value: 'R2D2' } });
    expect(go.disabled).toBe(true);
    fireEvent.change(field, { target: { value: '  New   Name ' } });
    expect(go.disabled).toBe(false);
    fireEvent.click(go);
    expect(h.changePlayerName).not.toHaveBeenCalled();
    const dlg = topDialog();
    expect(within(dlg).getByText('Change the name of Old Name to New Name.')).toBeTruthy();
    h.wallet = wallet({ xcoins: 295, spentToday: 5 });
    await within(dlg).findByTestId('spend-balance');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Spend 5 X-Coins' }));
    await waitFor(() => expect(h.changePlayerName).toHaveBeenCalledWith({ playerId: 7, name: 'New Name' }, 5));
    await waitFor(() => expect(onRenamed).toHaveBeenCalledWith('New Name'));
  });

  it('the game says the player cannot be renamed: nothing is offered', async () => {
    wrap(<RenamePlayer profile={{ ...profile, nameChange: false }} />);
    expect(await screen.findByText('The game does not let this player be renamed right now.')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

/* ------------------------------ shield / kit editor ------------------------------ */

describe('Escritório > Identidade: escudo e equipamento', () => {
  const colors = [1, 2, 3, 4].map((id) => ({ id, r: id * 40, g: 100, b: 200 - id * 30 }));
  const shield = (): CanvasOptions => ({
    type: 1,
    items: [
      { type: 1, id: 10, colorId: 1, rgb: [40, 100, 170] },
      { type: 2, id: 20, colorId: 2, rgb: null },
      { type: 3, id: 30, colorId: 3, rgb: null },
      { type: 4, id: 40, colorId: 4, rgb: null },
    ],
    groups: [
      { type: 1, name: 'Base', colorIds: [1, 2, 3], items: [{ id: 10, cost: 0, unlocked: true }, { id: 11, cost: 8, unlocked: false }, { id: 12, cost: 8, unlocked: true }] },
      { type: 2, name: 'Pattern', colorIds: [2, 3, 4], items: [{ id: 20, cost: 0, unlocked: true }, { id: 21, cost: 0, unlocked: true }] },
      { type: 3, name: 'Symbol', colorIds: [1, 3], items: [{ id: 30, cost: 0, unlocked: true }] },
      { type: 4, name: 'Ribbon', colorIds: [4], items: [{ id: 40, cost: 0, unlocked: true }] },
    ],
    colors,
  });
  beforeEach(() => h.canvasOptions.mockImplementation(async () => structuredClone(shield())));

  it('free options save with no header; the colours offered are the part colours ONLY', async () => {
    h.canvasSave.mockResolvedValue({ success: true });
    wrap(<Identity />);
    await screen.findByRole('tab', { name: 'Shape' });
    expect(await screen.findByRole('img', { name: 'Preview in XI Manager art' })).toBeTruthy();
    // part "Pattern" has colours 2,3,4 only
    fireEvent.click(screen.getByRole('tab', { name: 'Pattern' }));
    const swatches = screen.getAllByRole('button', { name: /^Colour \d+$/ }).map((b) => b.getAttribute('aria-label'));
    expect(swatches).toEqual(['Colour 2', 'Colour 3', 'Colour 4']);
    fireEvent.click(screen.getByRole('button', { name: 'Option 2: free' }));
    fireEvent.click(screen.getByRole('button', { name: 'Colour 4' }));
    expect(screen.getByTestId('canvas-total').textContent).toBe('Free options only: it costs nothing.');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.canvasSave).toHaveBeenCalledTimes(1));
    expect(h.canvasSave.mock.calls[0][0]).toEqual({ type: 1, items: [{ type: 2, id: 21, colorId: 4 }] });
    expect(h.canvasSave.mock.calls[0][1]).toBeUndefined(); // no X-Confirm-Spend for a free save
  });

  it('paid options are shown with the coin price but cannot be chosen while paid actions are off', async () => {
    h.wallet = wallet({ paidActions: false });
    wrap(<Identity />);
    await screen.findByRole('tab', { name: 'Shape' });
    const paid = (await screen.findByRole('button', { name: 'Option 2: 8 X-Coins. Needs paid features on' })) as HTMLButtonElement;
    expect(paid.disabled).toBe(true);
    expect(paid.textContent).toContain('8');
    expect((screen.getByRole('button', { name: 'Option 3: already unlocked, free' }) as HTMLButtonElement).disabled).toBe(false); // unlocked once = free again
    expect(screen.getByText(/Paid features are off\./)).toBeTruthy();
  });

  it('with paid actions on: the total is the sum of NEW unlocks; the save goes through "Confirmar gasto" with the exact total in the header', async () => {
    h.canvasSave.mockResolvedValue({ success: true });
    wrap(<Identity />);
    await screen.findByRole('tab', { name: 'Shape' });
    fireEvent.click(await screen.findByRole('button', { name: 'Option 2: 8 X-Coins' }));
    expect(screen.getByTestId('canvas-total').textContent).toBe('Total to spend: 8 X-Coins (1 new paid parts)');
    fireEvent.click(screen.getByRole('button', { name: 'Save and spend 8 X-Coins' }));
    expect(h.canvasSave).not.toHaveBeenCalled(); // the confirmation sheet comes first
    const dlg = topDialog();
    await walletReady();
    expect(within(dlg).getByTestId('spend-balance').textContent).toBe('300 → 292 X-Coins');
    h.wallet = wallet({ xcoins: 292, spentToday: 8 });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Spend 8 X-Coins' }));
    await waitFor(() => expect(h.canvasSave).toHaveBeenCalledTimes(1));
    expect(h.canvasSave).toHaveBeenCalledWith({ type: 1, items: [{ type: 1, id: 11, colorId: 1 }] }, 8);
  });

  it('a 428 on the save re-opens the sheet with the real total; an unlocked part costs nothing', async () => {
    h.canvasSave.mockRejectedValueOnce(new ApiError(428, 'confirmation required', { price: 16, xcoins: 300 }));
    wrap(<Identity />);
    await screen.findByRole('tab', { name: 'Shape' });
    fireEvent.click(await screen.findByRole('button', { name: 'Option 2: 8 X-Coins' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save and spend 8 X-Coins' }));
    const dlg = topDialog();
    await walletReady();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Spend 8 X-Coins' }));
    expect(await within(dlg).findByText('The price changed: it is now 16 X-Coins. Confirm again.')).toBeTruthy();
    expect(h.canvasSave).toHaveBeenCalledTimes(1);
    cleanup();
    wrap(<Identity />);
    fireEvent.click(await screen.findByRole('button', { name: 'Option 3: already unlocked, free' }));
    expect(screen.getByTestId('canvas-total').textContent).toBe('Free options only: it costs nothing.');
  });

  it('the kit has its own parts', async () => {
    h.canvasOptions.mockImplementation(async (type: number) => {
      const o = shield();
      return type === 2 ? { ...o, type: 2, groups: o.groups.map((g, i) => ({ ...g, name: ['Shirt', 'Shirt pattern', 'Shorts', 'Shorts pattern'][i] })) } : o;
    });
    wrap(<Identity />);
    await screen.findByRole('tab', { name: 'Shape' });
    fireEvent.click(screen.getByRole('radio', { name: 'Kit' }));
    expect(await screen.findByRole('tab', { name: 'Shirt' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Shorts pattern' })).toBeTruthy();
    expect(h.canvasOptions).toHaveBeenLastCalledWith(2);
  });
});
