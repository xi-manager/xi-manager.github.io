// Interaction tests for the Squad lineup, driven by the real response shape (fixtures/squad.json).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import squadFixture from '../../fixtures/squad.json';
import profileFixture from '../../fixtures/playerProfile.json';
import statsFixture from '../../fixtures/playerLeagueStats.json';

const h = vi.hoisted(() => ({ server: null as unknown, updateSquad: vi.fn(), changeShirtNumber: vi.fn(), locked: false }));

vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  return {
    ...m,
    api: {
      squad: async () => structuredClone(h.server),
      updateSquad: h.updateSquad,
      playerProfile: async (id: number) => (h.locked ? { requiredStaff: { title: 'Analyst' } } : { ...structuredClone(profileFixture), playerId: id }),
      playerLeagueStats: async () => (h.locked ? { requiredStaff: { title: 'Analyst' } } : structuredClone(statsFixture)),
      shirtNumbers: async () => [3, 4, 5, 9, 12],
      changeShirtNumber: h.changeShirtNumber,
    },
  };
});
vi.mock('../state/session', () => ({ useSession: () => ({ session: { authenticated: true, teams: [], activeTeamId: 1000001 } }) }));

import { I18nProvider } from '../i18n';
import { ToastProvider } from '../components/ui';
import { Squad } from './Squad';

function renderSquad() {
  return render(
    <I18nProvider initial="en">
      <ToastProvider>
        <Squad />
      </ToastProvider>
    </I18nProvider>,
  );
}

type Row = { playerId: number; name: { fullName: string }; lineupPosition: { id: number }; shirtNumber: number; roles: Record<string, boolean> };
const saveBtn = () => screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
const sheet = () => document.querySelector('dialog.sheet[open]') as HTMLElement;
/** Pitch token (the first match is the token on the pitch; the list row has a different accessible name). */
const token = (fullName: string, slotName: string) => screen.getAllByRole('button', { name: new RegExp(`^${fullName}, ${slotName}`) })[0];
const slotOf = (rows: Row[], id: number) => rows.find((p) => p.playerId === id)?.lineupPosition.id;
const roleHolders = (rows: Row[], role: string) => rows.filter((p) => p.roles[role]).map((p) => p.playerId);

const BUDAK = 16762511; // defender in the XI
const AYRANCI = 16762509; // reserve
const OZER = 17029764; // goalkeeper, holds all roles except playMaker in the fixture

beforeEach(() => {
  h.server = structuredClone(squadFixture);
  h.locked = false;
  h.updateSquad.mockReset();
  h.updateSquad.mockImplementation(async (model: unknown) => {
    h.server = structuredClone(model);
    return { success: true, resultObjects: {} };
  });
  h.changeShirtNumber.mockReset();
  h.changeShirtNumber.mockResolvedValue({ success: true });
});
afterEach(cleanup);

