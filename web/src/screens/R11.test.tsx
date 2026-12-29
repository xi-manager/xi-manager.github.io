// Round 7 screens: analyser, best XI, watchlist (+ star), trends (+ player sparkline), season dashboard, Home card, notification centre, share card.
// The api is a tracked stub (every call is recorded in h.calls): the Home card must make none.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactElement } from 'react';
import standingsFx from '../../fixtures/standings.json';

const h = vi.hoisted(() => ({
  calls: [] as string[],
  squad: null as unknown,
  updateSquad: vi.fn(),
  standings: null as unknown,
  fixture: null as unknown,
  economy: null as unknown,
  sponsor: null as unknown,
  youth: null as unknown,
  bids: null as unknown,
  history: vi.fn(),
  watchlist: vi.fn(),
  saveWatchlist: vi.fn(),
  transferList: vi.fn(),
  placeBid: vi.fn(),
  teamLog: vi.fn(),
  readNotifications: vi.fn(),
  downloadCsv: vi.fn(),
  downloadBlob: vi.fn(),
  shareOrDownload: vi.fn(),
  svgToPngBlob: vi.fn(),
}));

vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  const methods: Record<string, (...a: never[]) => unknown> = {
    squad: async () => structuredClone(h.squad),
    updateSquad: (x: unknown) => h.updateSquad(x),
    standings: async () => structuredClone(h.standings),
    fixture: async () => structuredClone(h.fixture),
    economy: async () => structuredClone(h.economy),
    checkSponsorActivity: async () => structuredClone(h.sponsor),
    youth: async () => structuredClone(h.youth),
    bids: async () => structuredClone(h.bids),
    history: (id: number, snap?: boolean) => h.history(id, snap),
    watchlist: () => h.watchlist(),
    saveWatchlist: (items: unknown) => h.saveWatchlist(items),
    transferList: (f: unknown) => h.transferList(f),
    placeBid: (id: number, amount: number) => h.placeBid(id, amount),
    teamLog: (g: number) => h.teamLog(g),
    readNotifications: (g: number) => h.readNotifications(g),
  };
  const api = Object.fromEntries(
    Object.entries(methods).map(([k, f]) => [
      k,
      (...a: unknown[]) => {
        h.calls.push(k);
        return (f as (...x: unknown[]) => unknown)(...a);
      },
    ]),
  );
  return { ...m, api };
});
vi.mock('../state/session', () => ({ useSession: () => ({ session: { authenticated: true, teams: [], activeTeamId: 1000001 } }) }));
vi.mock('../domain/download', async (orig) => ({
  ...((await orig()) as Record<string, unknown>),
  downloadCsv: (...a: unknown[]) => h.downloadCsv(...a),
  downloadBlob: (...a: unknown[]) => h.downloadBlob(...a),
  shareOrDownload: (...a: unknown[]) => h.shareOrDownload(...a),
}));
vi.mock('../domain/shareCard', async (orig) => ({ ...((await orig()) as Record<string, unknown>), svgToPngBlob: (...a: unknown[]) => h.svgToPngBlob(...a) }));

import { I18nProvider } from '../i18n';
import { ToastProvider } from '../components/ui';
import { BellPanel } from '../components/BellPanel';
import { HomeToday } from '../components/HomeToday';
import { ShareCardButton } from '../components/ShareCard';
import { PlayerTrend } from '../components/TrendBits';
import { WatchStar } from '../components/WatchStar';
import { mkPlayer, mkSquad } from '../domain/r11Fixtures';
import type { WatchItem } from '../domain/watchlist';
import { getWatchItems, resetWatchlist } from '../state/watchlist';
import type { Game } from '../api';
import { Analyser } from './Analyser';
import { BestXI } from './BestXI';
import { Season } from './Season';
import { Trends } from './Trends';
import { Watchlist } from './Watchlist';

const wrap = (ui: ReactElement) =>
  render(
    <I18nProvider initial="en">
      <ToastProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </ToastProvider>
    </I18nProvider>,
  );
