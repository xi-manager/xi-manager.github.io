// Face editor logic: options parsing, free-only guards, the exact POST bodies, draft -> preview, palette grouping, transport errors.
import { afterEach, describe, expect, it } from 'vitest';
import { ACCESSORY_PAID, rgbToHsl } from './face';
import {
  FEATURES,
  FaceApiError,
  FaceEditError,
  buildSaveBody,
  changedTypes,
  effective,
  fetchFaceOptions,
  isDirty,
  optionState,
  parseFaceOptions,
  saveFace,
  setFaceEditorTransport,
  specFromDraft,
  stripFor,
  type FaceOptions,
  type FaceTransport,
} from './faceEditor';
import { isNaturalEye, isNaturalHair, paletteFor, skinSwatches } from './facePalette';
import { makeOptions, palette71 } from './faceFixtures';

afterEach(() => setFaceEditorTransport(null));

const PID = 16960749;
const withGroup = (o: FaceOptions, type: number, mutate: (items: { id: number; cost: number; unlocked: boolean }[]) => void): FaceOptions => {
  const copy = structuredClone(o);
  mutate((copy.groups.find((g) => g.type === type) as FaceOptions['groups'][number]).items);
  return copy;
};

describe('parseFaceOptions', () => {
  it('reads the documented shape: items, groups with cost / unlocked, colours', () => {
    const parsed = parseFaceOptions(JSON.parse(JSON.stringify(makeOptions())));
    expect(parsed).not.toBeNull();
    expect(parsed?.playerId).toBe(PID);
    expect(parsed?.colors).toHaveLength(71);
    expect(parsed?.groups.find((g) => g.type === 17)?.items).toEqual([
      { id: 0, cost: 0, unlocked: true },
      { id: 60, cost: 0, unlocked: true },
      { id: 61, cost: 5, unlocked: false },
    ]);
    expect(parsed?.items.find((i) => i.type === 12)).toMatchObject({ id: 95, colorId: 16 });
  });

  it('is null for junk and tolerates missing cost / unlocked (free and unlocked)', () => {
    expect(parseFaceOptions(null)).toBeNull();
    expect(parseFaceOptions({ items: [] })).toBeNull();
    const o = parseFaceOptions({ items: [], groups: [{ type: 12, name: 'Hair', items: [{ id: 50 }, { nope: 1 }] }], colors: [{ id: 1, r: 1, g: 2, b: 3 }, { id: 2 }] });
    expect(o?.groups[0].items).toEqual([{ id: 50, cost: 0, unlocked: true }]);
    expect(o?.colors).toHaveLength(1);
  });
});

describe('free options only', () => {
  it('optionState: free, paid (cost > 0), locked (not unlocked), forbidden (accessory 61, whatever the server says)', () => {
    expect(optionState(12, { id: 50, cost: 0, unlocked: true })).toBe('free');
    expect(optionState(12, { id: 51, cost: 3, unlocked: true })).toBe('paid');
    expect(optionState(12, { id: 51, cost: 3, unlocked: false })).toBe('paid');
    expect(optionState(12, { id: 51, cost: 0, unlocked: false })).toBe('locked');
    expect(optionState(17, { id: 61, cost: 5, unlocked: false })).toBe('forbidden');
    expect(optionState(17, { id: 61, cost: 0, unlocked: true })).toBe('forbidden');
    expect(optionState(17, { id: 60, cost: 0, unlocked: true })).toBe('free');
  });

  it('the strip never contains paid options or 61; it counts what it hid; locked ones are kept (disabled)', () => {
    const o = makeOptions();
    const acc = stripFor(o, 17);
    expect(acc.shown.map((s) => s.id)).toEqual([0, 60]);
    expect(acc.hidden).toBe(1);
    const odd = withGroup(o, 12, (items) => {
      items.push({ id: 80, cost: 3, unlocked: false }, { id: 81, cost: 0, unlocked: false });
    });
    const hair = stripFor(odd, 12);
    expect(hair.shown.map((s) => s.id)).not.toContain(80);
    expect(hair.shown.find((s) => s.id === 81)?.state).toBe('locked');
    expect(hair.hidden).toBe(1);
    expect(hair.shown).toHaveLength(12);
  });
});

