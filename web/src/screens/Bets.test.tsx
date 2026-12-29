// Round 7e: the betting screen (/league/bets). The api and the session are stubs; every call is recorded.
// Safety rules under test: nothing is sent before the confirm button, ONE placeBet with the exact body and stake, a double tap sends once,
// a 428 shows the real price and never re-sends by itself, errors stay inside the sheet, the button stays off until every match has a pick.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { BetGame, BetRoundModel } from '../api/types';

const h = vi.hoisted(() => ({
  betRound: vi.fn(),
  lastBetRound: vi.fn(),
  placeBet: vi.fn(),
  economy: vi.fn(),
}));

vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  const api = {
    betRound: () => h.betRound(),
    lastBetRound: () => h.lastBetRound(),
    placeBet: (b: unknown, s: unknown) => h.placeBet(b, s),
    economy: () => h.economy(),
  };
  return { ...m, api };
});
vi.mock('../state/session', () => ({
  useSession: () => ({ session: { authenticated: true, teams: [{ id: 7, name: 'Rovers United', leagueId: 1 }], activeTeamId: 7 } }),
}));

import { ApiError } from '../api';
import { I18nProvider } from '../i18n';
import { ToastProvider } from '../components/ui';
import { HINT_KEY, readHint } from '../domain/bets';
import { Bets } from './Bets';

const score = (n: number) => ({ FulltimeScore: n, HalftimeScore: 0, FulltimeChance: 0, HalftimeChance: 0, FulltimePossession: 50, HalftimePossession: 50 });
const inHours = (n: number) => new Date(Date.now() + n * 3600_000).toISOString();
const mkGame = (i: number, over: Partial<BetGame> = {}): BetGame => ({
  gameId: 100 + i,
  yourBet: 0,
  db: 0,
  homeTeam: { id: i === 3 ? 7 : 10 * i, name: i === 3 ? 'Rovers United' : `Alpha ${i}` },
  awayTeam: { id: 10 * i + 1, name: `Beta ${i}` },
  totalBets: { Home: 0, Draw: 0, Away: 0 },
  date: inHours(5),
  played: false,
  ...over,
});
const mkRound = (over: Partial<BetRoundModel> = {}): BetRoundModel => ({
  betRoundID: 20807,
  league: { leagueId: 1, name: 'Zupra League 71' },
  betStop: inHours(5),
  round: 2,
  betable: true,
  roundPlayed: false,
  pot: 0,
  maxWin: 400000,
  maxBet: 100000,
  betCount: 0,
  games: [1, 2, 3, 4, 5].map((i) => mkGame(i)),
  ...over,
});
const bet = (r: BetRoundModel, picks: number[]): BetRoundModel => ({ ...r, betable: false, pot: r.pot + r.maxBet, betCount: r.betCount + 1, games: r.games.map((g, i) => ({ ...g, yourBet: picks[i] })) });
const NONE: BetRoundModel = { betRoundID: 0, betStop: '0001-01-01T00:00:00+01:00', round: 0, betable: false, roundPlayed: false, pot: 0, maxWin: 0, maxBet: 0, betCount: 0, games: [] };
const playedLast = (): BetRoundModel =>
  mkRound({
    betRoundID: 20806,
    round: 1,
    betable: false,
    roundPlayed: true,
    pot: 900000,
    betCount: 9,
    games: [
      mkGame(1, { yourBet: 1, played: true, homeTeamScore: score(2), awayTeamScore: score(1) }), // hit
      mkGame(2, { yourBet: 1, played: true, homeTeamScore: score(0), awayTeamScore: score(0) }), // miss
      mkGame(3, { yourBet: 3, played: true, homeTeamScore: score(1), awayTeamScore: score(3) }), // hit
      mkGame(4, { yourBet: 2, played: true, homeTeamScore: score(3), awayTeamScore: score(0) }), // miss
      mkGame(5, { yourBet: 2, played: true, homeTeamScore: score(1), awayTeamScore: score(1) }), // hit
    ],
    winners: [
      { place: 1, rights: 1, amount: 600000, team: { id: 99, name: 'Other FC' } },
      { place: 2, rights: 1, amount: 300000, team: { id: 7, name: 'Rovers United' } },
    ],
  });

