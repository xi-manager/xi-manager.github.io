// Interaction tests for the Tactics screen, driven by the real response shapes (fixtures/tactics.json, squad.json).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import tacticsFixture from '../../fixtures/tactics.json';
import squadFixture from '../../fixtures/squad.json';
import profileFixture from '../../fixtures/playerProfile.json';
import statsFixture from '../../fixtures/playerLeagueStats.json';

const h = vi.hoisted(() => ({ server: null as unknown, updateTactics: vi.fn(), squadFails: false }));

vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  return {
    ...m,
    api: {
      tactics: async () => structuredClone(h.server),
      updateTactics: h.updateTactics,
      squad: async () => {
        if (h.squadFails) throw new Error('squad down');
        return structuredClone(squadFixture);
      },
      playerProfile: async (id: number) => ({ ...structuredClone(profileFixture), playerId: id }),
      playerLeagueStats: async () => structuredClone(statsFixture),
    },
  };
});
vi.mock('../state/session', () => ({ useSession: () => ({ session: { authenticated: true, teams: [], activeTeamId: 1000001 } }) }));

import { I18nProvider } from '../i18n';
import { ToastProvider } from '../components/ui';
import { Tactics } from './Tactics';

function renderTactics() {
  return render(
    <I18nProvider initial="en">
      <ToastProvider>
        <MemoryRouter>
          <Tactics />
        </MemoryRouter>
      </ToastProvider>
    </I18nProvider>,
  );
}

const saveBtn = () => screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
const group = (name: string) => within(screen.getByRole('radiogroup', { name }));
const sent = () => h.updateTactics.mock.calls[0][0] as Record<string, unknown>;

beforeEach(() => {
  h.server = structuredClone(tacticsFixture);
  h.squadFails = false;
  h.updateTactics.mockReset();
  h.updateTactics.mockImplementation(async (model: unknown) => {
    h.server = structuredClone(model); // the "server" keeps what was posted
    return { success: true, resultObjects: {} };
  });
});
afterEach(cleanup);