describe('save body: the exact POST body', () => {
  const o = makeOptions();

  it('a new hair style keeps its current colour: {playerId, items:[{type,id,colorId}]}', () => {
    expect(buildSaveBody(PID, o, { 12: { id: 97 } })).toEqual({ playerId: PID, items: [{ type: 12, id: 97, colorId: 16 }] });
  });

  it('a colour-only change sends the same style id with the new colour', () => {
    expect(buildSaveBody(PID, o, { 12: { colorId: 18 } })).toEqual({ playerId: PID, items: [{ type: 12, id: 95, colorId: 18 }] });
    expect(buildSaveBody(PID, o, { 11: { colorId: 6 } })).toEqual({ playerId: PID, items: [{ type: 11, id: 49, colorId: 6 }] });
  });

  it('only changed features are sent, in tab order; the accessory has no colour', () => {
    const body = buildSaveBody(PID, o, {
      11: { colorId: 6 },
      17: { id: 60 },
      16: { id: 73 },
      14: { id: 54 },
      12: { id: 97, colorId: 18 },
      13: { id: 52 }, // unchanged: not sent
    });
    expect(body).toEqual({
      playerId: PID,
      items: [
        { type: 12, id: 97, colorId: 18 },
        { type: 14, id: 54, colorId: 16 },
        { type: 16, id: 73, colorId: 18 }, // a new beard takes the colour of the (new) hair
        { type: 17, id: 60 },
        { type: 11, id: 49, colorId: 6 },
      ],
    });
    expect(body.items.length).toBeLessThanOrEqual(7);
  });

  it('a new beard without a hair change takes the current hair colour; removing it sends id 0 without colour', () => {
    expect(buildSaveBody(PID, o, { 16: { id: 73 } }).items).toEqual([{ type: 16, id: 73, colorId: 16 }]);
    const bearded = structuredClone(o);
    bearded.items.push({ type: 16, id: 73, colorId: 14, rgb: { r: 30, g: 24, b: 20 } });
    expect(buildSaveBody(PID, bearded, { 16: { id: 0 } }).items).toEqual([{ type: 16, id: 0 }]);
  });

  it('nothing changed (or a draft equal to the current face) -> "nothing" error, nothing is sent', () => {
    expect(() => buildSaveBody(PID, o, {})).toThrow(FaceEditError);
    expect(() => buildSaveBody(PID, o, { 12: { id: 95, colorId: 16 } })).toThrow(/Nothing/);
    expect(isDirty(o, { 12: { id: 95 } })).toBe(false);
    expect(isDirty(o, { 12: { id: 96 } })).toBe(true);
    expect(changedTypes(o, { 12: { id: 96 }, 14: { id: 93 } })).toEqual([12]);
  });

  it('NEVER includes type 17 / id 61, even when a (wrong) server marks it free', () => {
    expect(() => buildSaveBody(PID, o, { 17: { id: 61 } })).toThrow(FaceEditError);
    const lying = withGroup(o, 17, (items) => {
      const p = items.find((i) => i.id === ACCESSORY_PAID);
      if (p) Object.assign(p, { cost: 0, unlocked: true });
    });
    expect(() => buildSaveBody(PID, lying, { 17: { id: 61 } })).toThrow(/paid accessory/);
    const sent = buildSaveBody(PID, lying, { 17: { id: 60 }, 12: { id: 50 } });
    expect(sent.items.some((i) => i.type === 17 && i.id === 61)).toBe(false);
  });

  it('refuses a paid option, a locked option, an id the game did not list and a colour outside the palette', () => {
    const odd = withGroup(o, 12, (items) => {
      items.push({ id: 80, cost: 3, unlocked: true }, { id: 81, cost: 0, unlocked: false });
    });
    expect(() => buildSaveBody(PID, odd, { 12: { id: 80 } })).toThrow(FaceEditError);
    expect(() => buildSaveBody(PID, odd, { 12: { id: 81 } })).toThrow(FaceEditError);
    expect(() => buildSaveBody(PID, odd, { 12: { id: 4242 } })).toThrow(FaceEditError);
    expect(() => buildSaveBody(PID, odd, { 12: { colorId: 9999 } })).toThrow(/palette/);
  });

  it('effective() merges the draft over the current item', () => {
    expect(effective(o, {}, 12)).toEqual({ id: 95, colorId: 16 });
    expect(effective(o, { 12: { id: 50 } }, 12)).toEqual({ id: 50, colorId: 16 });
    expect(effective(o, {}, 16)).toEqual({ id: 0, colorId: undefined });
  });
});

