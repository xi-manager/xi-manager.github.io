// Face editor UI: free options only, the exact POST body, error display (server text verbatim), cache invalidation after save.
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nProvider } from '../i18n';
import { faceVersion, loadFace, peekFace, resetFaceCache, setFaceFetcher } from '../domain/faceCache';
import { setFaceEditorTransport, type FaceOptions, type FaceTransport } from '../domain/faceEditor';
import { makeOptions } from '../domain/faceFixtures';
import { FaceEditor } from './FaceEditor';

const PID = 16960749;
const REAL = {
  items: [
    { type: 11, id: 49, rgb: { r: 179, g: 139, b: 112 } },
    { type: 12, id: 95, rgb: { r: 87, g: 68, b: 53 } },
    { type: 13, id: 52, rgb: { r: 166, g: 150, b: 140 } },
    { type: 14, id: 93, rgb: { r: 87, g: 68, b: 53 } },
    { type: 15, id: 56 },
  ],
};

interface Call {
  method: string;
  path: string;
  body?: unknown;
}
let calls: Call[];
let faceFetches: number;

function transport(opts: { options?: FaceOptions; save?: { status: number; json: unknown }; optionsReply?: { status: number; json: unknown } } = {}): FaceTransport {
  return async (method, path, body) => {
    calls.push({ method, path, body });
    if (method === 'GET') return opts.optionsReply ?? { status: 200, json: opts.options ?? makeOptions() };
    return opts.save ?? { status: 200, json: { success: true, resultObjects: [] } };
  };
}

const onClose = vi.fn();
const onSaved = vi.fn();
function show(o: Partial<ComponentProps<typeof FaceEditor>> = {}) {
  return render(
    <I18nProvider initial="en">
      <FaceEditor open onClose={onClose} onSaved={onSaved} playerId={PID} name="Adil Meydan" age={29} {...o} />
    </I18nProvider>,
  );
}
const saveButton = () => screen.getByRole('button', { name: 'Save face' }) as HTMLButtonElement;
const optionButtons = (feature: string) => within(screen.getByRole('group', { name: `${feature} options` })).getAllByRole('button');

beforeEach(() => {
  calls = [];
  faceFetches = 0;
  resetFaceCache();
  setFaceFetcher(async () => {
    faceFetches++;
    return REAL;
  });
  onClose.mockClear();
  onSaved.mockClear();
  setFaceEditorTransport(transport());
});
afterEach(() => {
  cleanup();
  setFaceEditorTransport(null);
  setFaceFetcher(null);
});

