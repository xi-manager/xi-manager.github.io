// Our OWN face system (v2, build 2026-12-29.7). Never the game's art: the BFF only tells us WHICH items a player has
//   GET /api/face?player_id=ID -> {items:[{type, id, rgb|null}]}
// and we draw them with our own SVG (components/FaceArt.tsx).
//
// REAL item types (canvasObject?type=4, confirmed with the game's editor model):
//   11 face / skin (1 shape, colour = skin)        12 hair (style id + colour)       13 eyes (2 styles, colour = iris)
//   14 EYEBROWS (8 styles, colour)                  15 mouth (1 style)                16 facial hair (10 options, 0 = none)
//   17 accessories (60 free, 0 = none; 61 is paid and is never offered)
// A player's descriptor only has the items he has (typically types 11-15); a missing 16 / 17 means none.
//
// The art is chosen by the REAL style id (table below), never by "id mod n". An id we do not know (the game may add
// styles) is mapped deterministically onto one of ours (`resolveStyle`), so the player still gets a face.

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Bumped when the stored shape changes: older cached specs (v1 had `hairStyle`) are dropped by the cache. */
export const FACE_SCHEMA = 2;

export interface FaceSpec {
  schema: typeof FACE_SCHEMA;
  skin: Rgb;
  skinId: number;
  /** 0 = bald, else one of HAIR_IDS */
  hairId: number;
  hair: Rgb;
  eyesId: number;
  /** iris colour */
  eyes: Rgb;
  browId: number;
  brow: Rgb;
  mouthId: number;
  /** 0 = none, else one of FACIAL_IDS */
  facialId: number;
  facial: Rgb;
  /** 0 = none, else ACCESSORY_GLASSES */
  accId: number;
  generated: boolean;
}

/* ------------------------------------------------------------------ */
/* id -> art tables (the "mapping table" of the report; tests assert it) */
/* ------------------------------------------------------------------ */

export const HAIR_IDS = [50, 51, 75, 76, 77, 78, 94, 95, 96, 97] as const;
export const BROW_IDS = [54, 55, 69, 70, 90, 91, 92, 93] as const;
export const EYES_IDS = [52, 53] as const;
export const FACIAL_IDS = [58, 59, 68, 71, 72, 73, 74, 98, 99] as const;
export const MOUTH_IDS = [56] as const;
export const ACCESSORY_GLASSES = 60;
/** The paid accessory (X-Coins): never offered, never sent. */
export const ACCESSORY_PAID = 61;

export const HAIR_ART: Record<number, string> = {
  0: 'bald (scalp highlight, hair only at the sides)',
  50: 'short crop',
  51: 'side parting',
  75: 'textured quiff',
  76: 'slicked back',
  77: 'medium swept (covers the ears)',
  78: 'receding hairline',
  94: 'short curls',
  95: 'spiky crop',
  96: 'long, shoulder length',
  97: 'buzz cut',
};
export const BROW_ART: Record<number, string> = {
  54: 'thin, slightly curved',
  55: 'medium, soft arch',
  69: 'thick, straight',
  70: 'thick, arched',
  90: 'angled, stern (inner end low)',
  91: 'thin, high arch',
  92: 'bushy',
  93: 'light and long',
};
export const EYES_ART: Record<number, string> = { 52: 'almond, open', 53: 'narrow, heavier lid' };
export const FACIAL_ART: Record<number, string> = {
  0: 'none',
  58: 'light stubble',
  59: 'moustache',
  68: 'goatee with moustache',
  71: 'chin strap',
  72: 'short beard with moustache',
  73: 'full beard with moustache',
  74: 'long beard with moustache',
  98: 'moustache with soul patch',
  99: 'heavy stubble',
};
export const MOUTH_ART: Record<number, string> = { 56: 'neutral' };
export const ACCESSORY_ART: Record<number, string> = { 0: 'none', 60: 'glasses', 61: 'glasses (paid: never offered)' };