const sheet = () => document.querySelector('dialog.sheet[open]') as HTMLElement;
const isoIn = (min: number): string => new Date(Date.now() + min * 60_000).toISOString();
const squadModel = (players = mkSquad()) => ({ playerList: players, team: { id: 1000001, name: 'Rovers United' }, positions: [] });
const watchItem = (id: number, min: number, extra: Partial<WatchItem> = {}): WatchItem => ({ transferId: id, playerId: 0, name: `P${id}`, deadline: isoIn(min), price: 1000, skill: 6, age: 22, pos: 3, ...extra });
const seedWatch = (items: WatchItem[]) => {
  localStorage.setItem('xi-manager.watchlist', JSON.stringify(items));
  resetWatchlist(); // reads the mirror again
};

beforeEach(() => {
  localStorage.clear();
  resetWatchlist({ clearMirror: true });
  h.calls.length = 0;
  for (const f of [h.updateSquad, h.history, h.watchlist, h.saveWatchlist, h.transferList, h.placeBid, h.teamLog, h.readNotifications, h.downloadCsv, h.downloadBlob, h.shareOrDownload, h.svgToPngBlob]) f.mockReset();
  h.squad = squadModel();
  h.economy = { funds: 1_000_000, balance: 1_000_000, bids: 0, events: [] };
  h.standings = standingsFx;
  h.fixture = { rounds: [] };
  h.sponsor = null;
  h.youth = null;
  h.bids = {};
  h.updateSquad.mockResolvedValue({ success: true });
  h.watchlist.mockResolvedValue({ items: [] });
  h.saveWatchlist.mockResolvedValue({ ok: true });
  h.transferList.mockResolvedValue({ playerList: [], count: 0, pageSize: 30, pageIndex: 0, hasMore: false, open: true });
  h.placeBid.mockResolvedValue({ success: true });
  h.readNotifications.mockResolvedValue({ success: true });
  h.downloadCsv.mockReturnValue(true);
  h.downloadBlob.mockReturnValue(true);
  h.shareOrDownload.mockResolvedValue('shared');
  h.svgToPngBlob.mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
});
afterEach(cleanup);

/* ------------------------------ analyser ------------------------------ */

