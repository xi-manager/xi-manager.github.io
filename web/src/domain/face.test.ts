import { beforeEach, describe, expect, it } from 'vitest';
import {
  ACCESSORY_ART,
  ACCESSORY_GLASSES,
  BROW_ART,
  BROW_IDS,
  EYES_ART,
  EYES_IDS,
  FACE_MAPPING,
  FACE_SCHEMA,
  FACIAL_ART,
  FACIAL_IDS,
  HAIR_ART,
  HAIR_IDS,
  MOUTH_ART,
  agedColor,
  ageLook,
  fallbackFace,
  hash32,
  parseFace,
  parseRgb,
  resolveAccessory,
  resolveBrow,
  resolveEyes,
  resolveFacial,
  resolveHair,
  teamRgb,
} from './face';
import { FACE_TTL_MS, MAX_IN_FLIGHT, faceVersion, invalidateFace, loadFace, peakInFlight, peekFace, resetFaceCache, setFaceFetcher, subscribeFaces } from './faceCache';

// Descriptor of a real player: types 11-15 only (no facial hair, no accessory). Ids are real ones of the game.
const REAL = {
  items: [
    { type: 11, id: 49, rgb: { r: 179, g: 139, b: 112 } },
    { type: 12, id: 95, rgb: { r: 87, g: 68, b: 53 } },
    { type: 13, id: 52, rgb: { r: 166, g: 150, b: 140 } },
    { type: 14, id: 93, rgb: { r: 87, g: 68, b: 53 } },
    { type: 15, id: 56 },
  ],
};

describe('parseRgb', () => {
  it('accepts object, array, "r,g,b", rgb() and hex; rejects the rest', () => {
    const c = { r: 179, g: 139, b: 112 };
    expect(parseRgb({ r: 179, g: 139, b: 112 })).toEqual(c);
    expect(parseRgb([179, 139, 112])).toEqual(c);
    expect(parseRgb('179,139,112')).toEqual(c);
    expect(parseRgb('rgb( 179, 139, 112 )')).toEqual(c);
    expect(parseRgb('#b38b70')).toEqual(c);
    expect(parseRgb('nope')).toBeNull();
    expect(parseRgb(null)).toBeNull();
    expect(parseRgb({ r: 1 })).toBeNull();
    expect(parseRgb([300, -5, 12])).toEqual({ r: 255, g: 0, b: 12 }); // clamped
  });
});

describe('id -> art mapping table (REAL style ids, never "id mod n")', () => {
  it('lists exactly the real ids of the game', () => {
    expect([...HAIR_IDS]).toEqual([50, 51, 75, 76, 77, 78, 94, 95, 96, 97]);
    expect([...BROW_IDS]).toEqual([54, 55, 69, 70, 90, 91, 92, 93]);
    expect([...EYES_IDS]).toEqual([52, 53]);
    expect([...FACIAL_IDS]).toEqual([58, 59, 68, 71, 72, 73, 74, 98, 99]);
    expect(ACCESSORY_GLASSES).toBe(60);
  });

  it('every real id has a described piece of art; hair 0 = bald, facial 0 and accessory 0 = none', () => {
    expect(Object.keys(HAIR_ART).map(Number).sort((a, b) => a - b)).toEqual([0, ...HAIR_IDS]);
    expect(Object.keys(BROW_ART).map(Number)).toEqual([...BROW_IDS]);
    expect(Object.keys(EYES_ART).map(Number)).toEqual([...EYES_IDS]);
    expect(Object.keys(FACIAL_ART).map(Number).sort((a, b) => a - b)).toEqual([0, ...FACIAL_IDS]);
    expect(Object.keys(MOUTH_ART).map(Number)).toEqual([56]);
    expect(Object.keys(ACCESSORY_ART).map(Number)).toEqual([0, 60, 61]);
    const rows = FACE_MAPPING.filter((m) => m.type === 12);
    expect(rows).toHaveLength(11);
    expect(FACE_MAPPING.find((m) => m.type === 12 && m.id === 0)?.art).toMatch(/bald/);
    expect(FACE_MAPPING.find((m) => m.type === 14 && m.id === 54)).toBeDefined(); // type 14 is EYEBROWS, not a beard
  });

  it('a known id maps to itself (a plain "mod" would not): 95 -> 95, 0 -> bald, 93 -> 93', () => {
    for (const id of HAIR_IDS) expect(resolveHair(id)).toBe(id);
    for (const id of BROW_IDS) expect(resolveBrow(id)).toBe(id);
    for (const id of EYES_IDS) expect(resolveEyes(id)).toBe(id);
    for (const id of FACIAL_IDS) expect(resolveFacial(id)).toBe(id);
    expect(resolveHair(0)).toBe(0);
    expect(resolveFacial(0)).toBe(0);
  });

  it('an id the game may add later still gets a face: deterministic and always one of ours', () => {
    expect(HAIR_IDS).toContain(resolveHair(123));
    expect(resolveHair(123)).toBe(resolveHair(123));
    expect(BROW_IDS).toContain(resolveBrow(7));
    expect(FACIAL_IDS).toContain(resolveFacial(500));
    expect(EYES_IDS).toContain(resolveEyes(54));
  });

  it('any non-zero accessory draws the glasses (60 free, 61 paid); 0 = none', () => {
    expect(resolveAccessory(60)).toBe(60);
    expect(resolveAccessory(61)).toBe(60);
    expect(resolveAccessory(0)).toBe(0);
  });
});