/** The mapping above as data (docs and tests). */
export const FACE_MAPPING: { type: number; part: string; id: number; art: string }[] = [
  { type: 11, part: 'skin', id: 0, art: 'one face shape; colour = rgb' },
  ...Object.entries(HAIR_ART).map(([id, art]) => ({ type: 12, part: 'hair', id: Number(id), art })),
  ...Object.entries(EYES_ART).map(([id, art]) => ({ type: 13, part: 'eyes', id: Number(id), art })),
  ...Object.entries(BROW_ART).map(([id, art]) => ({ type: 14, part: 'eyebrows', id: Number(id), art })),
  ...Object.entries(MOUTH_ART).map(([id, art]) => ({ type: 15, part: 'mouth', id: Number(id), art })),
  ...Object.entries(FACIAL_ART).map(([id, art]) => ({ type: 16, part: 'facial hair', id: Number(id), art })),
  ...Object.entries(ACCESSORY_ART).map(([id, art]) => ({ type: 17, part: 'accessory', id: Number(id), art })),
];

/** Known id -> itself; unknown id -> a deterministic one of ours (never "id mod n" for KNOWN ids). */
export function resolveStyle(ids: readonly number[], id: number): number {
  if (ids.includes(id)) return id;
  const n = Math.abs(Math.trunc(Number.isFinite(id) ? id : 0));
  return ids[n % ids.length];
}
export const resolveHair = (id: number): number => (id === 0 ? 0 : resolveStyle(HAIR_IDS, id));
export const resolveBrow = (id: number): number => resolveStyle(BROW_IDS, id);
export const resolveEyes = (id: number): number => resolveStyle(EYES_IDS, id);
export const resolveFacial = (id: number): number => (id === 0 ? 0 : resolveStyle(FACIAL_IDS, id));
export const resolveMouth = (id: number): number => resolveStyle(MOUTH_IDS, id);
/** Any non-zero accessory draws the same glasses (60 free, 61 paid). */
export const resolveAccessory = (id: number): number => (id > 0 ? ACCESSORY_GLASSES : 0);

/* ------------------------------------------------------------------ */
/* colours                                                              */
/* ------------------------------------------------------------------ */

const clamp255 = (n: number): number => Math.max(0, Math.min(255, Math.round(n)));

/** Accepts {r,g,b}, [r,g,b], "r,g,b", "rgb(r, g, b)" or "#rrggbb"; anything else -> null. */
export function parseRgb(v: unknown): Rgb | null {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((n) => typeof n === 'number')) {
    return { r: clamp255(v[0] as number), g: clamp255(v[1] as number), b: clamp255(v[2] as number) };
  }
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o.r === 'number' && typeof o.g === 'number' && typeof o.b === 'number') return { r: clamp255(o.r), g: clamp255(o.g), b: clamp255(o.b) };
    return null;
  }
  if (typeof v === 'string') {
    const s = v.trim();
    const hex = /^#?([0-9a-f]{6})$/i.exec(s);
    if (hex) {
      const n = parseInt(hex[1], 16);
      return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    }
    const nums = s.match(/\d+(?:\.\d+)?/g);
    if (nums && nums.length >= 3) return { r: clamp255(Number(nums[0])), g: clamp255(Number(nums[1])), b: clamp255(Number(nums[2])) };
  }
  return null;
}

export const rgbCss = (c: Rgb): string => `rgb(${c.r} ${c.g} ${c.b})`;

/** Multiplies the channels (f < 1 darkens, f > 1 lightens), used for shading and outlines. */
export function shade(c: Rgb, f: number): Rgb {
  return { r: clamp255(c.r * f), g: clamp255(c.g * f), b: clamp255(c.b * f) };
}

/** Linear mix of two colours: t = 0 -> a, t = 1 -> b. */
export function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = Math.max(0, Math.min(1, t));
  return { r: clamp255(a.r + (b.r - a.r) * k), g: clamp255(a.g + (b.g - a.g) * k), b: clamp255(a.b + (b.b - a.b) * k) };
}

/** Relative luminance 0..1 (sRGB), for choosing readable ink on a colour. */
export function luminance(c: Rgb): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}