describe('Analyser', () => {
  it('lines with a verdict, sell candidates with the refusal note, the heat-map and the squad CSV', async () => {
    wrap(<Analyser />);
    const mid = await screen.findByTestId('an-line-3');
    expect(within(mid).getByText('Strong')).toBeTruthy();
    expect(within(screen.getByTestId('an-line-4')).getByText('Weak')).toBeTruthy();
    const sell = screen.getByTestId('an-sell');
    expect(within(sell).getByText('Player 7')).toBeTruthy();
    expect(within(sell).queryByText('Player 8')).toBeNull(); // a starter is never offered
    expect(screen.getByText(/may refuse the sale of low-value reserves/)).toBeTruthy();
    expect(screen.getByRole('img', { name: /Squad heat-map/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Suggest best XI' }).getAttribute('href')).toBe('/squad/best-xi');

    fireEvent.click(screen.getByRole('button', { name: /Export squad \(CSV\)/ }));
    expect(h.downloadCsv).toHaveBeenCalledTimes(1);
    const [name, text] = h.downloadCsv.mock.calls[0] as [string, string];
    expect(name).toMatch(/^squad-\d{4}-\d\d-\d\d\.csv$/);
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text).toContain('Player 8');
  });

  it('shows who plays out of position', async () => {
    h.squad = squadModel(mkSquad().map((p) => (p.playerId === 12 ? { ...p, lineupPosition: { id: 2 } } : p)));
    wrap(<Analyser />);
    const list = await screen.findByTestId('an-oop');
    expect(within(list).getByText(/Player 12 plays as .* but prefers /)).toBeTruthy();
  });
});

/* ------------------------------- best XI ------------------------------- */

describe('BestXI', () => {
  it('proposal and diff per formation; nothing is saved before the confirmation; then the whole model goes through updateSquad', async () => {
    wrap(<BestXI />);
    fireEvent.click(await screen.findByRole('radio', { name: /^4-4-2/ }));
    expect(screen.getByText('This proposal is the XI you already have.')).toBeTruthy();
    // the same XI, but the roles would change (nobody holds them in the fixture): the button stays enabled until the roles option is off
    expect((screen.getByRole('button', { name: 'Apply this XI' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId('bx-roles-toggle'));
    expect((screen.getByRole('button', { name: 'Apply this XI' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('bx-roles-toggle'));

    fireEvent.click(screen.getByRole('radio', { name: /^4-5-1/ }));
    const diff = screen.getByTestId('bx-diff');
    expect(within(diff).getByText(/^Player 12:/)).toBeTruthy(); // coming in
    expect(within(diff).getByText(/^Player 14:/)).toBeTruthy(); // leaving
    const apply = screen.getByRole('button', { name: 'Apply this XI' }) as HTMLButtonElement;
    expect(apply.disabled).toBe(false);
    expect(screen.getByText('The suggestion is never applied by itself.')).toBeTruthy();

    fireEvent.click(apply);
    expect(h.updateSquad).not.toHaveBeenCalled(); // only a confirmation sheet so far
    expect(within(sheet()).getByText('Apply the 4-5-1 XI?')).toBeTruthy();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Apply and save' }));
    await waitFor(() => expect(h.updateSquad).toHaveBeenCalledTimes(1));
    const body = h.updateSquad.mock.calls[0][0] as { playerList: { playerId: number; lineupPosition: { id: number } }[]; team: { id: number } };
    expect(body.team.id).toBe(1000001); // the whole model, not a fragment
    expect(body.playerList).toHaveLength(16);
    expect(body.playerList.find((p) => p.playerId === 12)?.lineupPosition.id).toBe(3);
    expect(body.playerList.find((p) => p.playerId === 14)?.lineupPosition.id).toBe(5);
    expect(body.playerList.filter((p) => p.lineupPosition.id >= 1 && p.lineupPosition.id <= 4)).toHaveLength(11);
  });

  it('roles: shown per role from the proposed XI, listed in the confirmation and sent in the whole model; off = roles untouched', async () => {
    wrap(<BestXI />);
    fireEvent.click(await screen.findByRole('radio', { name: /^4-4-2/ }));
    const list = screen.getByTestId('bx-roles');
    expect(within(list).getByText(/Free-kick taker: nobody → Player 8/)).toBeTruthy();
    expect(within(list).getByText(/Captain: nobody → Player 9/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Apply this XI' }));
    expect(within(within(sheet()).getByTestId('bx-confirm-roles')).getByText(/Free-kick taker: nobody → Player 8/)).toBeTruthy();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Apply and save' }));
    await waitFor(() => expect(h.updateSquad).toHaveBeenCalledTimes(1));
    const body = h.updateSquad.mock.calls[0][0] as { playerList: { playerId: number; roles?: Record<string, boolean> }[] };
    expect(body.playerList.find((p) => p.playerId === 8)?.roles?.freeKicker).toBe(true);
    expect(body.playerList.find((p) => p.playerId === 9)?.roles?.captain).toBe(true);
    expect(body.playerList.filter((p) => p.roles?.captain)).toHaveLength(1);
  });

  it('the game refusing the save is shown inside the sheet, which stays open', async () => {
    h.updateSquad.mockResolvedValue({ success: false, errorMessage: 'The game said no' });
    wrap(<BestXI />);
    fireEvent.click(await screen.findByRole('radio', { name: /^4-5-1/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply this XI' }));
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Apply and save' }));
    expect(await within(sheet()).findByText('The game said no')).toBeTruthy();
  });

  it('unfit players are kept out and named', async () => {
    h.squad = squadModel(mkSquad().map((p) => (p.playerId === 8 ? { ...p, status: { type: 2, text: 'Injured' } } : p)));
    wrap(<BestXI />);
    fireEvent.click(await screen.findByRole('radio', { name: /^4-4-2/ }));
    expect(screen.getByText(/Left out because they are not fit: Player 8/)).toBeTruthy();
  });

  it('a squad without a goalkeeper has no proposal', async () => {
    h.squad = squadModel(mkSquad().filter((p) => p.prefPlayPosition.id !== 1));
    wrap(<BestXI />);
    expect(await screen.findByText('No XI is possible')).toBeTruthy();
  });
});

/* ------------------------------- watchlist ------------------------------- */

describe('WatchStar', () => {
  it('toggles the auction in the list; its name is "Watch auction" and the player is the description (the card already says the name)', async () => {
    wrap(<WatchStar item={watchItem(5, 120)} />);
    const star = screen.getByRole('button', { name: 'Watch auction' });
    expect(star.getAttribute('aria-pressed')).toBe('false');
    expect(star.getAttribute('aria-description')).toBe('P5');
    expect(star.textContent).toBe(''); // the name is not repeated as text
    fireEvent.click(star);
    expect(star.getAttribute('aria-pressed')).toBe('true');
    expect(getWatchItems().map((i) => i.transferId)).toEqual([5]);
    await waitFor(() => expect(h.saveWatchlist).toHaveBeenCalledWith([expect.objectContaining({ transferId: 5 })]));
    fireEvent.click(star);
    expect(star.getAttribute('aria-pressed')).toBe('false');
    expect(getWatchItems()).toEqual([]);
  });
});

describe('Watchlist screen', () => {
  const seed = () => {
    const items = [watchItem(3, -5), watchItem(2, 300, { maxBid: 2000, price: 800 }), watchItem(1, 30, { maxBid: 900 })];
    seedWatch(items);
    h.watchlist.mockResolvedValue({ items });
  };

  it('soonest first, ended last; price against the ceiling; ended auctions cannot be bid on', async () => {
    seed();
    wrap(<Watchlist />);
    await screen.findAllByTestId(/^wl-\d+$/);
    expect(screen.getAllByTestId(/^wl-\d+$/).map((e) => e.dataset.testid)).toEqual(['wl-1', 'wl-2', 'wl-3']);
    const a = screen.getByTestId('wl-1');
    expect(within(a).getByText('Price above your maximum')).toBeTruthy();
    expect(within(a).getByTestId('wl-left').textContent).toMatch(/\d+ min left/);
    expect(within(screen.getByTestId('wl-2')).getByText('Price within your maximum')).toBeTruthy();
    const c = screen.getByTestId('wl-3');
    expect(within(c).getByText('Ended')).toBeTruthy();
    expect((within(c).getByRole('button', { name: 'Bid: P3' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('"Bid" opens the normal bid sheet at the price seen; nothing is sent before the primary button', async () => {
    seed();
    wrap(<Watchlist />);
    fireEvent.click(await screen.findByRole('button', { name: 'Bid: P2' }));
    const input = (await screen.findByLabelText('Bid amount')) as HTMLInputElement;
    expect(input.value).toBe('800');
    expect(h.placeBid).not.toHaveBeenCalled();
    const go = sheet().querySelector('.sheet-foot button.primary') as HTMLButtonElement; // the primary action sits in the footer
    await waitFor(() => expect(go.disabled).toBe(false)); // the funds have been read
    fireEvent.click(go);
    await waitFor(() => expect(h.placeBid).toHaveBeenCalledWith(2, 800));
  });

  it('maximum bid and note are saved; remove drops the auction from the list and from the server copy', async () => {
    seed();
    wrap(<Watchlist />);
    fireEvent.click(await screen.findByRole('button', { name: 'Maximum and note: P1' }));
    fireEvent.change(within(sheet()).getByLabelText('Most you accept to pay'), { target: { value: '1500' } });
    fireEvent.change(within(sheet()).getByLabelText('Note'), { target: { value: 'keeper' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(within(screen.getByTestId('wl-1')).getByTestId('wl-max').textContent).toBe('1,500'));
    expect(within(screen.getByTestId('wl-1')).getByText('Price within your maximum')).toBeTruthy();
    expect(screen.getByText('keeper')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove: P3' }));
    expect(screen.queryByTestId('wl-3')).toBeNull();
    await waitFor(() => expect(h.saveWatchlist).toHaveBeenLastCalledWith(expect.not.arrayContaining([expect.objectContaining({ transferId: 3 })])));
  });

  it('an empty list explains how to add auctions and links to the market', async () => {
    wrap(<Watchlist />);
    expect(await screen.findByText('You are not watching any auction yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: /market/i }).getAttribute('href')).toBe('/market');
  });

  it('when the server cannot be reached the list still shows (from this device) with a notice', async () => {
    seedWatch([watchItem(1, 30)]);
    h.watchlist.mockRejectedValue(new Error('down'));
    wrap(<Watchlist />);
    expect(await screen.findByText(/No connection to the server/)).toBeTruthy();
    expect(screen.getByTestId('wl-1')).toBeTruthy();
  });
});

/* -------------------------------- trends -------------------------------- */

const snap = (day: string, funds: number, skill: number) => ({
  at: `${day}T10:00:00.000Z`,
  day,
  funds,
  bids: 0,
  players: [
    { id: 1, n: 'Alpha', age: 25, skill, form: skill + 1, slot: 3, pos: 3 },
    { id: 2, n: 'Beta', age: 22, skill: 5, form: 5, slot: 5, pos: 2 },
  ],
});

describe('Trends', () => {
  it('empty history: explains where it starts and takes a snapshot now (snapshot=1), then draws the charts', async () => {
    h.history.mockImplementation(async (_id: number, snapshot?: boolean) => ({ teamId: 1000001, series: snapshot ? [snap('2026-12-27', 1000, 4), snap('2026-12-29', 3000, 6)] : [] }));
    wrap(<Trends />);
    expect(await screen.findByText('There is no history yet')).toBeTruthy();
    expect(screen.getByText(/History starts when the server first saw your team/)).toBeTruthy();
    expect(h.history).toHaveBeenCalledWith(1000001, undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Take a snapshot now' }));
    expect(await screen.findByRole('heading', { name: 'Funds' })).toBeTruthy();
    expect(h.history).toHaveBeenCalledWith(1000001, true);
    expect(screen.getByRole('heading', { name: 'Average squad skill' })).toBeTruthy();
    // per-player sparkline in the table
    expect(screen.getByRole('img', { name: /Alpha: skill: 4, 6/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Export history (CSV)' }));
    expect((h.downloadCsv.mock.calls[0] as [string, string])[0]).toMatch(/^history-\d{4}-\d\d-\d\d\.csv$/);
  });

  it('one snapshot is still "no trend yet" (a line needs two)', async () => {
    h.history.mockResolvedValue({ teamId: 1000001, series: [snap('2026-12-29', 3000, 6)] });
    wrap(<Trends />);
    expect(await screen.findByText('There is only one point in the history')).toBeTruthy();
  });

  it('player sheet block: sparklines when the player has two snapshots, an explanation otherwise', async () => {
    h.history.mockResolvedValue({ teamId: 1000001, series: [snap('2026-12-27', 1000, 4), snap('2026-12-29', 3000, 6)] });
    const { unmount } = wrap(<PlayerTrend teamId={1000001} playerId={1} />);
    const block = await screen.findByTestId('player-trend');
    expect(within(block).getByRole('img', { name: /skill: 4, 6$/i })).toBeTruthy();
    unmount();
    wrap(<PlayerTrend teamId={1000001} playerId={404} />);
    expect(await screen.findByText(/history starts when the server first saw him/)).toBeTruthy();
  });

  it('a failing history call shows nothing in the player sheet', async () => {
    h.history.mockRejectedValue(new Error('down'));
    wrap(<PlayerTrend teamId={1000001} playerId={1} />);
    await waitFor(() => expect(h.history).toHaveBeenCalled());
    expect(screen.queryByTestId('player-trend')).toBeNull();
  });
});

/* ---------------------------- dashboard + Home ---------------------------- */

describe('Season dashboard', () => {
  it('position, next fixtures, funds, form of the XI and at most three things to do, most urgent first', async () => {
    const mine = standingsFx.standings.entries.find((e) => e.teamId === 1000001)!;
    h.squad = squadModel(mkSquad().map((p) => (p.playerId === 14 ? { ...p, lineupPosition: { id: 5 } } : p))); // only 10 in the XI
    h.fixture = {
      rounds: [{ name: '1', games: [{ gameId: 9, date: isoIn(60 * 24), played: false, homeTeam: { id: 1000001, name: 'Rovers United' }, awayTeam: { id: 5, name: 'Harbor Town' } }] }],
    };
    h.sponsor = { econ: 5000, maxEcon: 9000, accountSize: 1, nextDate: isoIn(-60), type: 1, gotStaff: false, token: 't', success: true };
    h.youth = { investmentLevels: [], youths: [{ player: { playerId: 1, name: { fullName: 'Y' }, age: 16, specialSkills: [], prefPlayPosition: { id: 3 } }, deadline: isoIn(600) }] };
    h.bids = { bidsList: [{ transferId: 1, name: { fullName: 'B' }, price: 1, bidLimit: 1, deadline: isoIn(60), skill: 3, age: 20, prefPlayPosition: { shortName: 'D' } }] };
    wrap(<Season />);
    expect((await screen.findByTestId('se-position')).textContent).toBe(`Position ${mine.position} of ${standingsFx.standings.entries.length} teams`);
    await screen.findByTestId('today-list');
    await waitFor(() => expect(within(screen.getByTestId('today-list')).getByText(/sponsor money/)).toBeTruthy()); // the slowest of the three calls
    await waitFor(() => expect(within(screen.getByTestId('today-list')).getAllByRole('link')).toHaveLength(3));
    const texts = within(screen.getByTestId('today-list')).getAllByRole('link').map((l) => l.textContent);
    expect(texts[0]).toMatch(/The XI is not valid/);
    expect(texts[1]).toMatch(/1 bid\(s\) ending within 3 hours/);
    expect(texts[2]).toMatch(/sponsor money/);
    expect(texts.join(' ')).not.toMatch(/academy/); // a fourth task is cut
    expect(within(screen.getByTestId('se-next')).getByText('Harbor Town')).toBeTruthy();
    expect(screen.getByTestId('se-form').textContent).toMatch(/Average form of the XI: /);
  });

  it('each part says so when its call fails, the others still show', async () => {
    h.standings = null;
    wrap(<Season />);
    expect(await screen.findByText('The league table is not available.')).toBeTruthy();
    expect(await screen.findByTestId('se-form')).toBeTruthy();
  });
});

describe('Home card', () => {
  it('makes no API call; shows the reminder of a watched auction that ends in less than an hour', () => {
    seedWatch([watchItem(1, 20), watchItem(2, 300)]);
    wrap(<HomeToday players={mkSquad()} balance={1234} />);
    expect(screen.getByText('1 watched auction(s) ending in less than 1 hour')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Season dashboard' }).getAttribute('href')).toBe('/season');
    expect(screen.getByText(/1,234/)).toBeTruthy(); // the funds chip
    expect(h.calls).toEqual([]);
  });
  it('nothing to do: says so; an invalid XI is the first task', () => {
    const { unmount } = wrap(<HomeToday players={mkSquad()} balance={1} />);
    expect(screen.getByText('Nothing urgent today.')).toBeTruthy();
    unmount();
    wrap(<HomeToday players={[mkPlayer(1, 1, { slot: 1 })]} balance={1} />);
    expect(screen.getByText('The XI is not valid: fix it before the game')).toBeTruthy();
    expect(h.calls).toEqual([]);
  });
});

/* ------------------------- notification centre ------------------------- */

describe('Notification centre', () => {
  const log = {
    entries: [
      { type: 1, date: '2026-12-29T10:00:00+00:00', header: 'Fresh news', body: 'About a thing', data: [], read: false },
      { type: 1, date: '2026-12-27T10:00:00+00:00', header: 'Old news', body: 'About another', data: [], read: true },
    ],
  };
  const panel = (extra: Partial<Parameters<typeof BellPanel>[0]> = {}) => wrap(<BellPanel unseen={[]} counts={{ 500: 2 }} onClose={() => undefined} onChanged={vi.fn()} {...extra} />);

  it('entries are grouped by day; "Unread only" hides what was read', async () => {
    h.teamLog.mockResolvedValue(log);
    panel();
    expect(await screen.findByText('Fresh news')).toBeTruthy();
    expect(screen.getByText('Old news')).toBeTruthy();
    expect(document.querySelectorAll('h4.nf-day')).toHaveLength(2);
    const sw = screen.getByRole('switch', { name: /Unread only/ });
    fireEvent.click(sw);
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByText('Old news')).toBeNull();
    expect(screen.getByText('Fresh news')).toBeTruthy();
  });

  it('"Mark everything as read" sends the bare group id of every group with unread items, then says so', async () => {
    h.teamLog.mockResolvedValue(log);
    const onChanged = vi.fn();
    panel({ counts: { 500: 2, 700: 1 }, onChanged });
    await screen.findByText('Fresh news');
    fireEvent.click(screen.getByRole('button', { name: 'Mark everything as read' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(h.readNotifications.mock.calls.map((c) => c[0])).toEqual([500, 700]);
    expect(screen.getByTestId('nf-all-msg').getAttribute('role')).toBe('status');
  });

  it('a refusal stops the sequence and shows the game text', async () => {
    h.teamLog.mockResolvedValue(log);
    h.readNotifications.mockResolvedValue({ success: false, errorMessage: 'Not now' });
    panel({ counts: { 500: 2, 700: 1 } });
    await screen.findByText('Fresh news');
    fireEvent.click(screen.getByRole('button', { name: 'Mark everything as read' }));
    expect((await screen.findByTestId('nf-all-msg')).textContent).toBe('Not now');
    expect(h.readNotifications).toHaveBeenCalledTimes(1);
  });

  it('watched auctions that end within the hour are listed first, linking to the watchlist', async () => {
    h.teamLog.mockResolvedValue(log);
    panel({ due: [watchItem(1, 25)] });
    const box = await screen.findByTestId('bell-watch');
    expect(within(box).getByText('P1')).toBeTruthy();
    expect(within(box).getByText(/Ends in about \d+ min/)).toBeTruthy();
    expect(within(box).getByRole('link').getAttribute('href')).toBe('/market/watchlist');
  });

  it('with nothing unread the button is off', async () => {
    h.teamLog.mockResolvedValue(log);
    panel({ counts: {} });
    await screen.findByText('Fresh news');
    expect((screen.getByRole('button', { name: 'Mark everything as read' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

/* ------------------------------ share card ------------------------------ */

describe('Share card', () => {
  const score = (n: number) => ({ FulltimeScore: n, HalftimeScore: 0, FulltimeChance: 0, HalftimeChance: 0, FulltimePossession: 50, HalftimePossession: 50 });
  const game: Game = { gameId: 20000001, date: '2026-12-28T20:00:00+00:00', played: true, homeTeam: { id: 1000001, name: 'Rovers United' }, awayTeam: { id: 77, name: 'Harbor Town' }, homeTeamScore: score(3), awayTeamScore: score(1) };

  it('previews the card (own SVG as an image with a text alternative) and shares the PNG file', async () => {
    wrap(<ShareCardButton game={game} teamId={1000001} />);
    fireEvent.click(screen.getByRole('button', { name: /Share result/ }));
    const img = (await screen.findByRole('img', { name: 'Result: Rovers United 3 - 1 Harbor Town' })) as HTMLImageElement;
    expect(img.src.startsWith('data:image/svg+xml')).toBe(true);
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Share' }));
    await waitFor(() => expect(h.shareOrDownload).toHaveBeenCalledTimes(1));
    const [blob, name, title] = h.shareOrDownload.mock.calls[0] as [Blob, string, string];
    expect(blob.type).toBe('image/png');
    expect(name).toBe('result-Rovers-United-Harbor-Town-20000001.png');
    expect(title).toBe('Result: Rovers United 3 - 1 Harbor Town');
    expect(await within(sheet()).findByText('Shared.')).toBeTruthy();
  });

  it('download fallback and failure message', async () => {
    wrap(<ShareCardButton game={game} teamId={1000001} />);
    fireEvent.click(screen.getByRole('button', { name: /Share result/ }));
    fireEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Download PNG' }));
    expect(await screen.findByText('Image result-Rovers-United-Harbor-Town-20000001.png downloaded.')).toBeTruthy();
    h.svgToPngBlob.mockRejectedValue(new Error('no canvas'));
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Download PNG' }));
    expect(await within(sheet()).findByText('I could not create the image on this device.')).toBeTruthy();
  });

  it('no button for a game without a result', () => {
    wrap(<ShareCardButton game={{ ...game, homeTeamScore: undefined, awayTeamScore: undefined, played: false }} teamId={1000001} />);
    expect(screen.queryByRole('button', { name: /Share result/ })).toBeNull();
  });
});