const wrap = () =>
  render(
    <I18nProvider initial="en">
      <ToastProvider>
        <MemoryRouter>
          <Bets />
        </MemoryRouter>
      </ToastProvider>
    </I18nProvider>,
  );
const sheet = () => document.querySelector('dialog.sheet[open]') as HTMLElement | null;
const cards = () => screen.getAllByTestId('bet-game');
/** click the radio of match `i` (0-based) whose accessible name starts with `name` */
const choose = (i: number, name: RegExp) => fireEvent.click(within(cards()[i]).getByRole('radio', { name }));
const pickAll = () => {
  // 1 X 2 1 X, like a real mixed bet
  const picks: [RegExp, number][] = [[/^Alpha 1 win/, 0], [/^Draw/, 1], [/^Beta 3 win/, 2], [/^Alpha 4 win/, 3], [/^Draw/, 4]];
  picks.forEach(([n, i]) => choose(i, n));
};
const betBtn = () => screen.getByRole('button', { name: /^Bet$/ });
const calls = () => [h.placeBet];

beforeEach(() => {
  localStorage.clear();
  for (const f of [h.betRound, h.lastBetRound, h.placeBet, h.economy]) f.mockReset();
  h.betRound.mockResolvedValue(mkRound());
  h.lastBetRound.mockResolvedValue(NONE);
  h.economy.mockResolvedValue({ funds: 1_000_000, balance: 1_000_000, bids: 0, events: [] });
  h.placeBet.mockImplementation(async (_b: unknown, _s: unknown) => ({ success: true, resultObjects: { betRound: bet(mkRound(), [1, 2, 3, 1, 2]) } }));
});
afterEach(() => cleanup());