describe('Squad lineup on a touch device', () => {
  it('starts valid and clean', async () => {
    renderSquad();
    await screen.findByText('XI: 11/11');
    expect(saveBtn().disabled).toBe(true);
    expect(screen.queryByText(/Unsaved changes/)).toBeNull();
    expect(document.querySelectorAll('button.token')).toHaveLength(11);
  });

  it('tapping a player opens a sheet with "Move to" and "Swap with" (no sticky bar)', async () => {
    renderSquad();
    await screen.findByText('XI: 11/11');
    expect(document.querySelector('.actionbar')).toBeNull();
    fireEvent.click(token('Mümtaz Budak', 'Defender'));
    expect(await screen.findByText('Move to')).toBeTruthy();
    expect(within(sheet()).getByText('Swap with')).toBeTruthy();
    expect(within(sheet()).getByRole('heading', { name: 'Mümtaz Budak' })).toBeTruthy();
    // every slot is offered, the current one is marked
    expect(within(sheet()).getByRole('button', { name: 'Defender' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(sheet()).getByRole('button', { name: 'Reserve' }).getAttribute('aria-pressed')).toBe('false');
    // the tapped player cannot be swapped with himself
    expect(within(sheet()).queryByRole('button', { name: /Mümtaz Budak/ })).toBeNull();
  });

  it('swap with a reserve: closes the sheet, marks both as changed, enables Save, posts the swap', async () => {
    renderSquad();
    await screen.findByText('XI: 11/11');
    fireEvent.click(token('Mümtaz Budak', 'Defender'));
    await screen.findByText('Move to');
    fireEvent.click(within(sheet()).getByRole('button', { name: /Edip Ayranci/ }));

    expect(screen.queryByText('Move to')).toBeNull(); // sheet closed
    expect(screen.getByText('XI: 11/11')).toBeTruthy(); // still a full XI
    expect(screen.getAllByText(/Unsaved changes/).length).toBeGreaterThan(0);
    expect(document.querySelectorAll('button.token.changed')).toHaveLength(1); // Ayranci now stands on the pitch (Budak left it)
    expect(saveBtn().disabled).toBe(false);

    fireEvent.click(saveBtn());
    await waitFor(() => expect(h.updateSquad).toHaveBeenCalledTimes(1));
    const sent = h.updateSquad.mock.calls[0][0] as { playerList: Row[]; positions: unknown[]; team: { id: number } };
    expect(slotOf(sent.playerList, BUDAK)).toBe(5); // took the reserve's slot
    expect(slotOf(sent.playerList, AYRANCI)).toBe(2); // took the defender's slot
    expect(sent.playerList).toHaveLength(13);
    expect(sent.positions).toHaveLength(6); // rest of the model untouched
    expect(sent.team.id).toBe(1000001);
    expect(await screen.findByText('Squad saved.')).toBeTruthy();
    await waitFor(() => expect(saveBtn().disabled).toBe(true));
  });

  it('"Move to" Reserve leaves 10 in the XI: blocked with an explanation, nothing is sent', async () => {
    renderSquad();
    await screen.findByText('XI: 11/11');
    fireEvent.click(token('Mümtaz Budak', 'Defender'));
    await screen.findByText('Move to');
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Reserve' }));
    expect(screen.getByText('XI: 10/11')).toBeTruthy();
    expect(screen.getByText('Fix the XI to be able to save.')).toBeTruthy();
    expect(screen.getByText('The XI must have exactly 11 players (now 10).')).toBeTruthy();
    expect(saveBtn().disabled).toBe(true);
    fireEvent.click(saveBtn());
    expect(h.updateSquad).not.toHaveBeenCalled();
  });

  it('moving the only goalkeeper out of the goal slot is flagged and blocks Save', async () => {
    renderSquad();
    await screen.findByText('XI: 11/11');
    fireEvent.click(token('Batuhan Özer', 'Goalkeeper'));
    await screen.findByText('Move to');
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Midfielder' }));
    expect(screen.getAllByText('The XI needs a goalkeeper (GK).').length).toBeGreaterThan(0);
    expect(saveBtn().disabled).toBe(true);
  });

  it('Discard brings the lineup back', async () => {
    renderSquad();
    await screen.findByText('XI: 11/11');
    fireEvent.click(token('Mümtaz Budak', 'Defender'));
    await screen.findByText('Move to');
    fireEvent.click(within(sheet()).getByRole('button', { name: /Edip Ayranci/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(saveBtn().disabled).toBe(true);
    expect(document.querySelectorAll('button.token.changed')).toHaveLength(0);
    expect(token('Mümtaz Budak', 'Defender')).toBeTruthy();
  });

  it('shows the server error message verbatim and keeps the unsaved lineup', async () => {
    h.updateSquad.mockResolvedValue({ success: false, errorMessage: 'You must have a goalkeeper in the lineup.' });
    renderSquad();
    await screen.findByText('XI: 11/11');
    fireEvent.click(token('Mümtaz Budak', 'Defender'));
    await screen.findByText('Move to');
    fireEvent.click(within(sheet()).getByRole('button', { name: /Edip Ayranci/ }));
    fireEvent.click(saveBtn());
    const msg = await screen.findByText('You must have a goalkeeper in the lineup.');
    expect(msg.closest('[role="alert"]')).not.toBeNull();
    expect(saveBtn().disabled).toBe(false);
  });

  it('the list rows open the same sheet', async () => {
    renderSquad();
    await screen.findByText('XI: 11/11');
    const row = document.querySelector('button.prow') as HTMLButtonElement;
    fireEvent.click(row);
    expect(await screen.findByText('Move to')).toBeTruthy();
    // one Close button (the header one; the duplicate footer button was removed) dismisses it without changing anything
    const closers = within(sheet()).getAllByRole('button', { name: 'Close' });
    expect(closers).toHaveLength(1);
    fireEvent.click(closers[0]);
    expect(screen.queryByText('Move to')).toBeNull();
    expect(saveBtn().disabled).toBe(true);
  });
});

describe('Player tokens and rows', () => {
  it('token: shirt number ("-" when 0), skill level, at most 3 skill icons, name; list row: all icons', async () => {
    renderSquad();
    await screen.findByText('XI: 11/11');
    const gk = token('Batuhan Özer', 'Goalkeeper'); // skills [1,25,7,11,23]
    expect(gk.querySelector('.tk-num')?.textContent).toBe('-');
    expect(gk.querySelector('.tk-top b')?.textContent).toBe('4');
    expect(gk.querySelectorAll('svg.skillicon')).toHaveLength(3);
    expect(gk.querySelector('.skillmore')?.textContent).toBe('+2');
    expect(gk.querySelector('.nm')?.textContent).toBe('Özer');
    expect(gk.getAttribute('aria-label')).toBe('Batuhan Özer, Goalkeeper, Skill 4, No. -');
    // the list row shows ALL icons, the unknown id 25 as a neutral icon
    const row = screen.getAllByRole('button').find((b) => b.classList.contains('prow') && b.textContent?.includes('Batuhan Özer')) as HTMLElement;
    const ids = [...row.querySelectorAll('svg.skillicon')].map((s) => s.getAttribute('data-skill'));
    expect(ids).toEqual(['1', '25', '7', '11', '23']);
    expect(row.querySelector('svg[data-skill="25"]')?.getAttribute('data-known')).toBe('false');
    expect(row.textContent).toContain('Form');
  });

  it('draws both goals and the direction of attack on the pitch', async () => {
    renderSquad();
    await screen.findByText('XI: 11/11');
    const pitch = screen.getByRole('group', { name: 'Pitch: starting eleven by position' });
    expect(within(pitch).getByText('Your goal')).toBeTruthy();
    expect(within(pitch).getByText("Opponent's goal ↑")).toBeTruthy(); // the arrow lives in the label: no floating chip over the tokens
    expect(pitch.querySelector('.attack-chip')).toBeNull();
    // goalkeeper at the bottom: the last pitch row holds him
    const rows = pitch.querySelectorAll('.pitch-row');
    expect(rows).toHaveLength(4);
    expect(rows[3].textContent).toContain('Özer');
  });
});

describe('Player sheet: roles and shirt number', () => {
  it('shows the game profile (lazily), the skills with the game text and the season table', async () => {
    renderSquad();
    await screen.findByText('XI: 11/11');
    fireEvent.click(token('Adil Meydan', 'Forward'));
    expect(await within(sheet()).findByText('Plays best with')).toBeTruthy();
    expect(within(sheet()).getByText('Best Mate')).toBeTruthy();
    expect(within(sheet()).getByText('Excellent')).toBeTruthy();
    expect(within(sheet()).getAllByText(/According to the game:/).length).toBe(3); // Gold heart, Moody, Quick
    expect(within(sheet()).getByRole('table', { name: 'Season stats' })).toBeTruthy();
    expect(within(sheet()).getByText('Can be put up for sale.')).toBeTruthy();
    expect(within(sheet()).getByText(/Sacking \(information only\): The club board does not allow you to sack the player!/)).toBeTruthy();
    expect(within(sheet()).queryByRole('button', { name: /sack|despedir/i })).toBeNull(); // information only, no sack button
  });

  it('a Diva that does not wear his favourite number is flagged', async () => {
    renderSquad();
    await screen.findByText('XI: 11/11');
    fireEvent.click(token('Ulucan Esen', 'Forward')); // skills [1, 15]; shirt 0, favourite 9
    expect(await within(sheet()).findByText('Wants number 9')).toBeTruthy();
  });

  it('staff-gated profile data shows a calm locked card, never an error', async () => {
    h.locked = true;
    renderSquad();
    await screen.findByText('XI: 11/11');
    fireEvent.click(token('Adil Meydan', 'Forward'));
    const cards = await within(sheet()).findAllByTestId('locked-card');
    expect(cards.length).toBeGreaterThanOrEqual(1);
    expect(within(sheet()).getAllByText('Requires hiring Analyst (not available in XI Manager).').length).toBeGreaterThanOrEqual(1);
    expect(within(sheet()).queryByRole('alert')).toBeNull();
  });

  it('setting a role clears it on the previous holder, enables Save and posts the roles with the squad', async () => {
    renderSquad();
    await screen.findByText('XI: 11/11');
    fireEvent.click(token('Mümtaz Budak', 'Defender'));
    const captain = await within(sheet()).findByRole('button', { name: 'Captain' });
    expect(captain.getAttribute('aria-pressed')).toBe('false');
    expect(within(sheet()).getAllByText('Now: Batuhan Özer').length).toBeGreaterThan(0); // the current captain
    fireEvent.click(captain);
    expect(within(sheet()).getByRole('button', { name: 'Captain' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(sheet()).getAllByRole('button', { name: 'Close' })[0]);
    expect(saveBtn().disabled).toBe(false); // roles alone make the squad dirty

    fireEvent.click(saveBtn());
    await waitFor(() => expect(h.updateSquad).toHaveBeenCalledTimes(1));
    const sent = h.updateSquad.mock.calls[0][0] as { playerList: Row[] };
    expect(roleHolders(sent.playerList, 'captain')).toEqual([BUDAK]); // one holder only
    expect(roleHolders(sent.playerList, 'freeKicker')).toEqual([OZER]); // other roles untouched
    expect(roleHolders(sent.playerList, 'penaltyTaker')).toEqual([OZER]);
  });

  it('toggling the role off clears it', async () => {
    renderSquad();
    await screen.findByText('XI: 11/11');
    fireEvent.click(token('Batuhan Özer', 'Goalkeeper'));
    const captain = await within(sheet()).findByRole('button', { name: 'Captain' });
    expect(captain.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(captain);
    expect(within(sheet()).getByRole('button', { name: 'Captain' }).getAttribute('aria-pressed')).toBe('false');
    expect(within(sheet()).getAllByText('Now: nobody').length).toBeGreaterThan(0);
  });

  it('"Suggest" explains the deterministic suggestion and never applies it by itself', async () => {
    renderSquad();
    await screen.findByText('XI: 11/11');
    fireEvent.click(token('Mümtaz Budak', 'Defender'));
    await within(sheet()).findByRole('button', { name: 'Playmaker' });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Suggest: Playmaker' }));
    expect(within(sheet()).getByText('Suggestion: Kadri Akgün. Highest skill (6) among the XI players with Intelligent.')).toBeTruthy();
    expect(within(sheet()).getByRole('button', { name: 'Playmaker' }).getAttribute('aria-pressed')).toBe('false'); // Budak is not the playmaker
    expect(saveBtn().disabled).toBe(true); // nothing changed until the owner picks
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Suggest: Captain' }));
    expect(within(sheet()).getByText('No suggestion: nobody in the XI has Leader.')).toBeTruthy();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Suggest: Playmaker' })); // opens the playmaker suggestion again
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Pick Kadri Akgün' })); // only an explicit tap applies it
    expect(saveBtn().disabled).toBe(false);
  });

  it('shirt number: lists free numbers (plus his own), POSTs the WHOLE profile with the new number, marks it as immediate', async () => {
    renderSquad();
    await screen.findByText('XI: 11/11');
    fireEvent.click(token('Adil Meydan', 'Forward'));
    fireEvent.click(await within(sheet()).findByRole('button', { name: 'Change number' }));
    const select = (await within(sheet()).findByLabelText('Free number')) as HTMLSelectElement;
    await waitFor(() => expect([...select.options].map((o) => o.value)).toEqual(['0', '3', '4', '5', '9', '12']));
    expect(within(sheet()).getByText('Saved to the game right now: it does not wait for the squad Save button.')).toBeTruthy();
    fireEvent.change(select, { target: { value: '12' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Save number' }));
    await waitFor(() => expect(h.changeShirtNumber).toHaveBeenCalledTimes(1));
    const body = h.changeShirtNumber.mock.calls[0][0] as Record<string, unknown>;
    expect(body.shirtNumber).toBe(12);
    expect(body.playerId).toBe(16960749);
    expect(body.minSellPrice).toBe(40000); // the rest of the profile travels untouched
    expect(body.kickableStatus).toEqual(profileFixture.kickableStatus);
    expect(await within(sheet()).findByText('Number 12 saved to the game.')).toBeTruthy();
  });

  it('shows the server error of changeShirtNumber verbatim inside the sheet', async () => {
    h.changeShirtNumber.mockResolvedValue({ success: false, errorMessage: 'The number is already taken.' });
    renderSquad();
    await screen.findByText('XI: 11/11');
    fireEvent.click(token('Adil Meydan', 'Forward'));
    fireEvent.click(await within(sheet()).findByRole('button', { name: 'Change number' }));
    const select = (await within(sheet()).findByLabelText('Free number')) as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBeGreaterThan(1));
    fireEvent.change(select, { target: { value: '9' } });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Save number' }));
    const msg = await within(sheet()).findByText('The number is already taken.');
    expect(msg.closest('[role="alert"]')).not.toBeNull();
  });
});
