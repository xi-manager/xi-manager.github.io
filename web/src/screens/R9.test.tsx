// Round 6d screens with real-shape data: sponsor collect, mark as read, training camp, team editor and the admin inbox.
// Bodies are checked exactly as the real game wants them (docs/API_NOTES.md 2i).
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import squadFx from '../../fixtures/squad.json';
import sponsorFx from '../../fixtures/sponsor.json';
import teamLogFx from '../../fixtures/teamLog.json';

type Res = { success: boolean; errorMessage?: string; infoMessage?: string; resultObjects?: unknown };

const h = vi.hoisted(() => ({
  squad: null as unknown,
  economy: null as unknown,
  sponsor: null as unknown,
  teamLog: null as unknown,
  trainResult: { success: true, resultObjects: { boostDate: '2999-01-01T11:00:00+01:00' } } as Res,
  trained: [] as unknown[],
  collectResult: { success: true } as Res,
  collectPosts: [] as unknown[],
  readResult: { success: true } as Res,
  readCalls: [] as unknown[],
  edit: null as unknown,
  updateResult: { success: true } as Res,
  updates: [] as unknown[],
  admin: null as unknown,
  adminFails: false,
  answerResult: { success: true } as Res,
  answers: [] as unknown[],
  calls: { sponsor: 0, economy: 0, leagueAdmin: 0 },
}));

vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  return {
    ...m,
    api: {
      squad: async () => structuredClone(h.squad),
      economy: async () => {
        h.calls.economy++;
        return structuredClone(h.economy);
      },
      checkSponsorActivity: async () => {
        h.calls.sponsor++;
        return structuredClone(h.sponsor);
      },
      sponsorActivity: async (body: unknown) => {
        h.collectPosts.push(structuredClone(body));
        if (h.collectResult.success) {
          h.sponsor = { ...(h.sponsor as object), econ: 0 };
          h.economy = { ...(h.economy as { balance: number; funds: number }), balance: (h.economy as { balance: number }).balance + 450000 };
        }
        return h.collectResult;
      },
      teamLog: async () => structuredClone(h.teamLog),
      readNotifications: async (group: unknown) => {
        h.readCalls.push(group);
        return h.readResult;
      },
      trainPlayer: async (ids: unknown) => {
        h.trained.push(structuredClone(ids));
        return h.trainResult;
      },
      editTeam: async () => structuredClone(h.edit),
      updateTeam: async (body: unknown) => {
        h.updates.push(structuredClone(body));
        return h.updateResult;
      },
      leagueAdmin: async () => {
        h.calls.leagueAdmin++;
        if (h.adminFails) throw new Error('401');
        return structuredClone(h.admin);
      },
      answerTeamNameChange: async (body: unknown) => {
        h.answers.push(structuredClone(body));
        return h.answerResult;
      },
    },
  };
});
vi.mock('../state/session', () => ({ useSession: () => ({ session: { authenticated: true, teams: [], activeTeamId: 1000001 } }) }));

import { I18nProvider } from '../i18n';
import { resetFaceCache, setFaceFetcher } from '../domain/faceCache';
import { BellPanel } from '../components/BellPanel';
import { NameInbox, TeamEditor } from '../components/TeamEditor';
import { Sponsor } from './Office';
import { Training } from './Training';

const wrap = (ui: ReactElement) =>
  render(
    <I18nProvider initial="en">
      <MemoryRouter>{ui}</MemoryRouter>
    </I18nProvider>,
  );

const eco = (balance: number) => ({ funds: balance, balance, bids: 0, events: [] });
const sponsorRaw = (over: Record<string, unknown> = {}) => ({ ...structuredClone(sponsorFx), nextDate: new Date(Date.now() - 3600_000).toISOString(), ...over });