describe('open round: header, cards and progress', () => {
  it('shows the round, the deadline, the pot, the stake in game money (not X-Coins) and the max win', async () => {
    wrap();
    await screen.findByRole('heading', { name: 'Round bets' });
    expect(screen.getByText('Round 2')).toBeTruthy();
    expect(screen.getByTestId('bet-pot').textContent).toBe('0');
    expect(screen.getByTestId('bet-stake').textContent).toBe('100,000');
    expect(screen.getByTestId('bet-maxwin').textContent).toBe('400,000');
    expect(screen.getByTestId('bet-stakeline').textContent).toBe('Stake: 100,000 game money, not X-Coins');
    expect(screen.getByTestId('bet-deadline').textContent).toMatch(/4 h 5\d min left|5 h 0 min left|4 h \d+ min left/);
    expect(screen.getByText(/You must bet on every match/)).toBeTruthy();
  });
  it('one card per match with three radio targets (1 / X / 2) named in words', async () => {
    wrap();
    await screen.findAllByTestId('bet-game');
    expect(cards()).toHaveLength(5);
    const first = within(cards()[0]).getAllByRole('radio');
    expect(first.map((r) => r.getAttribute('aria-label'))).toEqual(['Alpha 1 win', 'Draw', 'Beta 1 win']);
    expect(first.every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);
    expect(within(cards()[2]).getByRole('radio', { name: 'Rovers United win' })).toBeTruthy();
  });
  it('no community percentages while nobody has bet; with bets they show as % of betCount', async () => {
    wrap();
    await screen.findAllByTestId('bet-game');
    expect(screen.getByText(/Nobody has bet yet/)).toBeTruthy();
    expect(screen.queryByText(/% of the league/)).toBeNull();
    cleanup();
    h.betRound.mockResolvedValue(mkRound({ betCount: 4, games: [1, 2, 3, 4, 5].map((i) => mkGame(i, { totalBets: { Home: 1, Draw: 1, Away: 2 } })) }));
    wrap();
    await screen.findAllByTestId('bet-game');
    expect(screen.getByText('4 teams have already bet this round.')).toBeTruthy();
    const home = within(cards()[0]).getByRole('radio', { name: /^Alpha 1 win/ });
    expect(home.getAttribute('aria-label')).toBe('Alpha 1 win. 25% of the league');
    expect(within(cards()[0]).getByRole('radio', { name: /^Beta 1 win/ }).getAttribute('aria-label')).toBe('Beta 1 win. 50% of the league');
  });
  it('the progress line counts picks and the Bet button stays off until EVERY match is chosen', async () => {
    wrap();
    await screen.findAllByTestId('bet-game');
    expect(screen.getByTestId('bet-progress').textContent).toBe('0 of 5 matches chosen');
    expect((betBtn() as HTMLButtonElement).disabled).toBe(true);
    choose(0, /^Alpha 1 win/);
    choose(1, /^Draw/);
    choose(2, /^Rovers United win/);
    expect(screen.getByTestId('bet-progress').textContent).toBe('3 of 5 matches chosen');
    expect((betBtn() as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Pick every match to be able to bet.')).toBeTruthy();
    fireEvent.click(betBtn()); // a click on a disabled button does nothing
    expect(sheet()).toBeNull();
    choose(3, /^Beta 4 win/);
    choose(4, /^Draw/);
    expect(screen.getByTestId('bet-progress').textContent).toBe('5 of 5 matches chosen');
    expect((betBtn() as HTMLButtonElement).disabled).toBe(false);
    expect(h.placeBet).not.toHaveBeenCalled();
  });
  it('the selected target is aria-checked, can be changed, and is not shown by colour alone (tick icon inside)', async () => {
    wrap();
    await screen.findAllByTestId('bet-game');
    choose(0, /^Draw/);
    const draw = within(cards()[0]).getByRole('radio', { name: /^Draw/ });
    expect(draw.getAttribute('aria-checked')).toBe('true');
    expect(draw.querySelector('svg.bt-tick')).not.toBeNull();
    choose(0, /^Beta 1 win/);
    expect(draw.getAttribute('aria-checked')).toBe('false');
    expect(draw.querySelector('svg.bt-tick')).toBeNull();
    expect(screen.getByTestId('bet-progress').textContent).toBe('1 of 5 matches chosen');
  });
  it('arrow keys move the selection inside one match (radio group)', async () => {
    wrap();
    await screen.findAllByTestId('bet-game');
    choose(0, /^Alpha 1 win/);
    fireEvent.keyDown(within(cards()[0]).getByRole('radio', { name: /^Alpha 1 win/ }), { key: 'ArrowRight' });
    expect(within(cards()[0]).getByRole('radio', { name: /^Draw/ }).getAttribute('aria-checked')).toBe('true');
  });
  it('leaves a light hint for Home (no api call there): team, round, deadline, not bet yet', async () => {
    const r = mkRound();
    h.betRound.mockResolvedValue(r);
    wrap();
    await screen.findAllByTestId('bet-game');
    await waitFor(() => expect(readHint()).toEqual({ teamId: 7, roundId: 20807, deadline: r.betStop, bet: false }));
    expect(localStorage.getItem(HINT_KEY)).toBeTruthy();
  });
});

describe('confirm -> exactly one placeBet', () => {
  it('nothing is sent before the confirm: the Bet button only opens a sheet with every pick, the stake, balance before -> after and the "cannot be changed" warning', async () => {
    wrap();
    await screen.findAllByTestId('bet-game');
    pickAll();
    fireEvent.click(betBtn());
    await waitFor(() => expect(sheet()).not.toBeNull());
    const s = within(sheet() as HTMLElement);
    expect(s.getByText('Confirm bet')).toBeTruthy();
    const lines = s.getByTestId('bet-picklist').querySelectorAll('li');
    expect(lines).toHaveLength(5);
    expect(lines[0].textContent).toContain('Alpha 1');
    expect(lines[0].textContent).toContain('1 · Alpha 1 win');
    expect(lines[1].textContent).toContain('X · Draw');
    expect(lines[2].textContent).toContain('2 · Beta 3 win');
    expect(s.getByTestId('bet-sheet-stake').textContent).toBe('100,000');
    await waitFor(() => expect(s.getByTestId('bet-sheet-balance').textContent).toBe('1,000,000 → 900,000'));
    expect(s.getByText(/cannot be changed after you bet/i)).toBeTruthy();
    expect(h.placeBet).not.toHaveBeenCalled();
  });
  it('Cancel closes the sheet and still sends nothing', async () => {
    wrap();
    await screen.findAllByTestId('bet-game');
    pickAll();
    fireEvent.click(betBtn());
    await waitFor(() => expect(sheet()).not.toBeNull());
    fireEvent.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(sheet()).toBeNull());
    expect(h.placeBet).not.toHaveBeenCalled();
    expect(screen.getByTestId('bet-progress').textContent).toBe('5 of 5 matches chosen'); // the picks are kept
  });
  it('confirm sends ONE placeBet with the exact body (every game, gameId as string) and the stake, then shows the read-only view with my picks', async () => {
    wrap();
    await screen.findAllByTestId('bet-game');
    pickAll();
    fireEvent.click(betBtn());
    await waitFor(() => expect(sheet()).not.toBeNull());
    fireEvent.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Bet 100,000' }));
    await waitFor(() => expect(h.placeBet).toHaveBeenCalledTimes(1));
    expect(h.placeBet).toHaveBeenCalledWith({ roundId: 20807, choices: { '101': 1, '102': 2, '103': 3, '104': 1, '105': 2 } }, 100000);
    await screen.findByText('You already bet this round. Your picks stay fixed until the end.');
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /^Bet$/ })).toBeNull();
    expect(screen.getByText('Bet placed. Good luck!')).toBeTruthy(); // toast
    expect(screen.getByTestId('bet-pot').textContent).toBe('100,000'); // the new round came inside the answer
    expect(screen.getAllByText(/^Your pick: /)).toHaveLength(5);
    expect(screen.getByText('Your pick: 1 · Alpha 1 win')).toBeTruthy();
    expect(h.betRound).toHaveBeenCalledTimes(1); // no second GET needed
    await waitFor(() => expect(readHint()?.bet).toBe(true)); // Home stops suggesting it
  });
  it('a double tap on the confirm button sends once, even while the first call is still running', async () => {
    let release: (v: unknown) => void = () => undefined;
    h.placeBet.mockReturnValue(new Promise((r) => (release = r)));
    wrap();
    await screen.findAllByTestId('bet-game');
    pickAll();
    fireEvent.click(betBtn());
    await waitFor(() => expect(sheet()).not.toBeNull());
    const go = within(sheet() as HTMLElement).getByRole('button', { name: 'Bet 100,000' });
    fireEvent.click(go);
    fireEvent.click(go);
    fireEvent.click(go);
    expect(h.placeBet).toHaveBeenCalledTimes(1);
    expect(within(sheet() as HTMLElement).getByRole('button', { name: 'Betting…' })).toBeTruthy();
    release({ success: true, resultObjects: { betRound: bet(mkRound(), [1, 2, 3, 1, 2]) } });
    await screen.findByText(/You already bet this round/);
    expect(h.placeBet).toHaveBeenCalledTimes(1);
  });
  it('without the new round in the answer the screen reloads the round (one extra GET)', async () => {
    h.placeBet.mockResolvedValue({ success: true });
    wrap();
    await screen.findAllByTestId('bet-game');
    pickAll();
    h.betRound.mockResolvedValue(bet(mkRound(), [1, 2, 3, 1, 2]));
    fireEvent.click(betBtn());
    await waitFor(() => expect(sheet()).not.toBeNull());
    fireEvent.click(within(sheet() as HTMLElement).getByRole('button', { name: 'Bet 100,000' }));
    await screen.findByText(/You already bet this round/);
    expect(h.betRound).toHaveBeenCalledTimes(2);
  });
});

