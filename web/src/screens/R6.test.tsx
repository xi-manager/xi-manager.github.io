// Round 6 screens with the real-shape fixtures: finances, sponsor, league news, cup, history, youth, press, bell, "what is missing".
// Each screen: loading, empty, error, data (and the validation / write rules where there are any).
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import economyFx from '../../fixtures/economy.json';
import sponsorFx from '../../fixtures/sponsor.json';
import leagueLogFx from '../../fixtures/leagueLog.json';
import cupFx from '../../fixtures/cup.json';
import historyFx from '../../fixtures/transferHistory.json';
import youthFx from '../../fixtures/youth.json';
import pressFx from '../../fixtures/pressList.json';
import teamLogFx from '../../fixtures/teamLog.json';

const h = vi.hoisted(() => ({
  fail: {} as Record<string, boolean>,
  economy: null as unknown,
  sponsor: null as unknown,
  leagueLog: null as unknown,
  cup: null as unknown,
  history: null as unknown,
  bids: null as unknown,
  youth: null as unknown,
  press: null as unknown,
  teamLog: null as unknown,
  fixture: null as unknown,
  squadCount: 16,
  saveYouth: [] as unknown[],
  promoted: [] as unknown[],
  promoteResult: { success: true } as { success: boolean; errorMessage?: string },
}));

const get = (key: string, value: unknown) => {
  if (h.fail[key]) throw new Error(`${key} down`);
  return structuredClone(value);
};

vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  return {
    ...m,
    api: {
      economy: async () => get('economy', h.economy),
      checkSponsorActivity: async () => get('sponsor', h.sponsor),
      leagueLog: async () => get('leagueLog', h.leagueLog),
      cup: async () => get('cup', h.cup),
      transferHistory: async () => get('history', h.history),
      bids: async () => get('bids', h.bids),
      youth: async () => get('youth', h.youth),
      saveYouthAcademy: async (body: unknown) => {
        h.saveYouth.push(structuredClone(body));
        return { success: true };
      },
      promoteYouth: async (id: unknown) => {
        h.promoted.push(id);
        return h.promoteResult;
      },
      squad: async () => ({ playerList: Array.from({ length: h.squadCount }, (_, i) => ({ playerId: i + 1 })) }),
      pressList: async () => get('press', h.press),
      teamLog: async (g: number) => get('teamLog', (teamLogFx as unknown as Record<string, unknown>)[String(g)] ?? { entries: [] }),
      fixture: async () => get('fixture', h.fixture),
    },
  };
});
vi.mock('../state/session', () => ({ useSession: () => ({ session: { authenticated: true, teams: [], activeTeamId: 1000001 } }) }));

import { I18nProvider } from '../i18n';
import { resetFaceCache, setFaceFetcher } from '../domain/faceCache';
import { BellPanel } from '../components/BellPanel';
import { PositionChart } from '../components/PositionChart';
import { Finance, Sponsor } from './Office';
import { Cup, LeagueNews } from './LeagueExtra';
import { History } from './History';
import { Youth } from './Youth';
import { Press } from './Press';
import { More, Todo } from './More';

const wrap = (ui: ReactElement) =>
  render(
    <I18nProvider initial="en">
      <MemoryRouter>{ui}</MemoryRouter>
    </I18nProvider>,
  );

beforeEach(() => {
  resetFaceCache();
  setFaceFetcher(async () => ({ items: [] }));
  h.fail = {};
  h.economy = structuredClone(economyFx);
  h.sponsor = { ...structuredClone(sponsorFx), nextDate: new Date(Date.now() + 3 * 86_400_000).toISOString() };
  h.leagueLog = structuredClone(leagueLogFx);
  h.cup = structuredClone(cupFx);
  h.history = structuredClone(historyFx);
  h.bids = { bidsList: [], evaluatedPlayerList: [], directBidsList: [], directOffersList: [], playersForSaleList: [] };
  h.youth = structuredClone(youthFx);
  h.press = structuredClone(pressFx);
  h.fixture = { rounds: [] };
  h.squadCount = 16;
  h.saveYouth = [];
  h.promoted = [];
  h.promoteResult = { success: true };
});
afterEach(() => {
  cleanup();
  setFaceFetcher(null);
});