describe('parseFace: descriptor -> spec', () => {
  it('real descriptor (types 11-15): colours as is, ids from the table, no facial hair or accessory', () => {
    const f = parseFace(REAL);
    expect(f).not.toBeNull();
    expect(f?.schema).toBe(FACE_SCHEMA);
    expect(f?.skin).toEqual({ r: 179, g: 139, b: 112 });
    expect(f?.skinId).toBe(49);
    expect(f?.hairId).toBe(95); // spiky
    expect(f?.hair).toEqual({ r: 87, g: 68, b: 53 });
    expect(f?.eyesId).toBe(52);
    expect(f?.browId).toBe(93); // type 14 = eyebrows
    expect(f?.brow).toEqual({ r: 87, g: 68, b: 53 });
    expect(f?.mouthId).toBe(56);
    expect(f?.facialId).toBe(0);
    expect(f?.accId).toBe(0);
    expect(f?.generated).toBe(false);
  });

  it('missing types: 12 -> bald, 13 -> eyes 52, 14 -> eyebrows 54, 15 -> mouth 56, 16 and 17 -> none', () => {
    const f = parseFace({ items: [{ type: 11, id: 1, rgb: [200, 160, 130] }] });
    expect(f).toMatchObject({ hairId: 0, eyesId: 52, browId: 54, mouthId: 56, facialId: 0, accId: 0, generated: false });
  });

  it('type 16 and 17 are read when present (facial hair 73, glasses 60)', () => {
    const f = parseFace({ items: [...REAL.items, { type: 16, id: 73, rgb: { r: 40, g: 30, b: 20 } }, { type: 17, id: 60 }] });
    expect(f?.facialId).toBe(73);
    expect(f?.facial).toEqual({ r: 40, g: 30, b: 20 });
    expect(f?.accId).toBe(60);
  });

  it('type 16 with id 0 and type 17 with id 0 mean none', () => {
    const f = parseFace({ items: [...REAL.items, { type: 16, id: 0, rgb: null }, { type: 17, id: 0 }] });
    expect(f?.facialId).toBe(0);
    expect(f?.accId).toBe(0);
  });

  it('a null rgb on hair / brows falls back to a sensible colour, never to NaN', () => {
    const f = parseFace({ items: [{ type: 11, id: 1, rgb: [200, 160, 130] }, { type: 12, id: 50, rgb: null }, { type: 14, id: 54, rgb: null }] });
    expect(f?.hair).toBeDefined();
    expect(Number.isNaN(f?.brow.r)).toBe(false);
  });

  it('is null without a skin colour or with a malformed answer', () => {
    expect(parseFace(null)).toBeNull();
    expect(parseFace({})).toBeNull();
    expect(parseFace({ items: [{ type: 12, id: 50, rgb: [1, 2, 3] }] })).toBeNull();
    expect(parseFace({ items: [{ type: 11, id: 1, rgb: null }] })).toBeNull();
  });
});

describe('ageing', () => {
  it('under 33: no grey, no temples, no lines', () => {
    expect(ageLook(22)).toEqual({ grey: 0, temples: 0, lines: 0, browWeight: 0 });
    expect(ageLook(32)).toEqual({ grey: 0, temples: 0, lines: 0, browWeight: 0 });
    expect(ageLook(undefined).grey).toBe(0);
  });

  it('>= 33: grey temples and a grey mix; >= 38: more grey and clearer lines; grey never goes down with age', () => {
    const a33 = ageLook(33);
    const a37 = ageLook(37);
    const a38 = ageLook(38);
    const a45 = ageLook(45);
    expect(a33.temples).toBeGreaterThan(0);
    expect(a33.grey).toBeGreaterThan(0);
    expect(a33.lines).toBe(1);
    expect(a38.lines).toBe(2);
    expect(a38.temples).toBe(1);
    expect(a38.grey).toBeGreaterThan(a37.grey);
    expect(a45.grey).toBeGreaterThanOrEqual(a38.grey);
    expect(a45.grey).toBeLessThanOrEqual(0.7);
    expect(a38.browWeight).toBeGreaterThan(a33.browWeight);
  });

  it('greying keeps the real colour at 0 and moves towards grey otherwise', () => {
    const brown = { r: 87, g: 68, b: 53 };
    expect(agedColor(brown, 0)).toEqual(brown);
    const aged = agedColor(brown, 0.5);
    expect(aged.r).toBeGreaterThan(brown.r);
    expect(aged.b).toBeGreaterThan(brown.b);
  });
});