describe('errors stay inside the sheet', () => {
  async function toSheet() {
    wrap();
    await screen.findAllByTestId('bet-game');
    pickAll();
    fireEvent.click(betBtn());
    await waitFor(() => expect(sheet()).not.toBeNull());
    return within(sheet() as HTMLElement);
  }

  it('428 shows the REAL price, asks again and never re-sends by itself; the next tap sends the new price', async () => {
    h.placeBet.mockRejectedValueOnce(new ApiError(428, 'confirmation required', { error: 'confirmation required', price: 120000 }));
    const s = await toSheet();
    fireEvent.click(s.getByRole('button', { name: 'Bet 100,000' }));
    await waitFor(() => expect(s.getByTestId('bet-error').textContent).toMatch(/now 120,000/));
    expect(h.placeBet).toHaveBeenCalledTimes(1); // no automatic second call
    await new Promise((r) => setTimeout(r, 50));
    expect(h.placeBet).toHaveBeenCalledTimes(1);
    expect(sheet()).not.toBeNull();
    expect(s.getByTestId('bet-sheet-stake').textContent).toBe('120,000');
    expect(s.getByTestId('bet-sheet-balance').textContent).toBe('1,000,000 → 880,000');
    fireEvent.click(s.getByRole('button', { name: 'Bet 120,000' }));
    await waitFor(() => expect(h.placeBet).toHaveBeenCalledTimes(2));
    expect(h.placeBet.mock.calls[1][1]).toBe(120000); // the stake header is the real price now
    await screen.findByText(/You already bet this round/);
  });
  it('409 ("the round changed, reload") stays in the sheet with a reload button; reload clears the picks and re-reads the round', async () => {
    h.placeBet.mockRejectedValueOnce(new ApiError(409, 'the round changed, reload'));
    const s = await toSheet();
    fireEvent.click(s.getByRole('button', { name: 'Bet 100,000' }));
    await waitFor(() => expect(s.getByTestId('bet-error').textContent).toBe('the round changed, reload'));
    expect(sheet()).not.toBeNull();
    h.betRound.mockResolvedValue(mkRound({ betRoundID: 20808, round: 3 }));
    fireEvent.click(s.getByRole('button', { name: 'Reload the round' }));
    await screen.findByText('Round 3');
    expect(h.betRound).toHaveBeenCalledTimes(2);
    expect(sheet()).toBeNull();
    expect(screen.getByTestId('bet-progress').textContent).toBe('0 of 5 matches chosen');
  });
  it('the game\'s own text (success:false) is shown verbatim and the sheet stays open for another try', async () => {
    h.placeBet.mockResolvedValueOnce({ success: false, errorMessage: 'You have to bet on all matches!' });
    const s = await toSheet();
    fireEvent.click(s.getByRole('button', { name: 'Bet 100,000' }));
    await waitFor(() => expect(s.getByTestId('bet-error').textContent).toBe('The game answered: You have to bet on all matches!'));
    expect(sheet()).not.toBeNull();
    expect((s.getByRole('button', { name: 'Bet 100,000' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText(/You already bet this round/)).toBeNull();
  });
  it('a network failure says there was no clear answer and offers a reload (the bet may or may not be recorded)', async () => {
    h.placeBet.mockRejectedValueOnce(new ApiError(0, 'network'));
    const s = await toSheet();
    fireEvent.click(s.getByRole('button', { name: 'Bet 100,000' }));
    await waitFor(() => expect(s.getByTestId('bet-error').textContent).toMatch(/no clear answer/));
    expect(s.getByRole('button', { name: 'Reload the round' })).toBeTruthy();
    expect(h.placeBet).toHaveBeenCalledTimes(1);
  });
  it('a balance that is known and lower than the stake blocks the confirm button and says so; the game is not asked', async () => {
    h.economy.mockResolvedValue({ funds: 50000, balance: 50000, bids: 0, events: [] });
    const s = await toSheet();
    await waitFor(() => expect(s.getByText('You do not have enough money for this bet (100,000).')).toBeTruthy());
    const go = s.getByRole('button', { name: 'Bet 100,000' }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    fireEvent.click(go);
    expect(h.placeBet).not.toHaveBeenCalled();
  });
  it('an unknown balance (economy fails) does not block: the game checks the money', async () => {
    h.economy.mockRejectedValue(new ApiError(500, 'boom'));
    const s = await toSheet();
    await waitFor(() => expect(s.getByTestId('bet-sheet-balance').textContent).toBe('Balance not available'));
    expect((s.getByRole('button', { name: 'Bet 100,000' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('read-only views', () => {
  it('already bet: my picks as words, no radios, no Bet button, no placeBet', async () => {
    h.betRound.mockResolvedValue(bet(mkRound({ betCount: 3 }), [1, 2, 3, 1, 2]));
    wrap();
    await screen.findByText('You already bet this round. Your picks stay fixed until the end.');
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /^Bet$/ })).toBeNull();
    expect(screen.getAllByText('Your pick: X · Draw')).toHaveLength(2);
    expect(screen.getByText('Your pick: 2 · Beta 3 win')).toBeTruthy();
    expect(screen.getByTestId('bet-pot').textContent).toBe('100,000');
    expect(calls().every((f) => f.mock.calls.length === 0)).toBe(true);
  });
  it('closed and not bet: says so and shows "No pick"', async () => {
    h.betRound.mockResolvedValue(mkRound({ betable: false }));
    wrap();
    await screen.findByText('Betting for this round has closed and you did not bet.');
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getAllByText('No pick')).toHaveLength(5);
  });
  it('the deadline passing while I look turns the open round into a read-only one', async () => {
    h.betRound.mockResolvedValue(mkRound({ betStop: new Date(Date.now() - 60_000).toISOString() }));
    wrap();
    await screen.findByText('Betting for this round has closed and you did not bet.');
    expect(screen.getByText('Closed')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Bet$/ })).toBeNull();
  });
  it('a played round: result per match, hit / miss in words, the winners table with my team highlighted, and what my team won', async () => {
    h.betRound.mockResolvedValue(playedLast());
    wrap();
    await screen.findByText('This round has been played.');
    expect(screen.getAllByText(/^Result: /)).toHaveLength(5);
    expect(screen.getByText('Result: 2 – 1')).toBeTruthy();
    expect(screen.getAllByText('You got it')).toHaveLength(3);
    expect(screen.getAllByText(/You missed/)).toHaveLength(2);
    const table = screen.getAllByTestId('bet-winners')[0];
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3); // header + 2 winners
    expect(within(rows[2]).getByText('Rovers United')).toBeTruthy();
    expect(rows[2].getAttribute('aria-current')).toBe('true');
    expect(within(rows[2]).getByText('Your team')).toBeTruthy(); // not colour only
    expect(rows[1].getAttribute('aria-current')).toBeNull();
    expect(screen.getAllByTestId('bet-won')[0].textContent).toBe('Your team won 300,000.');
    expect(screen.getAllByTestId('bet-hits')[0].textContent).toBe('You got 3 of 5 right');
  });
  it('no round at all: an honest empty state, no cards', async () => {
    h.betRound.mockResolvedValue(NONE);
    wrap();
    await screen.findByText('There is no open bet round right now.');
    expect(screen.queryAllByTestId('bet-game')).toHaveLength(0);
    expect(screen.getByText('There is no previous round yet.')).toBeTruthy();
  });
  it('a failed load shows the error with a retry, and nothing is sent', async () => {
    h.betRound.mockRejectedValueOnce(new ApiError(500, 'boom'));
    wrap();
    await screen.findByText('boom');
    h.betRound.mockResolvedValue(mkRound());
    fireEvent.click(screen.getByRole('button')); // the retry button of the error block
    await screen.findAllByTestId('bet-game');
    expect(h.placeBet).not.toHaveBeenCalled();
  });
});

describe('previous round (lastBetRound)', () => {
  it('shows my picks against the real results, how many I got right, the winners and what I won', async () => {
    h.lastBetRound.mockResolvedValue(playedLast());
    wrap();
    await screen.findAllByTestId('bet-game');
    const last = within(screen.getByTestId('bet-last'));
    await last.findByText('You got 3 of 5 right');
    expect(last.getAllByText(/^Result: /)).toHaveLength(5);
    expect(last.getByText('Result: 0 – 0')).toBeTruthy();
    expect(last.getAllByText('You got it')).toHaveLength(3);
    expect(last.getByText('Your team won 300,000.')).toBeTruthy();
    expect(last.getByText('Other FC')).toBeTruthy();
    expect(last.getByText('Round 1 · Pot: 900,000')).toBeTruthy();
  });
  it('none yet: says so', async () => {
    wrap();
    await screen.findAllByTestId('bet-game');
    expect(within(screen.getByTestId('bet-last')).getByText('There is no previous round yet.')).toBeTruthy();
  });
  it('a failed previous round does not break the open round', async () => {
    h.lastBetRound.mockRejectedValue(new ApiError(500, 'last failed'));
    wrap();
    await screen.findAllByTestId('bet-game');
    await within(screen.getByTestId('bet-last')).findByText('last failed');
    expect(cards()).toHaveLength(5);
  });
});