describe('preview: the draft drawn by our renderer', () => {
  const o = makeOptions();

  it('no draft = the current face', () => {
    const f = specFromDraft(o, {});
    expect(f).toMatchObject({ hairId: 95, browId: 93, eyesId: 52, facialId: 0, accId: 0 });
    expect(f?.skin).toEqual({ r: 179, g: 139, b: 112 });
  });

  it('style and colour changes show up; the colour comes from the palette by colorId', () => {
    const f = specFromDraft(o, { 12: { id: 76, colorId: 21 }, 14: { id: 54 }, 16: { id: 73 }, 17: { id: 60 }, 11: { colorId: 6 } });
    expect(f).toMatchObject({ hairId: 76, browId: 54, facialId: 73, accId: 60 });
    expect(f?.hair).toEqual({ r: 202, g: 170, b: 98 });
    expect(f?.skin).toEqual({ r: 211, g: 160, b: 120 }); // palette colour 6
    expect(f?.facial).toEqual({ r: 202, g: 170, b: 98 }); // a new beard has no colour of its own: it takes the (new) hair colour, exactly what the save sends
  });

  it('bald (hair 0) and no beard (16 = 0) are drawn as such', () => {
    expect(specFromDraft(o, { 12: { id: 0 } })?.hairId).toBe(0);
    const bearded = structuredClone(o);
    bearded.items.push({ type: 16, id: 73, colorId: 14, rgb: { r: 30, g: 24, b: 20 } });
    expect(specFromDraft(bearded, {})?.facialId).toBe(73);
    expect(specFromDraft(bearded, { 16: { id: 0 } })?.facialId).toBe(0);
  });

  it('every feature the editor offers exists in FEATURES, in the documented tab order', () => {
    expect(FEATURES.map((f) => f.key)).toEqual(['hair', 'brows', 'eyes', 'facial', 'accessory', 'skin']);
    expect(FEATURES.map((f) => f.type)).toEqual([12, 14, 13, 16, 17, 11]);
  });
});