describe('fallback face (id 0 or failed call)', () => {
  it('is deterministic for a key, flagged as generated, uses real ids, and varies between keys', () => {
    expect(fallbackFace(14274493)).toEqual(fallbackFace(14274493));
    expect(fallbackFace('Mario Apanta').generated).toBe(true);
    for (let i = 0; i < 60; i++) {
      const f = fallbackFace(1000 + i);
      expect(f.hairId === 0 || (HAIR_IDS as readonly number[]).includes(f.hairId)).toBe(true);
      expect(BROW_IDS as readonly number[]).toContain(f.browId);
      expect(f.facialId === 0 || (FACIAL_IDS as readonly number[]).includes(f.facialId)).toBe(true);
    }
    const faces = new Set(Array.from({ length: 40 }, (_, i) => JSON.stringify(fallbackFace(1000 + i))));
    expect(faces.size).toBeGreaterThan(15);
    expect(hash32('a')).toBe(hash32('a'));
    expect(hash32('a')).not.toBe(hash32('b'));
  });
});

describe('team colours', () => {
  it('uses the game colour when given, otherwise a deterministic colour from the team id', () => {
    expect(teamRgb(1000001, { r: 10, g: 20, b: 30 })).toEqual({ r: 10, g: 20, b: 30 });
    expect(teamRgb(1000001)).toEqual(teamRgb(1000001));
    expect(teamRgb(1000001)).not.toEqual(teamRgb(1000006));
  });
});

describe('face loading and cache', () => {
  beforeEach(() => {
    resetFaceCache();
    setFaceFetcher(null);
  });

  it('de-duplicates requests per player and never has more than 4 in flight', async () => {
    let calls = 0;
    let running = 0;
    let peak = 0;
    setFaceFetcher(async () => {
      calls++;
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return REAL;
    });
    const ids = Array.from({ length: 12 }, (_, i) => 100 + i);
    const results = await Promise.all([...ids, ...ids].map((id) => loadFace(id)));
    expect(results.every((r) => r !== null)).toBe(true);
    expect(calls).toBe(12); // the repeated ids shared the same request
    expect(peak).toBeLessThanOrEqual(MAX_IN_FLIGHT);
    expect(peakInFlight()).toBeLessThanOrEqual(MAX_IN_FLIGHT);
    expect(peakInFlight()).toBeGreaterThan(1);
  });

  it('caches in memory and in localStorage; the second look-up needs no request', async () => {
    let calls = 0;
    setFaceFetcher(async () => {
      calls++;
      return REAL;
    });
    expect(peekFace(7)).toBeUndefined();
    await loadFace(7);
    await loadFace(7);
    expect(calls).toBe(1);
    expect(peekFace(7)?.hairId).toBe(95);
    expect(localStorage.getItem('xi-manager.face.7')).toContain('"hairId":95');
  });

  it('a stored face older than 7 days is dropped; so is one saved by the previous renderer (no schema)', async () => {
    localStorage.setItem('xi-manager.face.9', JSON.stringify({ t: Date.now() - FACE_TTL_MS - 1000, v: fallbackFace(1) }));
    expect(peekFace(9)).toBeUndefined();
    expect(localStorage.getItem('xi-manager.face.9')).toBeNull();
    localStorage.setItem('xi-manager.face.10', JSON.stringify({ t: Date.now() - 1000, v: fallbackFace(1) }));
    expect(peekFace(10)).toBeDefined();
    localStorage.setItem('xi-manager.face.11', JSON.stringify({ t: Date.now(), v: { skin: { r: 1, g: 2, b: 3 }, hairStyle: 3 } }));
    expect(peekFace(11)).toBeUndefined();
    expect(localStorage.getItem('xi-manager.face.11')).toBeNull();
  });

  it('a failed call answers null (the avatar then draws a generated face) and is not stored for 7 days', async () => {
    setFaceFetcher(async () => {
      throw new Error('down');
    });
    expect(await loadFace(55)).toBeNull();
    expect(peekFace(55)).toBeNull(); // remembered for this session only
    expect(localStorage.getItem('xi-manager.face.55')).toBeNull();
  });

  it('invalidateFace forgets memory, failure mark and localStorage, bumps the version, tells listeners, and the next load asks again', async () => {
    let calls = 0;
    setFaceFetcher(async () => {
      calls++;
      return REAL;
    });
    await loadFace(21);
    expect(peekFace(21)).toBeDefined();
    expect(faceVersion(21)).toBe(0);
    let told = 0;
    const off = subscribeFaces(() => told++);
    invalidateFace(21);
    off();
    expect(told).toBe(1);
    expect(faceVersion(21)).toBe(1);
    expect(peekFace(21)).toBeUndefined();
    expect(localStorage.getItem('xi-manager.face.21')).toBeNull();
    await loadFace(21);
    expect(calls).toBe(2);
    expect(peekFace(21)).toBeDefined();
  });

  it('an answer that arrives AFTER an invalidation is not stored (it would be the old face)', async () => {
    let release: (v: unknown) => void = () => undefined;
    setFaceFetcher(
      () =>
        new Promise((r) => {
          release = r;
        }),
    );
    const p = loadFace(31);
    await new Promise((r) => setTimeout(r, 0));
    invalidateFace(31);
    release(REAL);
    await p;
    expect(peekFace(31)).toBeUndefined();
  });
});