describe('Tactics screen on a touch device', () => {
  it('uses real buttons (role=radio / role=switch), no hidden radio inputs', async () => {
    const { container } = renderTactics();
    await screen.findByRole('radiogroup', { name: 'Play style' });
    expect(container.querySelector('input[type="radio"]')).toBeNull();
    const style = group('Play style').getAllByRole('radio');
    expect(style).toHaveLength(7);
    expect(style.every((r) => r.tagName === 'BUTTON')).toBe(true);
    expect(group('Play style').getByRole('radio', { name: '4' }).getAttribute('aria-checked')).toBe('true'); // fixture playStyle = 4
    expect(group('Aggression').getByRole('radio', { name: '1' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getAllByRole('switch')).toHaveLength(6); // 5 + "Dirty tricks"
  });

  it('starts clean: Save disabled, no unsaved chip', async () => {
    renderTactics();
    await screen.findByRole('radiogroup', { name: 'Play style' });
    expect(saveBtn().disabled).toBe(true);
    expect(screen.queryByText(/Unsaved changes/)).toBeNull();
  });

  it('tapping a segment selects it, shows the unsaved chip and enables Save', async () => {
    renderTactics();
    await screen.findByRole('radiogroup', { name: 'Play style' });
    fireEvent.click(group('Play style').getByRole('radio', { name: '6' }));
    expect(group('Play style').getByRole('radio', { name: '6' }).getAttribute('aria-checked')).toBe('true');
    expect(group('Play style').getByRole('radio', { name: '4' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText(/Unsaved changes/)).toBeTruthy();
    expect(saveBtn().disabled).toBe(false);
  });

  it('Save posts the whole model with the edit, then shows the success toast and keeps the value', async () => {
    renderTactics();
    await screen.findByRole('radiogroup', { name: 'Play style' });
    fireEvent.click(group('Defence').getByRole('radio', { name: '2' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Pressure' }));
    fireEvent.click(saveBtn());
    await waitFor(() => expect(h.updateTactics).toHaveBeenCalledTimes(1));
    expect(sent().defence).toBe(2);
    expect(sent().pressure).toBe(true);
    expect(sent().teamId).toBe(1000001);
    expect(sent().formationPreperation).toBe(0); // upstream spelling kept
    expect((sent().opponentPlayers as unknown[]).length).toBe(13); // untouched extras survive
    expect((sent().winMoneyLevels as unknown[]).length).toBe(21);
    expect(await screen.findByText('Tactics saved.')).toBeTruthy();
    // after the reload the screen shows what the server now holds and is clean again
    await waitFor(() => expect(saveBtn().disabled).toBe(true));
    expect(group('Defence').getByRole('radio', { name: '2' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: 'Pressure' }).getAttribute('aria-checked')).toBe('true');
  });

  it('switches and selects mark the screen as changed', async () => {
    renderTactics();
    await screen.findByRole('radiogroup', { name: 'Play style' });
    const sw = screen.getByRole('switch', { name: 'Offside trap' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sw);
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(saveBtn().disabled).toBe(false);
    fireEvent.click(sw);
    expect(saveBtn().disabled).toBe(true); // back to the original: clean again

    fireEvent.change(screen.getByLabelText('Formation preparation'), { target: { value: '442' } });
    expect(saveBtn().disabled).toBe(false);
    fireEvent.change(screen.getByLabelText('Player to mark'), { target: { value: '16960330' } });
    fireEvent.click(saveBtn());
    await waitFor(() => expect(h.updateTactics).toHaveBeenCalled());
    expect(sent().formationPreperation).toBe(442);
    expect(sent().markedPlayerId).toBe(16960330);
  });

  it('shows the server error message verbatim and keeps the edits', async () => {
    h.updateTactics.mockResolvedValue({ success: false, errorMessage: 'Tactics are locked for this round.' });
    renderTactics();
    await screen.findByRole('radiogroup', { name: 'Play style' });
    fireEvent.click(group('Offence').getByRole('radio', { name: '2' }));
    fireEvent.click(saveBtn());
    const msg = await screen.findByText('Tactics are locked for this round.');
    expect(msg.closest('[role="alert"]')).not.toBeNull(); // announced assertively, above the bar
    expect(saveBtn().disabled).toBe(false);
    expect(group('Offence').getByRole('radio', { name: '2' }).getAttribute('aria-checked')).toBe('true');
  });

  it('Discard restores the loaded values', async () => {
    renderTactics();
    await screen.findByRole('radiogroup', { name: 'Play style' });
    fireEvent.click(group('Play style').getByRole('radio', { name: '7' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(group('Play style').getByRole('radio', { name: '4' }).getAttribute('aria-checked')).toBe('true');
    expect(saveBtn().disabled).toBe(true);
  });

  it('arrow keys change the selection', async () => {
    renderTactics();
    await screen.findByRole('radiogroup', { name: 'Play style' });
    fireEvent.keyDown(group('Play style').getByRole('radio', { name: '4' }), { key: 'ArrowRight' });
    expect(group('Play style').getByRole('radio', { name: '5' }).getAttribute('aria-checked')).toBe('true');
  });
});

describe('Dirty tricks (cheat) and win bonus (winMoney)', () => {
  it('has the cheat switch with the game text; toggling it round-trips through updateTactics under the upstream key `cheat`', async () => {
    renderTactics();
    await screen.findByRole('radiogroup', { name: 'Play style' });
    const sw = screen.getByRole('switch', { name: 'Dirty tricks' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('More yellow/red cards, especially against a competent referee. Players with the Cheater skill perform better')).toBeTruthy();
    expect(sw.getAttribute('aria-describedby')).toBeTruthy();
    fireEvent.click(sw);
    expect(saveBtn().disabled).toBe(false);
    fireEvent.click(saveBtn());
    await waitFor(() => expect(h.updateTactics).toHaveBeenCalledTimes(1));
    expect(sent().cheat).toBe(true);
    expect(await screen.findByText('Tactics saved.')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Dirty tricks' }).getAttribute('aria-checked')).toBe('true'));
    expect(saveBtn().disabled).toBe(true);
  });

  it('win bonus: a selector built from winMoneyLevels; the choice is posted as the level id', async () => {
    renderTactics();
    await screen.findByRole('radiogroup', { name: 'Play style' });
    const sel = screen.getByLabelText('Win bonus') as HTMLSelectElement;
    expect(sel.options).toHaveLength(21);
    expect(sel.selectedOptions[0].textContent).toBe('No bonus'); // winMoney 0
    expect(screen.getByText('Mercenary players perform better with a win bonus')).toBeTruthy();
    fireEvent.change(sel, { target: { value: '2' } });
    expect(sel.selectedOptions[0].textContent).toBe('100,000');
    fireEvent.click(saveBtn());
    await waitFor(() => expect(h.updateTactics).toHaveBeenCalledTimes(1));
    expect(sent().winMoney).toBe(2);
    await waitFor(() => expect(saveBtn().disabled).toBe(true));
    expect((screen.getByLabelText('Win bonus') as HTMLSelectElement).selectedOptions[0].textContent).toBe('100,000');
  });

  it('if the server evidently stores the AMOUNT, the amount is what is written back', async () => {
    (h.server as { winMoney: number }).winMoney = 100000; // matches no id, matches the amount of level 2
    renderTactics();
    await screen.findByRole('radiogroup', { name: 'Play style' });
    const sel = screen.getByLabelText('Win bonus') as HTMLSelectElement;
    expect(sel.selectedOptions[0].textContent).toBe('100,000');
    fireEvent.change(sel, { target: { value: '3' } });
    fireEvent.click(saveBtn());
    await waitFor(() => expect(h.updateTactics).toHaveBeenCalledTimes(1));
    expect(sent().winMoney).toBe(150000);
  });
});

describe('Tactic helper and "team on the pitch"', () => {
  it('the strip lists the XI with number, skill and icons', async () => {
    renderTactics();
    const strip = await screen.findByRole('region', { name: 'Team on the pitch' });
    await waitFor(() => expect(strip.querySelectorAll('button.xichip')).toHaveLength(11));
    expect(within(strip).getByText('11/11 in the XI')).toBeTruthy();
    const gk = within(strip).getByRole('button', { name: 'Batuhan Özer, No. -, Skill 4' });
    expect(gk.querySelectorAll('svg.skillicon')).toHaveLength(2); // at most 2 icons in the strip
    expect(gk.querySelector('.tk-top b')?.textContent).toBe('4');
  });

  it('counts the XI players per related skill and quotes the game', async () => {
    renderTactics();
    expect(await screen.findByText('2 players in the XI with Cheater')).toBeTruthy(); // Özer + Derelioglu
    expect(screen.getByText('Players: Yaman Derelioglu, Batuhan Özer')).toBeTruthy(); // best skill first
    expect(screen.getByText('1 player in the XI with Header')).toBeTruthy(); // Cetinkaya
    expect(screen.getByText('No players in the XI with Tough')).toBeTruthy();
    expect(screen.getByText('No players in the XI with Stamina')).toBeTruthy();
    expect(screen.getByText('No players in the XI with Mercenary')).toBeTruthy();
    expect(screen.getAllByText(/According to the game:/).length).toBe(5);
    expect(screen.getByText(/Related to: Dirty tricks · Dirty tricks: Off/)).toBeTruthy();
    expect(screen.getByText(/Related to: Pressure \/ Aggression · Pressure: Off · Aggression: 1/)).toBeTruthy();
    // information only: no win probability, no "best tactic"
    expect(screen.queryByText(/probab|best tactic|will win/i)).toBeNull();
  });

  it('the counts follow the current edits of the settings (live state next to each skill)', async () => {
    renderTactics();
    await screen.findByText('2 players in the XI with Cheater');
    fireEvent.click(screen.getByRole('switch', { name: 'Dirty tricks' }));
    expect(screen.getByText(/Related to: Dirty tricks · Dirty tricks: On/)).toBeTruthy();
  });

  it('if the squad cannot be read the helper says so and the settings still work', async () => {
    h.squadFails = true;
    renderTactics();
    expect((await screen.findAllByText('Could not read the squad: no XI count.')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('switch', { name: 'Pressure' }));
    expect(saveBtn().disabled).toBe(false);
  });

  it('tapping a player of the strip opens his details (read-only: no move/swap)', async () => {
    renderTactics();
    const strip = await screen.findByRole('region', { name: 'Team on the pitch' });
    await waitFor(() => expect(strip.querySelectorAll('button.xichip')).toHaveLength(11));
    fireEvent.click(within(strip).getByRole('button', { name: 'Adil Meydan, No. -, Skill 7' }));
    const sheet = document.querySelector('dialog.sheet[open]') as HTMLElement;
    expect(within(sheet).getByRole('heading', { name: 'Adil Meydan' })).toBeTruthy();
    expect(within(sheet).queryByText('Move to')).toBeNull();
    expect(within(sheet).queryByRole('button', { name: 'Change number' })).toBeNull();
  });

  it('draws both goals on the tactics pitch', async () => {
    renderTactics();
    await screen.findByText('2 players in the XI with Cheater');
    const pitch = screen.getByRole('group', { name: 'Pitch: starting eleven by position' });
    expect(within(pitch).getByText('Your goal')).toBeTruthy();
    expect(within(pitch).getByText("Opponent's goal ↑")).toBeTruthy(); // the arrow is part of the label (no floating chip)
    expect(pitch.querySelector('.attack-chip')).toBeNull();
    expect(pitch.querySelectorAll('button.token')).toHaveLength(11);
  });
});

describe('Opponent block', () => {
  it('lists the opponent players with skill (? when hidden) and icons; the owner can mark one', async () => {
    renderTactics();
    const block = (await screen.findByRole('heading', { name: 'Opponent players' })).closest('section') as HTMLElement;
    expect(within(block).getAllByRole('listitem')).toHaveLength(13);
    const walseth = within(block).getByText('Ben Walseth').closest('li') as HTMLElement;
    expect(walseth.textContent).toContain('?'); // no skill visible for him
    const thodal = within(block).getByText('Tord Thodal').closest('li') as HTMLElement;
    expect(thodal.querySelector('svg[data-skill="24"]')).not.toBeNull();
    fireEvent.click(within(block).getByRole('button', { name: 'Mark: Tord Thodal' }));
    expect(within(block).getByRole('button', { name: 'Marked: Tord Thodal' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByLabelText('Player to mark') as HTMLSelectElement).value).toBe('16960330');
    fireEvent.click(saveBtn());
    await waitFor(() => expect(h.updateTactics).toHaveBeenCalled());
    expect(sent().markedPlayerId).toBe(16960330);
  });

  it('links to the opponent screen with the id of the team that is not mine', async () => {
    renderTactics();
    const link = await screen.findByRole('link', { name: 'See opponent' });
    expect(link.getAttribute('href')).toBe('/opponent/1000006');
  });
});