describe('FaceEditor', () => {
  it('loads the options, shows the six tabs, the "free options only" note and the "writes now, costs nothing" explanation', async () => {
    show();
    await screen.findByRole('tab', { name: 'Hair' });
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Hair', 'Eyebrows', 'Eyes', 'Beard', 'Accessory', 'Skin tone']);
    expect(screen.getByText('Free options only')).toBeTruthy();
    expect(screen.getByText('Saving writes to the game right away and costs nothing.')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Preview: Adil Meydan' })).toBeTruthy();
    expect(calls[0]).toEqual({ method: 'GET', path: `/api/face/options?player_id=${PID}`, body: undefined });
    expect(saveButton().disabled).toBe(true); // nothing changed yet
  });

  it('there is no way to change the name', async () => {
    show();
    await screen.findByRole('tab', { name: 'Hair' });
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('tab', { name: /name/i })).toBeNull();
  });

  it('hair: 11 previews (bald + 10 styles) drawn with our art; the current one is pressed', async () => {
    show();
    await screen.findByRole('tab', { name: 'Hair' });
    const opts = optionButtons('Hair');
    expect(opts).toHaveLength(11);
    expect(opts.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.getAttribute('data-option-id'))).toEqual(['95']);
    expect(opts.every((b) => b.querySelector('svg.face-art') !== null)).toBe(true);
    expect(opts[0].getAttribute('aria-label')).toBe('Hair: Bald');
  });

  it('accessory: only "none" and 60; the paid 61 is not offered and the hidden option is counted', async () => {
    show();
    fireEvent.click(await screen.findByRole('tab', { name: 'Accessory' }));
    const opts = optionButtons('Accessory');
    expect(opts.map((b) => b.getAttribute('data-option-id'))).toEqual(['0', '60']);
    expect(document.querySelector('[data-option-id="61"]')).toBeNull();
    expect(screen.getByText(/1 paid options are not shown here/)).toBeTruthy();
  });

  it('a locked free option is shown disabled with the reason', async () => {
    const o = makeOptions();
    (o.groups.find((g) => g.type === 12) as FaceOptions['groups'][number]).items.push({ id: 81, cost: 0, unlocked: false });
    setFaceEditorTransport(transport({ options: o }));
    show();
    await screen.findByRole('tab', { name: 'Hair' });
    const locked = document.querySelector('[data-option-id="81"]') as HTMLButtonElement;
    expect(locked.disabled).toBe(true);
    expect(locked.getAttribute('aria-label')).toMatch(/locked/);
    expect(screen.getByText(/Locked by the game/)).toBeTruthy();
  });

  it('colours: natural first, then fantasy; skin shows only skin-like tones', async () => {
    show();
    await screen.findByRole('tab', { name: 'Hair' });
    expect(screen.getByRole('group', { name: 'Natural' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Fantasy' })).toBeTruthy();
    const hairSwatches = document.querySelectorAll('.fe-swatch').length;
    expect(hairSwatches).toBe(71);
    expect(document.querySelector('.fe-swatch[data-color-id="16"]')?.getAttribute('aria-pressed')).toBe('true'); // current hair colour
    fireEvent.click(screen.getByRole('tab', { name: 'Skin tone' }));
    expect(screen.getByRole('group', { name: 'Skin tones' })).toBeTruthy();
    expect(document.querySelectorAll('.fe-swatch').length).toBeLessThan(71);
    expect(screen.queryByRole('group', { name: 'Fantasy' })).toBeNull();
  });

  it('save posts EXACTLY {playerId, items:[...]} with only what changed, never type 17 / id 61', async () => {
    show();
    await screen.findByRole('tab', { name: 'Hair' });
    fireEvent.click(document.querySelector('[data-option-id="97"]') as HTMLElement); // hair 97
    fireEvent.click(document.querySelector('.fe-swatch[data-color-id="18"]') as HTMLElement); // a new hair colour
    fireEvent.click(screen.getByRole('tab', { name: 'Accessory' }));
    fireEvent.click(document.querySelector('[data-option-id="60"]') as HTMLElement); // glasses
    expect(saveButton().disabled).toBe(false);
    fireEvent.click(saveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    const post = calls.find((c) => c.method === 'POST') as Call;
    expect(post.path).toBe('/api/face/save');
    expect(post.body).toEqual({
      playerId: PID,
      items: [
        { type: 12, id: 97, colorId: 18 },
        { type: 17, id: 60 },
      ],
    });
    expect(JSON.stringify(post.body)).not.toMatch(/"id":61/);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a colour-only change sends the current style id with the new colour', async () => {
    show();
    await screen.findByRole('tab', { name: 'Skin tone' });
    fireEvent.click(screen.getByRole('tab', { name: 'Skin tone' }));
    fireEvent.click(document.querySelector('.fe-swatch[data-color-id="6"]') as HTMLElement);
    fireEvent.click(saveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect((calls.find((c) => c.method === 'POST') as Call).body).toEqual({ playerId: PID, items: [{ type: 11, id: 49, colorId: 6 }] });
  });

  it('after a successful save the cached descriptor of THAT player is invalidated and read again', async () => {
    await loadFace(PID);
    expect(faceFetches).toBe(1);
    expect(peekFace(PID)).toBeDefined();
    show();
    await screen.findByRole('tab', { name: 'Hair' });
    fireEvent.click(document.querySelector('[data-option-id="50"]') as HTMLElement);
    fireEvent.click(saveButton());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(faceVersion(PID)).toBe(1);
    await waitFor(() => expect(faceFetches).toBe(2)); // a fresh GET /api/face for this player
    expect(faceVersion(999)).toBe(0); // other players untouched
  });

  it('the game refusing the change (success:false) shows its message verbatim and keeps the editor open, cache untouched', async () => {
    await loadFace(PID);
    setFaceEditorTransport(transport({ save: { status: 200, json: { success: false, errorMessage: 'You cannot change this right now' } } }));
    show();
    await screen.findByRole('tab', { name: 'Hair' });
    fireEvent.click(document.querySelector('[data-option-id="50"]') as HTMLElement);
    fireEvent.click(saveButton());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('You cannot change this right now');
    expect(onClose).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(faceVersion(PID)).toBe(0);
    expect(saveButton().disabled).toBe(false); // can retry
  });

  it('an HTTP error from the server (403 / 400) shows the server text verbatim', async () => {
    setFaceEditorTransport(transport({ save: { status: 403, json: { error: 'Option 12/50 is not free' } } }));
    show();
    await screen.findByRole('tab', { name: 'Hair' });
    fireEvent.click(document.querySelector('[data-option-id="50"]') as HTMLElement);
    fireEvent.click(saveButton());
    expect((await screen.findByRole('alert')).textContent).toBe('Option 12/50 is not free');
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('options that cannot be loaded: the message, a Retry that asks again, no editor', async () => {
    let n = 0;
    setFaceEditorTransport(async (method, path, body) => {
      calls.push({ method, path, body });
      n++;
      return n === 1 ? { status: 502, json: { error: 'Game unreachable' } } : { status: 200, json: makeOptions() };
    });
    show();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Game unreachable');
    expect(screen.queryByRole('tab')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('tab', { name: 'Hair' });
    expect(calls.filter((c) => c.method === 'GET')).toHaveLength(2);
  });

  it('Reset throws the changes away and disables Save again', async () => {
    show();
    await screen.findByRole('tab', { name: 'Hair' });
    fireEvent.click(document.querySelector('[data-option-id="77"]') as HTMLElement);
    expect(saveButton().disabled).toBe(false);
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(saveButton().disabled).toBe(true);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
    expect(document.querySelector('[data-option-id="95"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('the preview follows the pick (data-hair of the big face)', async () => {
    show();
    await screen.findByRole('tab', { name: 'Hair' });
    const big = () => document.querySelector('.fe-preview svg') as SVGElement;
    expect(big().getAttribute('data-hair')).toBe('95');
    fireEvent.click(document.querySelector('[data-option-id="76"]') as HTMLElement);
    expect(big().getAttribute('data-hair')).toBe('76');
    expect(big().getAttribute('width')).toBe('160');
  });
});
