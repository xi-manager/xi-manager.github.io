// PlayerSheet additions of round 5: face, form chart (playerForm), goals/assists chart; renaming is paid and opt-in (round 6e).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import squadFx from '../../fixtures/squad.json';
import profileFx from '../../fixtures/playerProfile.json';
import leagueStatsFx from '../../fixtures/playerLeagueStats.json';
import formFx from '../../fixtures/playerForm.json';
import type { Player } from '../api';

const h = vi.hoisted(() => ({ form: null as unknown, formFails: false }));

vi.mock('../api', async (orig) => {
  const m = (await orig()) as Record<string, unknown>;
  return {
    ...m,
    api: {
      playerProfile: async (id: number) => ({ ...structuredClone(profileFx), playerId: id }),
      playerLeagueStats: async () => structuredClone(leagueStatsFx),
      playerForm: async () => {
        if (h.formFails) throw new Error('form down');
        return structuredClone(h.form);
      },
      shirtNumbers: async () => [3, 4],
      changeShirtNumber: async () => ({ success: true }),
    },
  };
});

import { I18nProvider } from '../i18n';
import { setFaceEditorTransport } from '../domain/faceEditor';
import { makeOptions } from '../domain/faceFixtures';
import { PlayerSheet } from './PlayerSheet';

const players = squadFx.playerList as unknown as Player[];
const meydan = players.find((p) => p.playerId === 16960749) as Player;

function renderSheet() {
  return render(
    <I18nProvider initial="en">
      <PlayerSheet player={meydan} players={players} open onClose={() => undefined} />
    </I18nProvider>,
  );
}
const sheet = () => document.querySelector('dialog.sheet[open]') as HTMLElement;

beforeEach(() => {
  h.form = structuredClone(formFx);
  h.formFails = false;
});
afterEach(cleanup);

describe('PlayerSheet: details, face and charts', () => {
  it('opens with the face, the position chip and the big skill number', async () => {
    renderSheet();
    await within(sheet()).findByText('Plays best with');
    const hero = sheet().querySelector('.ps-hero') as HTMLElement;
    expect(hero.querySelector('.avatar')).not.toBeNull();
    expect(hero.querySelector('.poschip.pos-f')?.textContent).toBe('F');
    expect(hero.querySelector('.ps-big')?.textContent).toBe(String(meydan.skill));
  });

  it('form line chart from playerForm (oldest first, newest = current form) with the average line and a table', async () => {
    renderSheet();
    const img = await within(sheet()).findByRole('img', { name: 'Form over the last games. Form over 6 games, from 18 to 15; average 14.' });
    expect(img).toBeTruthy();
    const section = within(sheet()).getByRole('heading', { name: 'Form over the last games' }).closest('section') as HTMLElement;
    fireEvent.click(within(section).getByRole('button', { name: 'Show table' }));
    const rows = within(within(section).getByRole('table')).getAllByRole('row');
    expect(rows.map((r) => r.textContent)).toEqual(['Form', '-518', '-418', '-318', '-216', '-114', 'now15', 'average 1414']);
  });

  it('goals and assists per season as a column chart', async () => {
    renderSheet();
    expect(await within(sheet()).findByRole('img', { name: /^Goals and assists per season\./ })).toBeTruthy();
  });

  it('when the Economist is not hired the chart is a calm locked card, never an error', async () => {
    h.form = { requiredStaff: { id: 1, title: 'Economist' } };
    renderSheet();
    await within(sheet()).findByText('Plays best with');
    const cards = await within(sheet()).findAllByTestId('locked-card');
    expect(cards.some((c) => c.textContent?.includes('Requires hiring Economist'))).toBe(true);
    expect(within(sheet()).queryByRole('alert')).toBeNull();
  });

  it('if the form call fails the chart is simply skipped', async () => {
    h.formFails = true;
    renderSheet();
    await within(sheet()).findByText('Plays best with');
    await waitFor(() => expect(within(sheet()).queryByRole('heading', { name: 'Form over the last games' })).toBeNull());
    expect(within(sheet()).queryByRole('alert')).toBeNull();
  });

  it('a read-only sheet (opponent / market player) never offers renaming; own players get it only with the paid switch on (see R10.test.tsx)', async () => {
    renderSheet();
    await within(sheet()).findByText('Plays best with');
    expect(within(sheet()).queryByRole('button', { name: /rename|change name|alterar nome/i })).toBeNull();
    expect(within(sheet()).queryByRole('textbox')).toBeNull();
  });
});

describe('PlayerSheet: "Edit face" only for players of the active team', () => {
  const mount = (props: Partial<Parameters<typeof PlayerSheet>[0]>) =>
    render(
      <I18nProvider initial="en">
        <PlayerSheet player={meydan} players={players} open onClose={() => undefined} {...props} />
      </I18nProvider>,
    );

  afterEach(() => setFaceEditorTransport(null));

  it('hidden for opponents and market players (no onShirtSaved = not my player)', async () => {
    mount({});
    await within(sheet()).findByText('Plays best with');
    expect(within(sheet()).queryByRole('button', { name: 'Edit face' })).toBeNull();
  });

  it('hidden when explicitly turned off, even on a sheet that edits my players', async () => {
    mount({ onShirtSaved: () => undefined, faceEditable: false });
    await within(sheet()).findByText('Plays best with');
    expect(within(sheet()).queryByRole('button', { name: 'Edit face' })).toBeNull();
  });

  it('offered for my players; it opens the editor with the options of THAT player', async () => {
    const asked: string[] = [];
    setFaceEditorTransport(async (_m, path) => {
      asked.push(path);
      return { status: 200, json: makeOptions() };
    });
    mount({ onShirtSaved: () => undefined });
    const btn = await within(sheet()).findByRole('button', { name: 'Edit face' });
    fireEvent.click(btn);
    await screen.findByRole('tab', { name: 'Hair' });
    expect(asked).toEqual(['/api/face/options?player_id=16960749']);
    expect(screen.getByText('Free options only')).toBeTruthy();
  });

  it('the sheet itself does not load any face options until the button is pressed', async () => {
    const asked: string[] = [];
    setFaceEditorTransport(async (_m, path) => {
      asked.push(path);
      return { status: 200, json: makeOptions() };
    });
    mount({ onShirtSaved: () => undefined });
    await within(sheet()).findByText('Plays best with');
    expect(asked).toEqual([]);
  });
});