describe('Escritório > Finanças', () => {
  it('loading, then the balance, the two charts and the movements grouped by day', async () => {
    wrap(<Finance />);
    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
    expect((await screen.findByTestId('fin-balance')).textContent).toBe('87,405,751');
    expect(screen.getByRole('img', { name: 'Balance over time. Balance at the end of each day, from 86,880,751 to 87,405,751.' })).toBeTruthy();
    expect(screen.getByRole('img', { name: /^Income and expenses by type\./ })).toBeTruthy();
    expect(screen.getByText('7 movements')).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(4); // one heading per day
    expect(screen.getByText('Money from the main sponsor')).toBeTruthy();
    expect(screen.getByText('Balance before the oldest movement: 85,380,751')).toBeTruthy();
  });

  it('the chart has a real table as its alternative', async () => {
    wrap(<Finance />);
    await screen.findByTestId('fin-balance');
    const fig = screen.getByText('Balance over time', { selector: 'figcaption' }).closest('figure') as HTMLElement;
    fireEvent.click(within(fig).getByRole('button', { name: 'Show table' }));
    const table = within(fig).getByRole('table', { name: 'Balance over time' });
    expect(within(table).getAllByRole('row')).toHaveLength(1 + 4); // head + one row per day
  });

  it('filter by type narrows the list but not the chart', async () => {
    wrap(<Finance />);
    await screen.findByTestId('fin-balance');
    fireEvent.change(screen.getByLabelText('Type of movement'), { target: { value: '6' } });
    expect(screen.getByText('3 movements')).toBeTruthy();
    expect(screen.getByText('Ordered form training x 9')).toBeTruthy();
    expect(screen.queryByText('Money from the main sponsor')).toBeNull();
    expect(screen.getByRole('img', { name: /^Balance over time\./ })).toBeTruthy();
    const options = Array.from((screen.getByLabelText('Type of movement') as HTMLSelectElement).options).map((o) => o.textContent);
    expect(options[0]).toBe('All types');
    expect(options).toContain('Type 3 · Sponsor activity (3)');
  });

  it('income and expenses are not colour only: signs and hidden words', async () => {
    wrap(<Finance />);
    await screen.findByTestId('fin-balance');
    const row = screen.getByText('Ordered form training x 2').closest('li') as HTMLElement;
    expect(row.textContent).toContain('−');
    expect(within(row).getByText('Expenses', { exact: false })).toBeTruthy();
  });

  it('empty and error states', async () => {
    h.economy = { funds: 5, balance: 5, bids: 0, events: [] };
    wrap(<Finance />);
    expect(await screen.findByText('No movements')).toBeTruthy();
    cleanup();
    h.fail.economy = true;
    wrap(<Finance />);
    expect(await screen.findByText('economy down')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('Escritório > Patrocínio', () => {
  it('shows the pot, the limit, the next date and a countdown; with money in the pot the button is on and the game decides', async () => {
    wrap(<Sponsor />);
    expect((await screen.findByTestId('sp-pot')).textContent).toBe('450,000');
    expect(screen.getByTestId('sp-max').textContent).toBe('450,000');
    expect(screen.getByTestId('sp-staff').textContent).toBe('No Economist');
    expect(screen.getByRole('timer')).toBeTruthy();
    const btn = screen.getByRole('button', { name: 'Collect sponsor money' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    expect(screen.getByTestId('sp-why').textContent).toContain('if it is too early the game says when');
    expect(screen.getByText(/XI Manager never shows ads/)).toBeTruthy();
  });

  it('an empty pot before the date: the button is off and says when it opens', async () => {
    h.sponsor = { ...structuredClone(sponsorFx), econ: 0, nextDate: new Date(Date.now() + 3 * 86_400_000).toISOString() };
    wrap(<Sponsor />);
    await screen.findByTestId('sp-pot');
    expect((screen.getByRole('button', { name: 'Collect sponsor money' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('sp-why').textContent).toMatch(/^Available from /);
  });

  it('after the date the button is on (the write is verified)', async () => {
    h.sponsor = { ...structuredClone(sponsorFx), nextDate: new Date(Date.now() - 3600_000).toISOString() };
    wrap(<Sponsor />);
    await screen.findByTestId('sp-pot');
    expect((screen.getByRole('button', { name: 'Collect sponsor money' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText('The date has passed: the game should let you collect now.')).toBeTruthy();
  });

  it('unknown date, unknown answer and error', async () => {
    h.sponsor = { ...structuredClone(sponsorFx), nextDate: '0001-01-01T00:00:00+01:00' };
    wrap(<Sponsor />);
    expect(await screen.findByText('The game did not give the date of the next collection.')).toBeTruthy();
    cleanup();
    h.sponsor = { something: 'new' };
    wrap(<Sponsor />);
    expect(await screen.findByText('Sponsor: the game returned data that XI Manager does not show yet.')).toBeTruthy();
    cleanup();
    h.fail.sponsor = true;
    wrap(<Sponsor />);
    expect(await screen.findByText('sponsor down')).toBeTruthy();
  });
});

describe('Liga > Notícias', () => {
  it('a timeline grouped by day with team links, the player card and the game own price words', async () => {
    wrap(<LeagueNews />);
    expect(await screen.findByText('New manager')).toBeTruthy();
    expect(screen.getAllByText('Signing', { selector: '.chip' })).toHaveLength(2);
    expect(screen.getAllByText('Departure', { selector: '.chip' })).toHaveLength(2);
    // a team of another manager links to its page; my own team is plain text
    expect(screen.getAllByRole('link', { name: 'See opponent: Delta FC' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'See opponent: Rovers United' })).toBeNull();
    expect(screen.getAllByText('Jimi Lani').length).toBeGreaterThanOrEqual(1); // the sentence and the player card of the signing
    expect(screen.getByText('Price 478,000')).toBeTruthy();
    expect(screen.getByText('From youth academy')).toBeTruthy();
    expect(screen.getByText('Sacked')).toBeTruthy();
    expect(screen.getByText('Quit')).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(3); // days
  });

  it('empty, unknown and error', async () => {
    h.leagueLog = { entries: [] };
    wrap(<LeagueNews />);
    expect(await screen.findByText('No league news')).toBeTruthy();
    cleanup();
    h.leagueLog = { hello: 1 };
    wrap(<LeagueNews />);
    expect(await screen.findByText('News: the game returned data that XI Manager does not show yet.')).toBeTruthy();
    cleanup();
    h.fail.leagueLog = true;
    wrap(<LeagueNews />);
    expect(await screen.findByText('leagueLog down')).toBeTruthy();
  });
});

describe('Taça', () => {
  it('the real empty model says there is no cup in this league', async () => {
    wrap(<Cup />);
    expect(await screen.findByText('No cup in this league')).toBeTruthy();
  });

  it('a cup shows its numbers, the current round and the next one', async () => {
    const game = (id: number, h1: [number, string], a1: [number, string], played: boolean) => ({
      gameId: id,
      date: '2027-01-02T20:00:00+01:00',
      played,
      homeTeam: { id: h1[0], name: h1[1] },
      awayTeam: { id: a1[0], name: a1[1] },
      ...(played ? { homeTeamScore: { FulltimeScore: 2 }, awayTeamScore: { FulltimeScore: 1 } } : {}),
    });
    h.cup = {
      ...structuredClone(cupFx),
      season: 4,
      noRounds: 3,
      noTeams: 8,
      twoLegs: true,
      startDate: '2027-01-01T00:00:00+01:00',
      endDate: '2027-01-20T00:00:00+01:00',
      round: { games: [game(1, [1000001, 'Rovers United'], [1000006, 'Sentinel Sounders'], true)], type: 1, played: true, order: 1 },
      nextRound: { games: [game(2, [1000010, 'Harbor Town'], [1000015, 'Delta FC'], false)], type: 1, played: false, order: 2 },
    };
    wrap(<Cup />);
    expect(await screen.findByText('Season 4')).toBeTruthy();
    expect(screen.getByText('3 rounds')).toBeTruthy();
    expect(screen.getByText('8 teams')).toBeTruthy();
    expect(screen.getByText('Two legs')).toBeTruthy();
    expect(screen.getAllByRole('link').some((a) => a.getAttribute('href') === '/match/1')).toBe(true); // the played game opens its report
    expect(screen.getByText('Current round')).toBeTruthy();
    expect(screen.getByText('Next round')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See opponent: Harbor Town' })).toBeTruthy();
  });

  it('error', async () => {
    h.fail.cup = true;
    wrap(<Cup />);
    expect(await screen.findByText('cup down')).toBeTruthy();
  });
});

describe('Transferências > Histórico', () => {
  it('summary of free moves, the two lists and the read-only direct offers', async () => {
    wrap(<History />);
    expect((await screen.findByTestId('hist-spent')).textContent).toBe('0');
    expect(screen.getByTestId('hist-earned').textContent).toBe('0');
    expect(screen.getByText('No transfer with a price in this history.')).toBeTruthy();
    expect(screen.getByText('The game does not say the other club of each transfer.')).toBeTruthy();
    expect(screen.getByRole('img', { name: /^Moves per month\./ })).toBeTruthy();
    // incoming tab first: 4 players
    const incoming = screen.getByRole('list', { name: 'Incoming' });
    expect(within(incoming).getAllByRole('listitem')).toHaveLength(4);
    fireEvent.click(screen.getByRole('radio', { name: 'Outgoing (6)' }));
    const outgoing = screen.getByRole('list', { name: 'Outgoing' });
    expect(within(outgoing).getAllByRole('listitem')).toHaveLength(6);
    expect(within(outgoing).getByText('Müjdat Arican')).toBeTruthy();
    expect(within(outgoing).getAllByText('Free').length).toBe(6);
    fireEvent.click(screen.getByRole('radio', { name: 'Direct offers' }));
    expect(screen.getAllByText('No direct offers right now.')).toHaveLength(2);
    expect(screen.getByText('Read only: XI Manager does not make or answer direct offers yet.')).toBeTruthy();
  });

  it('paid deals fill the summary and the best deals', async () => {
    const base = (name: string, price: number, skill: number, deadline: string, type: number) => ({ deadline, transferId: 0, price, playerId: Math.round(price + skill), transferType: type, skill, specialSkills: [], name: { fullName: name }, prefPlayPosition: { id: 3, shortName: 'MF' }, age: 24 });
    h.history = {
      boughtPlayerList: [base('Cheap Buy', 100_000, 7, '2026-10-15T12:00:00Z', 1), base('Dear Buy', 400_000, 7, '2026-11-15T12:00:00Z', 1)],
      gonePlayerList: [base('Big Sale', 900_000, 9, '2026-11-17T12:00:00Z', 3)],
    };
    wrap(<History />);
    expect((await screen.findByTestId('hist-spent')).textContent).toBe('500,000');
    expect(screen.getByTestId('hist-earned').textContent).toBe('900,000');
    expect(within(screen.getByTestId('hist-best-sale')).getByText('Big Sale')).toBeTruthy();
    expect(within(screen.getByTestId('hist-best-buy')).getByText('Cheap Buy')).toBeTruthy();
    expect(screen.getByRole('img', { name: /^Money per month\./ })).toBeTruthy();
  });

  it('long lists are paged by 30', async () => {
    const gone = Array.from({ length: 70 }, (_, i) => ({ deadline: `2026-0${(i % 9) + 1}-15T12:00:00Z`, transferId: 0, price: 0, playerId: 1000 + i, transferType: 3, specialSkills: [], name: { fullName: `Player ${i}` }, prefPlayPosition: { id: 2, shortName: 'D' }, age: 30 }));
    h.history = { boughtPlayerList: [], gonePlayerList: gone };
    wrap(<History />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Outgoing (70)' }));
    expect(within(screen.getByRole('list', { name: 'Outgoing' })).getAllByRole('listitem')).toHaveLength(30);
    fireEvent.click(screen.getByRole('button', { name: 'Show more (40 left)' }));
    expect(within(screen.getByRole('list', { name: 'Outgoing' })).getAllByRole('listitem')).toHaveLength(60);
    fireEvent.click(screen.getByRole('button', { name: 'Show more (10 left)' }));
    expect(within(screen.getByRole('list', { name: 'Outgoing' })).getAllByRole('listitem')).toHaveLength(70);
    expect(screen.queryByRole('button', { name: /^Show more/ })).toBeNull();
  });

  it('empty and error', async () => {
    h.history = { gonePlayerList: [], boughtPlayerList: [] };
    wrap(<History />);
    expect(await screen.findByText('No transfers')).toBeTruthy();
    cleanup();
    h.fail.history = true;
    wrap(<History />);
    expect(await screen.findByText('history down')).toBeTruthy();
  });
});

describe('Jovens', () => {
  it('shows the academy, the cost of each level and the youth waiting with the deadline', async () => {
    wrap(<Youth />);
    expect(await screen.findByText('Academy level: 1')).toBeTruthy();
    expect(screen.getByText(/3 days ago/)).toBeTruthy();
    expect(screen.getAllByRole('radio', { name: /econ|None|0/ }).length).toBeGreaterThanOrEqual(7);
    expect(screen.getByText('Charged by the game later; period unknown.')).toBeTruthy();
    expect(screen.getByText('Alpay Kayan')).toBeTruthy();
    expect(screen.getByText(/^Deadline: /)).toBeTruthy();
  });

  it('saving the investment POSTs the whole model with only investmentId and talentTypeId changed', async () => {
    wrap(<Youth />);
    await screen.findByText('Academy level: 1');
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/150,000/));
    fireEvent.click(screen.getByRole('radio', { name: 'D' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(h.saveYouth).toHaveLength(0); // U1: a confirmation sheet with the amount comes first, nothing is sent yet
    const dlg = screen.getByRole('dialog');
    expect(within(dlg).getByRole('button', { name: 'Save and invest 150,000' })).toBeTruthy(); // the sheet names the amount
    fireEvent.click(within(dlg).getByRole('button', { name: 'Save and invest 150,000' }));
    await waitFor(() => expect(h.saveYouth).toHaveLength(1));
    const body = h.saveYouth[0] as Record<string, unknown>;
    expect(body.investmentId).toBe(3);
    expect(body.talentTypeId).toBe(2);
    expect({ ...body, investmentId: 0, talentTypeId: 0 }).toEqual(youthFx);
  });

  it('promote: the confirmation sheet shows the cost, the player and the squad change; the POSTed body is the bare player id', async () => {
    wrap(<Youth />);
    fireEvent.click(await screen.findByRole('button', { name: 'Promote Alpay Kayan' }));
    const dlg = screen.getByRole('dialog');
    expect(within(dlg).getByText('Cost: 30,000 (game money, charged now).')).toBeTruthy();
    expect(within(dlg).getByText('Squad: 16 → 17 players.')).toBeTruthy();
    expect(within(dlg).getByText('Alpay Kayan')).toBeTruthy();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Promote for 30,000' }));
    await waitFor(() => expect(h.promoted).toEqual([61472184]));
    expect(typeof h.promoted[0]).toBe('number');
  });

  it('promote is refused when the funds are not enough', async () => {
    h.economy = { funds: 20_000, balance: 20_000, bids: 0, events: [] };
    wrap(<Youth />);
    fireEvent.click(await screen.findByRole('button', { name: 'Promote Alpay Kayan' }));
    const dlg = screen.getByRole('dialog');
    expect(within(dlg).getByText('Not enough funds: you have 20,000.')).toBeTruthy();
    expect((within(dlg).getByRole('button', { name: 'Promote for 30,000' }) as HTMLButtonElement).disabled).toBe(true);
    expect(h.promoted).toEqual([]);
  });

  it('the server message of a refused promotion is shown verbatim inside the sheet', async () => {
    h.promoteResult = { success: false, errorMessage: 'Youth player not found.' };
    wrap(<Youth />);
    fireEvent.click(await screen.findByRole('button', { name: 'Promote Alpay Kayan' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Promote for 30,000' }));
    expect((await screen.findByTestId('promote-error')).textContent).toBe('Youth player not found.');
  });

  it('empty and error', async () => {
    h.youth = { ...structuredClone(youthFx), youths: [] };
    wrap(<Youth />);
    expect(await screen.findByText('No youngsters waiting')).toBeTruthy();
    cleanup();
    h.fail.youth = true;
    wrap(<Youth />);
    expect(await screen.findByText('youth down')).toBeTruthy();
  });
});

describe('Imprensa (list and article)', () => {
  it('lists the articles; the composer is on (round 6e) but nothing can be sent while it is empty', async () => {
    wrap(<Press />);
    expect(await screen.findByRole('button', { name: 'Read article: Vitória' })).toBeTruthy();
    expect((screen.getByLabelText('Title') as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByLabelText('Text') as HTMLTextAreaElement).disabled).toBe(false);
    expect((screen.getByRole('button', { name: 'Publish' }) as HTMLButtonElement).disabled).toBe(true);
    // a post made of one repeated character is collapsed in the list
    expect(screen.getAllByText(/€€€… \(×\d+\)/).length).toBeGreaterThan(0);
  });

  it('the article opens in a sheet with its paragraphs and comments; comment stays off until there is text', async () => {
    wrap(<Press />);
    fireEvent.click(await screen.findByRole('button', { name: 'Read article: Opposition Getting Tougher' }));
    const dlg = screen.getByRole('dialog');
    expect(within(dlg).getAllByText(/heaped praise|fortunate in the recent matches/).length).toBe(2); // two paragraphs from <br />
    expect(within(dlg).getByText('Good luck this season!')).toBeTruthy();
    expect((within(dlg).getByRole('button', { name: 'Comment' }) as HTMLButtonElement).disabled).toBe(true);
    expect(dlg.querySelector('br')).toBeNull(); // never injected as HTML
  });

  it('empty, unknown and error', async () => {
    h.press = { press: [], bonusStatus: {} };
    wrap(<Press />);
    expect(await screen.findByText('No press news')).toBeTruthy();
    cleanup();
    h.press = { whatever: 1 };
    wrap(<Press />);
    expect(await screen.findByText('Press: the game returned data that XI Manager does not show yet.')).toBeTruthy();
    cleanup();
    h.fail.press = true;
    wrap(<Press />);
    expect(await screen.findByText('press down')).toBeTruthy();
  });
});

describe('Sino: avisos do jogo', () => {
  const unseen = [{ gameId: 7, played: true, date: '2026-12-24T20:00:00+01:00', homeTeam: { id: 1, name: 'A' }, awayTeam: { id: 2, name: 'B' }, homeTeamScore: { FulltimeScore: 1 }, awayTeamScore: { FulltimeScore: 0 } }];

  it('opens on the first group with new alerts and shows the game text in plain language; mark-as-read is on', async () => {
    wrap(<BellPanel unseen={unseen as never} counts={{ 200: 1, 310: 1 }} onClose={() => undefined} onChanged={() => undefined} />);
    expect(screen.getAllByRole('link').some((a) => a.getAttribute('href') === '/match/7')).toBe(true); // the unseen game opens its report
    expect(screen.getByRole('radio', { name: 'Market (1)' }).getAttribute('aria-checked')).toBe('true');
    expect(await screen.findByText('Recommended player')).toBeTruthy();
    expect(screen.getByText('Justino Norte')).toBeTruthy(); // [PLAYER1] filled from data
    expect(screen.getByText('New')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Mark as read' }) as HTMLButtonElement).disabled).toBe(false); // verified on the real game (round 6d)
    expect(screen.getByText('Other alerts by type (no list yet): 200: 1')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Squad' }));
    expect(await screen.findByText('No alerts in this group.')).toBeTruthy();
  });
});

describe('Posição por ronda', () => {
  const T = (id: number, name: string) => ({ id, name });
  const g = (gameId: number, hm: ReturnType<typeof T>, aw: ReturnType<typeof T>, hs: number | null, as: number | null) => ({ gameId, date: '2027-01-01T20:00:00+01:00', played: hs !== null, homeTeam: hm, awayTeam: aw, ...(hs !== null ? { homeTeamScore: { FulltimeScore: hs }, awayTeamScore: { FulltimeScore: as } } : {}) });

  it('draws the line from the fixture results, with its table alternative', async () => {
    const [A, B] = [T(1000001, 'Rovers United'), T(2, 'B')];
    h.fixture = { rounds: [{ name: '1', order: 1, games: [g(1, A, B, 0, 1)] }, { name: '2', order: 2, games: [g(2, B, A, 0, 2)] }] };
    wrap(<PositionChart teamId={1000001} />);
    expect(await screen.findByRole('img', { name: 'League position by round. Position of your team after each played round, from 2 to 1.' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show table' }));
    expect(screen.getByRole('table', { name: 'League position by round' })).toBeTruthy();
  });

  it('nothing played yet: a calm note', async () => {
    h.fixture = { rounds: [{ name: '1', order: 1, games: [g(1, T(1000001, 'Rovers United'), T(2, 'B'), null, null)] }] };
    wrap(<PositionChart teamId={1000001} />);
    expect(await screen.findByText('No rounds played yet to draw the position.')).toBeTruthy();
  });
});

describe('Mais e "O que falta"', () => {
  it('the hub has no "coming soon" left; what will not be built has a reason and no link', () => {
    wrap(<More />);
    expect(screen.queryByText('Coming soon')).toBeNull();
    const out = screen.getByRole('heading', { name: 'Out of scope' }).closest('section') as HTMLElement;
    expect(within(out).queryByText('Betting')).toBeNull(); // round 7e: betting exists now, so it is no longer "out of scope"
    expect(within(out).getByText('X-Coin shop')).toBeTruthy();
    expect(within(out).getByText('Not available')).toBeTruthy();
    expect(within(out).getByText('Never')).toBeTruthy();
    expect(within(out).queryAllByRole('link')).toHaveLength(0);
    expect(screen.getByRole('link', { name: /What is missing/ }).getAttribute('href')).toBe('/more/todo');
  });

  it('the honest list: groups, items and reasons', () => {
    wrap(<Todo />);
    expect(screen.getByRole('heading', { name: 'Planned' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Needs verification or approval' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Out of scope' })).toBeTruthy();
    const item = screen.getByTestId('todo-directOffers');
    expect(item.textContent).toContain('Direct offers');
    expect(item.textContent).toContain('Why:');
    // done in round 6d / 6e: no longer listed
    for (const id of ['sponsorCollect', 'readNotifications', 'training', 'teamEditor', 'subsConditions', 'shieldKit', 'pressWrite', 'rename']) expect(screen.queryByTestId(`todo-${id}`)).toBeNull();
    // round 7: dashboard, analyser, best XI, history and CSV exist now; what is still open about them is listed instead
    expect(screen.queryByTestId('todo-nextRound')).toBeNull();
    expect(screen.getByTestId('todo-pushAlerts').textContent).toContain('Alerts with the app closed (push)');
    expect(screen.queryByTestId('todo-bestXiExtras')).toBeNull(); // round 7b: the best XI suggests the roles too
    expect(screen.getByTestId('todo-historyBefore').textContent).toContain('Trends from before the server first saw the team');
  });
});