beforeEach(() => {
  resetFaceCache();
  setFaceFetcher(async () => ({ items: [] }));
  localStorage.clear();
  h.squad = structuredClone(squadFx);
  h.economy = eco(1_000_000);
  h.sponsor = sponsorRaw();
  h.teamLog = structuredClone((teamLogFx as unknown as Record<string, unknown>)['310']);
  h.trainResult = { success: true, resultObjects: { boostDate: '2999-01-01T11:00:00+01:00' } };
  h.trained = [];
  h.collectResult = { success: true };
  h.collectPosts = [];
  h.readResult = { success: true };
  h.readCalls = [];
  h.edit = { id: 1000001, name: 'Rovers United', arena: 'Rovers United Arena', fanclub: 'The Supporters', nameChangeAllowed: true, nameChangeReason: '' };
  h.updateResult = { success: true };
  h.updates = [];
  h.admin = { isAdmin: false };
  h.adminFails = false;
  h.answerResult = { success: true };
  h.answers = [];
  h.calls = { sponsor: 0, economy: 0, leagueAdmin: 0 };
});
afterEach(() => {
  cleanup();
  setFaceFetcher(null);
});

describe('Patrocínio: recolher', () => {
  it('POSTs the model as received, tells how much was collected and loads the sponsor card AND the economy again', async () => {
    const raw = sponsorRaw();
    h.sponsor = raw;
    wrap(<Sponsor />);
    expect((await screen.findByTestId('sp-pot')).textContent).toBe('450,000');
    expect((await screen.findByTestId('sp-funds')).textContent).toBe('1,000,000');
    const sponsorCalls = h.calls.sponsor;
    const economyCalls = h.calls.economy;
    fireEvent.click(screen.getByRole('button', { name: 'Collect sponsor money' }));
    await waitFor(() => expect(h.collectPosts).toHaveLength(1));
    expect(h.collectPosts[0]).toEqual(raw); // the checkSponsorActivity model, nothing removed
    expect((await screen.findByTestId('sp-msg')).textContent).toBe('Sponsor money collected: 450,000.');
    await waitFor(() => expect(screen.getByTestId('sp-funds').textContent).toBe('1,450,000'));
    expect(screen.getByTestId('sp-pot').textContent).toBe('0');
    expect(h.calls.sponsor).toBe(sponsorCalls + 1);
    expect(h.calls.economy).toBe(economyCalls + 1);
  });

  it('too early: the game answers success:false with the next date (resultObjects.DATE) and it is shown, not hidden in a toast', async () => {
    h.sponsor = sponsorRaw({ nextDate: new Date(Date.now() + 5 * 3600_000).toISOString() }); // pot > 0 before the date: the button is on
    h.collectResult = { success: false, infoMessage: 'Next activity [DATE]', resultObjects: { DATE: '2027-01-02T08:00:00+01:00' } };
    wrap(<Sponsor />);
    await screen.findByTestId('sp-pot');
    fireEvent.click(screen.getByRole('button', { name: 'Collect sponsor money' }));
    const msg = await screen.findByTestId('sp-msg');
    expect(msg.textContent).toMatch(/^Not yet: the game only lets you collect from \S/);
    expect(msg.getAttribute('role')).toBe('status');
  });

  it('any other refusal of the game is shown verbatim in an alert', async () => {
    h.collectResult = { success: false, errorMessage: 'The sponsor is busy.' };
    wrap(<Sponsor />);
    await screen.findByTestId('sp-pot');
    fireEvent.click(screen.getByRole('button', { name: 'Collect sponsor money' }));
    const msg = await screen.findByTestId('sp-msg');
    expect(msg.textContent).toBe('The sponsor is busy.');
    expect(msg.getAttribute('role')).toBe('alert');
  });

  it('shows the pot limit and whether the Economist is active, without claiming that waiting gives more', async () => {
    h.sponsor = sponsorRaw({ maxEcon: 1_200_000, gotStaff: true });
    wrap(<Sponsor />);
    expect((await screen.findByTestId('sp-max')).textContent).toBe('1,200,000');
    expect(screen.getByTestId('sp-staff').textContent).toBe('Economist active');
    expect(screen.getByText(/raises this limit/)).toBeTruthy();
  });
});

