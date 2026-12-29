// Plantel > Substituições: loading, no game, error, data, add / validation, save (exact body) and the server error shown verbatim.
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import substitutionsFx from '../../fixtures/substitutions.json';

const h = vi.hoisted(() => ({
  model: null as unknown,
  game: null as unknown,
  tacticsFails: false,
  saved: [] as unknown[],
  saveResult: { success: true } as { success: boolean; errorMessage?: string },
}));

vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  return {
    ...m,
    api: {
      tactics: async () => {
        if (h.tacticsFails) throw new Error('tactics down');
        return { game: h.game };
      },
      substitutions: async () => structuredClone(h.model),
      updateSubstitutions: async (body: unknown) => {
        h.saved.push(structuredClone(body));
        return h.saveResult;
      },
    },
  };
});
vi.mock('../state/session', () => ({ useSession: () => ({ session: { authenticated: true, teams: [], activeTeamId: 1000001 } }) }));

import { I18nProvider } from '../i18n';
import { Subs } from './Subs';

const game = { gameId: 24348500, date: '2027-01-02T20:00:00+01:00', played: false, homeTeam: { id: 1000001, name: 'Rovers United' }, awayTeam: { id: 1000006, name: 'Sentinel Sounders' } };
const wrap = (ui: ReactElement) =>
  render(
    <I18nProvider initial="en">
      <MemoryRouter>{ui}</MemoryRouter>
    </I18nProvider>,
  );

beforeEach(() => {
  h.model = structuredClone(substitutionsFx);
  h.game = structuredClone(game);
  h.tacticsFails = false;
  h.saved = [];
  h.saveResult = { success: true };
});
afterEach(cleanup);

async function addSub(out: string, inn: string) {
  fireEvent.click(await screen.findByRole('button', { name: 'Add substitution' }));
  const dlg = screen.getByRole('dialog');
  fireEvent.change(within(dlg).getByLabelText('Off (from the XI)'), { target: { value: out } });
  fireEvent.change(within(dlg).getByLabelText('On (from the bench)'), { target: { value: inn } });
  return dlg;
}

describe('Substituições', () => {
  it('shows a skeleton first, then the empty list with the game and a disabled Save', async () => {
    wrap(<Subs />);
    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
    expect((await screen.findAllByRole('heading', { name: 'Planned substitutions' })).length).toBeGreaterThan(0);
    expect(screen.getByText('Next game: Rovers United - Sentinel Sounders', { exact: false })).toBeTruthy();
    expect(screen.getByText('You have not planned any substitution yet.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    // the two switches of the model, both off
    expect(screen.getByRole('switch', { name: /Let the assistant make changes/ }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('switch', { name: /Replace slightly injured players/ }).getAttribute('aria-checked')).toBe('false');
  });

  it('no upcoming game: explains it and offers nothing to edit', async () => {
    h.game = null;
    wrap(<Subs />);
    expect(await screen.findByText('No upcoming game')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add substitution' })).toBeNull();
  });

  it('an API error offers a retry', async () => {
    h.tacticsFails = true;
    wrap(<Subs />);
    expect(await screen.findByText('tactics down')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('an unknown answer says it is not shown yet', async () => {
    h.model = { something: 'else' };
    wrap(<Subs />);
    expect(await screen.findByText('Substitutions: the game returned data that XI Manager does not show yet.')).toBeTruthy();
  });

  it('only XI players can go off and only bench players can come on; the eight conditions of the original app are offered', async () => {
    wrap(<Subs />);
    const dlg = await addSub('0', '0');
    const out = within(dlg).getByLabelText('Off (from the XI)') as HTMLSelectElement;
    const inn = within(dlg).getByLabelText('On (from the bench)') as HTMLSelectElement;
    expect(Array.from(out.options).map((o) => o.value)).toEqual(['0', '9001', '9002', '9003', '9004', '9005', '9006', '9007', '9008', '9009', '9010', '9011']);
    expect(Array.from(inn.options).map((o) => o.value)).toEqual(['0', '9012', '9013', '9014', '9015']);
    const cond = within(dlg).getByLabelText('Condition') as HTMLSelectElement;
    expect(Array.from(cond.options).map((o) => o.textContent)).toEqual(['Always', 'If leading by more than 1 goal', 'If leading', 'If drawing or leading', 'If drawing', 'If drawing or losing', 'If losing', 'If losing by more than 1 goal']);
    expect((within(dlg).getByRole('button', { name: 'Add to the list' }) as HTMLButtonElement).disabled).toBe(true); // nothing chosen yet
  });

  it('add a substitution, save, and the POSTed body is the whole model with the new sub', async () => {
    wrap(<Subs />);
    const dlg = await addSub('9010', '9015');
    fireEvent.change(within(dlg).getByLabelText('Minute'), { target: { value: '65' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Add to the list' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('At 65′')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false); // dirty now
    fireEvent.click(screen.getByRole('switch', { name: /Let the assistant make changes/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.saved).toHaveLength(1));
    const body = h.saved[0] as Record<string, unknown> & { subs: unknown[]; squad: unknown };
    expect(body.subs).toEqual([{ minute: 65, playerInId: 9015, playerOutId: 9010, type: 0 }]);
    expect(body.automaticSubs).toBe(true);
    expect(body.subSlighltyInjured).toBe(false);
    expect(body.gameId).toBe(24348500);
    expect(body.squad).toEqual(substitutionsFx.squad); // the whole model travels back
  });

  it('validation: a player cannot be used twice; Apply stays disabled and the reason is announced', async () => {
    wrap(<Subs />);
    const first = await addSub('9010', '9015');
    fireEvent.click(within(first).getByRole('button', { name: 'Add to the list' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const dlg = await addSub('9011', '9015'); // 9015 is already coming on
    expect(within(dlg).getByRole('alert').textContent).toContain('A player can appear in one substitution only.');
    expect((within(dlg).getByRole('button', { name: 'Add to the list' }) as HTMLButtonElement).disabled).toBe(true);
    // the used player is also disabled in the list
    const inn = within(dlg).getByLabelText('On (from the bench)') as HTMLSelectElement;
    expect((Array.from(inn.options).find((o) => o.value === '9015') as HTMLOptionElement).disabled).toBe(true);
  });

  it('remove clears a planned sub (and the page can then be saved with an empty list)', async () => {
    const m = structuredClone(substitutionsFx) as unknown as { subs: unknown[] };
    m.subs = [{ minute: 60, playerInId: 9015, playerOutId: 9010, type: 0 }];
    h.model = m;
    wrap(<Subs />);
    expect(await screen.findByText('At 60′')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Remove:/ }));
    expect(screen.queryByText('At 60′')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.saved).toHaveLength(1));
    expect((h.saved[0] as { subs: unknown[] }).subs).toEqual([]);
  });

  it('the server error message is shown verbatim in the page', async () => {
    h.saveResult = { success: false, errorMessage: 'The player is not allowed to be substituted.' };
    wrap(<Subs />);
    const dlg = await addSub('9010', '9015');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Add to the list' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByTestId('server-error')).textContent).toBe('The player is not allowed to be substituted.');
  });
});