/** Stable 32-bit hash of a string or number (FNV-1a). */
export function hash32(key: string | number): number {
  const s = String(key);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export const SKIN_TONES: Rgb[] = [
  { r: 247, g: 219, b: 196 },
  { r: 234, g: 192, b: 160 },
  { r: 211, g: 160, b: 120 },
  { r: 179, g: 139, b: 112 },
  { r: 141, g: 99, b: 72 },
  { r: 96, g: 66, b: 49 },
];
export const HAIR_TONES: Rgb[] = [
  { r: 30, g: 24, b: 20 },
  { r: 58, g: 40, b: 28 },
  { r: 87, g: 68, b: 53 },
  { r: 124, g: 82, b: 44 },
  { r: 178, g: 128, b: 56 },
  { r: 202, g: 170, b: 98 },
  { r: 120, g: 120, b: 120 },
];
const EYE_TONES: Rgb[] = [
  { r: 74, g: 52, b: 40 },
  { r: 96, g: 70, b: 48 },
  { r: 90, g: 110, b: 130 },
  { r: 96, g: 120, b: 92 },
  { r: 150, g: 140, b: 130 },
];

/* ------------------------------------------------------------------ */
/* ageing                                                               */
/* ------------------------------------------------------------------ */

export interface AgeLook {
  /** 0..1 share of grey mixed into the hair colour */
  grey: number;
  /** 0..1 strength of the grey temples */
  temples: number;
  /** 0 none, 1 faint, 2 clear (forehead, nasolabial, crow's feet) */
  lines: 0 | 1 | 2;
  /** extra brow weight (viewBox units) */
  browWeight: number;
}

/** >= 33: grey temples and a grey mix; >= 38: more grey and clearer lines and heavier brows. */
export function ageLook(age: number | undefined): AgeLook {
  if (typeof age !== 'number' || !Number.isFinite(age) || age < 33) return { grey: 0, temples: 0, lines: 0, browWeight: 0 };
  if (age < 38) return { grey: round2(0.08 + (age - 33) * 0.03), temples: 0.7, lines: 1, browWeight: 0.1 };
  return { grey: round2(Math.min(0.7, 0.32 + (age - 38) * 0.06)), temples: 1, lines: 2, browWeight: 0.3 };
}
const round2 = (n: number): number => Math.round(n * 100) / 100;

const GREY: Rgb = { r: 168, g: 168, b: 168 };
/** Hair (or beard) colour after ageing. Beards grey a little faster than hair. */
export const agedColor = (c: Rgb, grey: number, factor = 1): Rgb => mixRgb(c, GREY, Math.min(0.85, grey * factor));

/* ------------------------------------------------------------------ */
/* descriptor -> spec                                                   */
/* ------------------------------------------------------------------ */

const posInt = (n: number): number => Math.abs(Math.trunc(n));

/** Deterministic, generated face for a key (transfer id, name...). Always `generated: true`, real style ids. */
export function fallbackFace(key: string | number): FaceSpec {
  const h = hash32(key);
  const hair = HAIR_TONES[(h >>> 3) % HAIR_TONES.length];
  const bald = (h >>> 5) % 12 === 0;
  const facialRoll = (h >>> 9) % 10;
  return {
    schema: FACE_SCHEMA,
    skin: SKIN_TONES[h % SKIN_TONES.length],
    skinId: 0,
    hairId: bald ? 0 : HAIR_IDS[(h >>> 7) % HAIR_IDS.length],
    hair,
    eyesId: EYES_IDS[(h >>> 13) % EYES_IDS.length],
    eyes: EYE_TONES[(h >>> 15) % EYE_TONES.length],
    browId: BROW_IDS[(h >>> 11) % BROW_IDS.length],
    brow: shade(hair, 0.9),
    mouthId: MOUTH_IDS[0],
    facialId: facialRoll < 7 ? 0 : FACIAL_IDS[(h >>> 17) % FACIAL_IDS.length],
    facial: hair,
    accId: (h >>> 21) % 14 === 0 ? ACCESSORY_GLASSES : 0,
    generated: true,
  };
}

/** A realistic-looking descriptor for the design gallery and the squad sample (NOT flagged as generated). */
export const sampleFace = (seed: string | number): FaceSpec => ({ ...fallbackFace(`sample:${seed}`), generated: false });

/** Builds a spec from explicit parts (gallery, editor preview, tests). Missing parts get neutral defaults. */
export function makeFace(parts: Partial<Omit<FaceSpec, 'schema'>> = {}): FaceSpec {
  const hair = parts.hair ?? HAIR_TONES[2];
  return {
    schema: FACE_SCHEMA,
    skin: parts.skin ?? SKIN_TONES[2],
    skinId: parts.skinId ?? 0,
    hairId: parts.hairId ?? HAIR_IDS[0],
    hair,
    eyesId: parts.eyesId ?? EYES_IDS[0],
    eyes: parts.eyes ?? EYE_TONES[0],
    browId: parts.browId ?? BROW_IDS[0],
    brow: parts.brow ?? shade(hair, 0.9),
    mouthId: parts.mouthId ?? MOUTH_IDS[0],
    facialId: parts.facialId ?? 0,
    facial: parts.facial ?? hair,
    accId: parts.accId ?? 0,
    generated: parts.generated ?? false,
  };
}

interface Item {
  id: number;
  rgb: Rgb | null;
}

/**
 * Parses the BFF answer. null when the skin colour (type 11) or the shape of the answer is missing.
 * Missing types: 12 -> bald, 13 -> eyes 52, 14 -> eyebrows 54, 15 -> mouth 56, 16 / 17 -> none.
 */
export function parseFace(json: unknown): FaceSpec | null {
  if (!json || typeof json !== 'object') return null;
  const items = (json as { items?: unknown }).items;
  if (!Array.isArray(items)) return null;
  const byType = new Map<number, Item>();
  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    const o = it as { type?: unknown; id?: unknown; rgb?: unknown };
    if (typeof o.type !== 'number') continue;
    byType.set(o.type, { id: typeof o.id === 'number' ? posInt(o.id) : 0, rgb: parseRgb(o.rgb) });
  }
  const skin = byType.get(11);
  if (!skin || !skin.rgb) return null;
  const hairItem = byType.get(12);
  const hair = hairItem?.rgb ?? HAIR_TONES[2];
  const eyesItem = byType.get(13);
  const browItem = byType.get(14);
  const mouthItem = byType.get(15);
  const facialItem = byType.get(16);
  const accItem = byType.get(17);
  return {
    schema: FACE_SCHEMA,
    skin: skin.rgb,
    skinId: skin.id,
    hairId: hairItem ? resolveHair(hairItem.id) : 0,
    hair,
    eyesId: resolveEyes(eyesItem?.id ?? EYES_IDS[0]),
    eyes: eyesItem?.rgb ? shade(eyesItem.rgb, 0.8) : EYE_TONES[0],
    browId: resolveBrow(browItem?.id ?? BROW_IDS[0]),
    brow: browItem?.rgb ?? shade(hair, 0.9),
    mouthId: resolveMouth(mouthItem?.id ?? MOUTH_IDS[0]),
    facialId: facialItem ? resolveFacial(facialItem.id) : 0,
    facial: facialItem?.rgb ?? hair,
    accId: accItem ? resolveAccessory(accItem.id) : 0,
    generated: false,
  };
}

/* ----------------------------- team colours ----------------------------- */

/** Colour of a team: the game's own kit colour when known, otherwise a deterministic one from the team id. */
export function teamRgb(id: number, fromGame?: { r: number; g: number; b: number } | null): Rgb {
  if (fromGame && [fromGame.r, fromGame.g, fromGame.b].every((n) => typeof n === 'number')) return { r: clamp255(fromGame.r), g: clamp255(fromGame.g), b: clamp255(fromGame.b) };
  const hue = hash32(`team:${id}`) % 360;
  return hslToRgb(hue, 0.55, 0.42);
}

export function hslToRgb(h: number, s: number, l: number): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: clamp255((r + m) * 255), g: clamp255((g + m) * 255), b: clamp255((b + m) * 255) };
}

/** Hue (0..360), saturation and lightness (0..1) of a colour. */
export function rgbToHsl(c: Rgb): { h: number; s: number; l: number } {
  const r = c.r / 255;
  const g = c.g / 255;
  const b = c.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h, s, l };
}