describe('palette per feature', () => {
  const colors = palette71();

  it('natural hair colours: black, greys, browns, blondes; not blue, green, pink', () => {
    for (const c of [{ r: 20, g: 16, b: 14 }, { r: 87, g: 68, b: 53 }, { r: 202, g: 170, b: 98 }, { r: 120, g: 120, b: 120 }, { r: 235, g: 235, b: 235 }]) expect(isNaturalHair(c)).toBe(true);
    for (const c of [{ r: 20, g: 60, b: 230 }, { r: 20, g: 200, b: 60 }, { r: 255, g: 40, b: 180 }, { r: 255, g: 60, b: 0 }]) expect(isNaturalHair(c)).toBe(false);
  });

  it('natural eye colours: browns, greys, muted blue-green; not magenta', () => {
    expect(isNaturalEye({ r: 74, g: 52, b: 40 })).toBe(true);
    expect(isNaturalEye({ r: 90, g: 110, b: 130 })).toBe(true);
    expect(isNaturalEye({ r: 255, g: 0, b: 200 })).toBe(false);
  });

  it('hair: natural first (dark to light), then fantasy colours; every colour appears once', () => {
    const groups = paletteFor('hair', colors);
    expect(groups.map((g) => g.key)).toEqual(['natural', 'fantasy']);
    const [nat, fan] = groups;
    const lum = (c: { r: number; g: number; b: number }) => (Math.max(c.r, c.g, c.b) + Math.min(c.r, c.g, c.b)) / 510;
    for (let i = 1; i < nat.colors.length; i++) expect(lum(nat.colors[i])).toBeGreaterThanOrEqual(lum(nat.colors[i - 1]) - 1e-9);
    expect(fan.colors.length).toBeGreaterThan(20);
    expect(nat.colors.length + fan.colors.length).toBe(colors.length);
    expect(nat.colors.some((c) => c.id === 16)).toBe(true); // the brown of the sample player
  });

  it('skin: only tones close to real skin, light to dark, never a fantasy colour', () => {
    const skin = skinSwatches(colors, { r: 179, g: 139, b: 112 });
    expect(skin.length).toBeGreaterThanOrEqual(8);
    expect(skin.length).toBeLessThan(colors.length);
    expect(skin.some((c) => c.id === 4)).toBe(true);
    const lightness = skin.map((c) => rgbToHsl(c).l);
    expect([...lightness].sort((a, b) => b - a)).toEqual(lightness);
    expect(paletteFor('skin', colors, { r: 179, g: 139, b: 112 }).map((g) => g.key)).toEqual(['skin']);
  });

  it('skin never ends up empty when the palette is strange (closest 12 are taken)', () => {
    const odd = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, r: 0, g: i * 12, b: 255 }));
    expect(skinSwatches(odd).length).toBe(12);
  });
});

describe('transport: GET options, POST save, the server message verbatim', () => {
  it('GET /api/face/options?player_id=ID and POST /api/face/save with the exact body', async () => {
    const calls: { method: string; path: string; body?: unknown }[] = [];
    const t: FaceTransport = async (method, path, body) => {
      calls.push({ method, path, body });
      return method === 'GET' ? { status: 200, json: makeOptions() } : { status: 200, json: { success: true, resultObjects: [] } };
    };
    setFaceEditorTransport(t);
    const o = await fetchFaceOptions(PID);
    expect(o.groups.length).toBeGreaterThan(5);
    const body = buildSaveBody(PID, o, { 12: { id: 97 } });
    expect(await saveFace(body)).toEqual({ success: true });
    expect(calls).toEqual([
      { method: 'GET', path: `/api/face/options?player_id=${PID}`, body: undefined },
      { method: 'POST', path: '/api/face/save', body: { playerId: PID, items: [{ type: 12, id: 97, colorId: 16 }] } },
    ]);
  });

  it('the game saying success:false returns its errorMessage; HTTP 403 / 400 throw with the server text', async () => {
    setFaceEditorTransport(async () => ({ status: 200, json: { success: false, errorMessage: 'Game says no' } }));
    expect(await saveFace({ playerId: 1, items: [{ type: 12, id: 50 }] })).toEqual({ success: false, message: 'Game says no' });
    setFaceEditorTransport(async () => ({ status: 403, json: { error: 'Option costs premium currency' } }));
    await expect(saveFace({ playerId: 1, items: [{ type: 12, id: 50 }] })).rejects.toMatchObject({ name: 'FaceApiError', status: 403, message: 'Option costs premium currency' });
    setFaceEditorTransport(async () => ({ status: 400, json: undefined }));
    await expect(saveFace({ playerId: 1, items: [{ type: 12, id: 50 }] })).rejects.toBeInstanceOf(FaceApiError);
  });

  it('unreadable options and HTTP errors are errors, not empty editors', async () => {
    setFaceEditorTransport(async () => ({ status: 200, json: { nope: true } }));
    await expect(fetchFaceOptions(PID)).rejects.toThrow('unreadable');
    setFaceEditorTransport(async () => ({ status: 500, json: { error: 'Boom' } }));
    await expect(fetchFaceOptions(PID)).rejects.toThrow('Boom');
  });
});