describe('Sino: marcar como lido', () => {
  const panel = (counts: Record<number, number>, onChanged = () => undefined) => wrap(<BellPanel unseen={[]} counts={counts} onClose={() => undefined} onChanged={onChanged} />);

  it('POSTs the BARE integer group id, then reads the bell counts again', async () => {
    const onChanged = vi.fn();
    panel({ 310: 1 }, onChanged);
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as read' }));
    await waitFor(() => expect(h.readCalls).toEqual([310]));
    expect(typeof h.readCalls[0]).toBe('number');
    expect(JSON.stringify(h.readCalls[0])).toBe('310');
    expect((await screen.findByTestId('nf-msg')).textContent).toBe('Marked as read.');
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('the answer of the game is shown verbatim inside the sheet when it refuses', async () => {
    h.readResult = { success: false, errorMessage: 'Not allowed right now.' };
    const onChanged = vi.fn();
    panel({ 310: 1 }, onChanged);
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as read' }));
    expect((await screen.findByTestId('nf-msg')).textContent).toBe('Not allowed right now.');
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('nothing unread: the button is off and says why', async () => {
    h.teamLog = { ...(h.teamLog as { entries: { read?: boolean }[] }), entries: (h.teamLog as { entries: object[] }).entries.map((e) => ({ ...e, read: true })) };
    panel({});
    const btn = (await screen.findByRole('button', { name: 'Mark as read' })) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(screen.getByText('No new alerts in this group.')).toBeTruthy();
  });
});

describe('Plantel > Treino', () => {
  const box = (name: string) => screen.getByRole('checkbox', { name: `Select ${name}` }) as HTMLInputElement;

  it('lists only the players of my squad, with the cost per player, the funds and the duration the game gives', async () => {
    (h.squad as { trainingDuration?: number }).trainingDuration = 20;
    wrap(<Training />);
    await screen.findByRole('checkbox', { name: 'Select Tümer Kayaci' });
    expect(screen.getAllByRole('checkbox')).toHaveLength((squadFx.playerList as unknown[]).length);
    expect(screen.getByText(/charges 25,000 per player/)).toBeTruthy();
    expect(screen.getByText('Funds: 1,000,000')).toBeTruthy();
    expect(screen.getByText('Duration given by the game: 20.')).toBeTruthy();
    expect(screen.getByTestId('tr-total').textContent).toBe('0 of 18 selected · total 0');
    expect((screen.getByRole('button', { name: 'Order training' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('select, confirm, and the POST body is a JSON ARRAY of ids; the order shows the boost date and a chip', async () => {
    wrap(<Training />);
    await screen.findByRole('checkbox', { name: 'Select Tümer Kayaci' });
    fireEvent.click(box('Tümer Kayaci'));
    expect(screen.getByTestId('tr-total').textContent).toBe('1 of 18 selected · total 25,000');
    fireEvent.click(screen.getByRole('button', { name: 'Order training (1)' }));
    const dlg = screen.getByRole('dialog');
    expect(within(dlg).getByText('1 players × 25,000 = 25,000. Funds afterwards: 975,000.')).toBeTruthy();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Pay 25,000 and train' }));
    await waitFor(() => expect(h.trained).toEqual([[16762508]]));
    expect(Array.isArray(h.trained[0])).toBe(true);
    expect((await screen.findByTestId('tr-chip')).textContent).toBe('Training ordered');
    expect(screen.getAllByText(/the form rises on /).length).toBeGreaterThan(0);
    expect(screen.getByTestId('tr-total').textContent).toBe('0 of 18 selected · total 0'); // selection cleared
  });

  it('two players are sent as an array of two ids, in the order picked', async () => {
    wrap(<Training />);
    await screen.findByRole('checkbox', { name: 'Select Tümer Kayaci' });
    fireEvent.click(box('Adil Meydan'));
    fireEvent.click(box('Tümer Kayaci'));
    fireEvent.click(screen.getByRole('button', { name: 'Order training (2)' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Pay 50,000 and train' }));
    await waitFor(() => expect(h.trained).toEqual([[16960749, 16762508]]));
  });

  it('cannot select more players than the funds allow: the next boxes are off and the reason is written', async () => {
    h.economy = eco(60_000); // 2 players at 25 000
    wrap(<Training />);
    await screen.findByRole('checkbox', { name: 'Select Tümer Kayaci' });
    fireEvent.click(box('Tümer Kayaci'));
    fireEvent.click(box('Adil Meydan'));
    expect(box('Korhan Dirlik').disabled).toBe(true);
    expect(box('Tümer Kayaci').disabled).toBe(false); // a selected one can always be unticked
    expect(screen.getByTestId('tr-block').textContent).toBe('The funds do not cover one more player.');
    fireEvent.click(box('Adil Meydan'));
    expect(box('Korhan Dirlik').disabled).toBe(false);
  });

  it('no funds for even one player: everything is off and it says so', async () => {
    h.economy = eco(10_000);
    wrap(<Training />);
    await screen.findByRole('checkbox', { name: 'Select Tümer Kayaci' });
    expect(box('Tümer Kayaci').disabled).toBe(true);
    expect(screen.getByText('No funds to train even one player.')).toBeTruthy();
  });

  it('the cost is unknown: nothing can be ordered', async () => {
    delete (h.squad as { trainingCost?: number }).trainingCost;
    wrap(<Training />);
    await screen.findByRole('checkbox', { name: 'Select Tümer Kayaci' });
    expect(screen.getByText('The game did not give the training cost: it cannot be ordered.')).toBeTruthy();
    expect(box('Tümer Kayaci').disabled).toBe(true);
  });

  it('a refusal of the game is shown verbatim inside the confirmation sheet, which stays open', async () => {
    h.trainResult = { success: false, errorMessage: 'Training is closed.' };
    wrap(<Training />);
    await screen.findByRole('checkbox', { name: 'Select Tümer Kayaci' });
    fireEvent.click(box('Tümer Kayaci'));
    fireEvent.click(screen.getByRole('button', { name: 'Order training (1)' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Pay 25,000 and train' }));
    expect((await screen.findByTestId('tr-error')).textContent).toBe('Training is closed.');
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.queryByTestId('tr-chip')).toBeNull();
  });

  it('an order that is still running shows the chip when the page opens again', async () => {
    localStorage.setItem('xi-manager.training.1000001', JSON.stringify({ until: '2999-01-01T11:00:00+01:00', players: 3 }));
    wrap(<Training />);
    expect((await screen.findByTestId('tr-chip')).textContent).toBe('Training ordered');
  });
});

describe('Conta > A minha equipa', () => {
  it('arena and fan club apply at once: no confirmation, and the body has all three fields', async () => {
    wrap(<TeamEditor />);
    const arena = (await screen.findByLabelText('Arena')) as HTMLInputElement;
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true); // nothing changed
    fireEvent.change(arena, { target: { value: 'New Arena' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.updates).toHaveLength(1));
    expect(h.updates[0]).toEqual({ name: 'Rovers United', arena: 'New Arena', fanclub: 'The Supporters' });
    expect((await screen.findByTestId('te-msg')).textContent).toBe('Saved in the game.');
  });

  it('a new name is a REQUEST: the sheet explains the league admin, and only then is it sent', async () => {
    h.updateResult = { success: true, infoMessage: 'The request is now sent to the league admin for approval.' };
    wrap(<TeamEditor />);
    const name = (await screen.findByLabelText('Team name')) as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'Harbor Rovers' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(h.updates).toHaveLength(0); // not yet
    const dlg = screen.getByRole('dialog');
    expect(within(dlg).getByText(/The league admin has to approve it; in a public league that is not you\./)).toBeTruthy();
    expect(within(dlg).getByText(/Harbor Rovers/)).toBeTruthy();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Send the request' }));
    await waitFor(() => expect(h.updates).toEqual([{ name: 'Harbor Rovers', arena: 'Rovers United Arena', fanclub: 'The Supporters' }]));
    const msg = await screen.findByTestId('te-msg');
    expect(msg.textContent).toContain('Name request sent to the league admin.');
    expect(msg.textContent).toContain('The request is now sent to the league admin for approval.'); // the game text, verbatim
  });

  it('while a request waits the game does not allow another name: the field is off with the game reason, arena still editable', async () => {
    h.edit = { id: 1000001, name: 'Rovers United', arena: 'A', fanclub: 'F', nameChangeAllowed: false, nameChangeReason: 'A request is waiting for the admin.' };
    wrap(<TeamEditor />);
    const name = (await screen.findByLabelText('Team name')) as HTMLInputElement;
    expect(name.disabled).toBe(true);
    expect(screen.getByTestId('te-name-why').textContent).toBe('The name cannot change now: A request is waiting for the admin.');
    expect((screen.getByLabelText('Arena') as HTMLInputElement).disabled).toBe(false);
  });

  it('the game refusal is shown verbatim in an alert, and empty fields are not sent', async () => {
    h.updateResult = { success: false, errorMessage: 'That arena name is not allowed.' };
    wrap(<TeamEditor />);
    const arena = (await screen.findByLabelText('Arena')) as HTMLInputElement;
    fireEvent.change(arena, { target: { value: '   ' } });
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Fill in the name, the arena and the fan club.')).toBeTruthy();
    fireEvent.change(arena, { target: { value: 'Bad Name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const msg = await screen.findByTestId('te-msg');
    expect(msg.textContent).toBe('That arena name is not allowed.');
    expect(msg.getAttribute('role')).toBe('alert');
  });

  it('no shield or kit editing is offered', async () => {
    wrap(<TeamEditor />);
    await screen.findByLabelText('Arena');
    expect(screen.getByText('Edit the shield and kit in Office › Identity.')).toBeTruthy(); // UX review: the editor exists now (Office › Identity)
    expect(screen.queryByRole('button', { name: /shield|kit|emblem/i })).toBeNull();
  });
});

describe('Conta > pedidos de nome (administrador)', () => {
  const app = { id: 7, teamId: 1000002, teamName: 'Rovers FC', oldTeamName: 'Rovers FC', newTeamName: 'Harbor Rovers', accepted: false, extra: { keep: 'me' } };

  it('is hidden when the game has no application list for this team (a public league)', async () => {
    wrap(<NameInbox />);
    await waitFor(() => expect(h.calls.leagueAdmin).toBe(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText('Name requests (admin)')).toBeNull();
  });

  it('is hidden when the call is refused', async () => {
    h.adminFails = true;
    wrap(<NameInbox />);
    await waitFor(() => expect(h.calls.leagueAdmin).toBe(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText('Name requests (admin)')).toBeNull();
  });

  it('lists the requests; Approve / Reject POST the application EXACTLY as received with accepted true / false', async () => {
    h.admin = { isAdmin: true, teamNameApplications: [app] };
    wrap(<NameInbox />);
    const row = await screen.findByTestId('ad-row');
    expect(row.textContent).toContain('Rovers FC: Rovers FC → Harbor Rovers');
    fireEvent.click(within(row).getByRole('button', { name: 'Approve the name “Harbor Rovers”' }));
    await waitFor(() => expect(h.answers).toHaveLength(1));
    expect(h.answers[0]).toEqual({ ...app, accepted: true });
    expect((await screen.findByTestId('ad-msg')).textContent).toBe('Answer sent to the game.');
    fireEvent.click(within(await screen.findByTestId('ad-row')).getByRole('button', { name: 'Reject the name “Harbor Rovers”' }));
    await waitFor(() => expect(h.answers).toHaveLength(2));
    expect(h.answers[1]).toEqual({ ...app, accepted: false });
  });

  it('an empty list shows a calm note; a refusal of the game is shown verbatim', async () => {
    h.admin = { isAdmin: true, teamNameApplications: [] };
    wrap(<NameInbox />);
    expect(await screen.findByText('No name requests.')).toBeTruthy();
    cleanup();
    h.admin = { isAdmin: true, teamNameApplications: [app] };
    h.answerResult = { success: false, errorMessage: 'The request no longer exists.' };
    wrap(<NameInbox />);
    fireEvent.click(await screen.findByRole('button', { name: 'Approve the name “Harbor Rovers”' }));
    const msg = await screen.findByTestId('ad-msg');
    expect(msg.textContent).toBe('The request no longer exists.');
    expect(msg.getAttribute('role')).toBe('alert');
  });
});
