// Face editor logic (free items only, verified end to end on the real game by the lead).
//   GET  /api/face/options?player_id=ID -> {playerId, items:[{type,id,colorId,rgb}], groups:[{type,name,items:[{id,cost,unlocked}]}], colors:[{id,r,g,b}]}
//   POST /api/face/save {playerId, items:[{type,id,colorId?}]} (1..7 entries). The SERVER builds the game's request, answers
//        403 for any option with cost != 0 (the paid accessory 61 = X-Coins) and 400 for unknown options.
//        Response: the game's {success, errorMessage?, resultObjects}.
// This module never offers and never sends a paid option: `optionState` / `buildSaveBody` are the two guards (the server is the third).
import { MOCK } from '../api';
import { ACCESSORY_PAID, HAIR_IDS, BROW_IDS, EYES_IDS, FACIAL_IDS, ACCESSORY_GLASSES, SKIN_TONES, HAIR_TONES, hslToRgb, parseFace, parseRgb, type FaceSpec, type Rgb } from './face';
import type { PaletteColor } from './facePalette';
import { transport as apiTransport } from '../api/transport';

export type FeatureKey = 'hair' | 'brows' | 'eyes' | 'facial' | 'accessory' | 'skin';

/** Tabs of the editor, in order. `color` = the item carries a colour from the palette. */
export const FEATURES: { key: FeatureKey; type: number; color: boolean }[] = [
  { key: 'hair', type: 12, color: true },
  { key: 'brows', type: 14, color: true },
  { key: 'eyes', type: 13, color: true },
  { key: 'facial', type: 16, color: true },
  { key: 'accessory', type: 17, color: false },
  { key: 'skin', type: 11, color: true },
];
export const featureOf = (key: FeatureKey) => FEATURES.find((f) => f.key === key) as (typeof FEATURES)[number];
/** The server accepts 1..7 entries per save. (Names are never offered: they cost real money; the mouth has one style.) */
export const MAX_SAVE_ITEMS = 7;

export interface OptionItem {
  type: number;
  id: number;
  colorId?: number;
  rgb?: unknown;
}
export interface GroupItem {
  id: number;
  cost: number;
  unlocked: boolean;
}
export interface OptionGroup {
  type: number;
  name: string;
  /** Colour ids the game accepts for this part (it answers "Wrong color posted" for any other). Empty = no colour choice. */
  colorIds: number[];
  items: GroupItem[];
}
export interface FaceOptions {
  playerId: number;
  items: OptionItem[];
  groups: OptionGroup[];
  colors: PaletteColor[];
}

/** The palette colours the game accepts for a part (group.colorIds). Falls back to the whole palette only when the server sent no lists at all. */
export function allowedColors(options: FaceOptions, type: number): PaletteColor[] {
  const g = options.groups.find((x) => x.type === type);
  const anyLists = options.groups.some((x) => x.colorIds.length > 0);
  if (!anyLists) return options.colors;
  if (!g) return [];
  return options.colors.filter((c) => g.colorIds.includes(c.id));
}

/** Nearest allowed colour (RGB distance) of a part to a given colour id of the palette; undefined when the part has no colours. */
export function nearestAllowed(options: FaceOptions, type: number, colorId: number | undefined): number | undefined {
  const allowed = allowedColors(options, type);
  if (allowed.length === 0) return undefined;
  if (colorId !== undefined && allowed.some((c) => c.id === colorId)) return colorId;
  const ref = colorId !== undefined ? options.colors.find((c) => c.id === colorId) : undefined;
  if (!ref) return allowed[0].id;
  let best = allowed[0];
  let bd = Infinity;
  for (const c of allowed) {
    const d = Math.hypot(c.r - ref.r, c.g - ref.g, c.b - ref.b);
    if (d < bd) { bd = d; best = c; }
  }
  return best.id;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** Tolerant parser of GET /api/face/options; null when the answer has no usable groups. */
export function parseFaceOptions(json: unknown): FaceOptions | null {
  if (!json || typeof json !== 'object') return null;
  const o = json as { playerId?: unknown; items?: unknown; groups?: unknown; colors?: unknown };
  if (!Array.isArray(o.groups) || !Array.isArray(o.items)) return null;
  const items: OptionItem[] = [];
  for (const it of o.items) {
    const r = it as { type?: unknown; id?: unknown; colorId?: unknown; rgb?: unknown } | null;
    const type = num(r?.type);
    const id = num(r?.id);
    if (type === undefined || id === undefined) continue;
    items.push({ type, id, colorId: num(r?.colorId), rgb: r?.rgb });
  }
  const groups: OptionGroup[] = [];
  for (const g of o.groups) {
    const r = g as { type?: unknown; name?: unknown; items?: unknown; colorIds?: unknown } | null;
    const type = num(r?.type);
    if (type === undefined || !Array.isArray(r?.items)) continue;
    const list: GroupItem[] = [];
    for (const gi of r?.items as unknown[]) {
      const x = gi as { id?: unknown; cost?: unknown; unlocked?: unknown } | null;
      const id = num(x?.id);
      if (id === undefined) continue;
      list.push({ id, cost: num(x?.cost) ?? 0, unlocked: x?.unlocked !== false });
    }
    const colorIds = Array.isArray(r?.colorIds) ? (r?.colorIds as unknown[]).filter((x): x is number => typeof x === 'number') : [];
    groups.push({ type, name: typeof r?.name === 'string' ? r.name : '', colorIds, items: list });
  }
  const colors: PaletteColor[] = [];
  if (Array.isArray(o.colors)) {
    for (const c of o.colors) {
      const r = c as { id?: unknown; r?: unknown; g?: unknown; b?: unknown } | null;
      const id = num(r?.id);
      if (id !== undefined && num(r?.r) !== undefined && num(r?.g) !== undefined && num(r?.b) !== undefined) colors.push({ id, r: r?.r as number, g: r?.g as number, b: r?.b as number });
    }
  }
  return { playerId: num(o.playerId) ?? 0, items, groups, colors };
}

/* ----------------------------- option state ----------------------------- */

export type OptionState = 'free' | 'paid' | 'locked' | 'forbidden';

/**
 * free = can be offered and sent; paid = cost > 0 (NOT offered, only counted); locked = free but not unlocked (shown
 * disabled with the reason); forbidden = the paid accessory 61 (never offered, whatever the server says).
 */
export function optionState(type: number, item: GroupItem): OptionState {
  if (type === 17 && item.id === ACCESSORY_PAID) return 'forbidden';
  if (item.cost > 0) return 'paid';
  if (!item.unlocked) return 'locked';
  return 'free';
}

export interface Strip {
  /** options shown in the strip (free and locked) */
  shown: { id: number; state: 'free' | 'locked' }[];
  /** how many paid / forbidden options were left out */
  hidden: number;
}

export function stripFor(options: FaceOptions, type: number): Strip {
  const g = options.groups.find((x) => x.type === type);
  const shown: Strip['shown'] = [];
  let hidden = 0;
  for (const it of g?.items ?? []) {
    const st = optionState(type, it);
    if (st === 'free' || st === 'locked') shown.push({ id: it.id, state: st });
    else hidden++;
  }
  return { shown, hidden };
}

/* -------------------------------- draft -------------------------------- */

export type Draft = Record<number, { id?: number; colorId?: number }>;

export const currentItem = (options: FaceOptions, type: number): OptionItem | undefined => options.items.find((i) => i.type === type);

/** What a feature would be after the draft (id and colour). */
export function effective(options: FaceOptions, draft: Draft, type: number): { id: number; colorId?: number } {
  const cur = currentItem(options, type);
  const d = draft[type];
  return { id: d?.id ?? cur?.id ?? 0, colorId: d?.colorId ?? cur?.colorId };
}

const same = (a: { id: number; colorId?: number }, b: { id: number; colorId?: number }): boolean => a.id === b.id && (a.colorId ?? null) === (b.colorId ?? null);

/** Feature types whose draft differs from what the player has now. */
export function changedTypes(options: FaceOptions, draft: Draft): number[] {
  return FEATURES.filter((f) => {
    if (!draft[f.type]) return false;
    const cur = currentItem(options, f.type);
    return !same(effective(options, draft, f.type), { id: cur?.id ?? 0, colorId: cur?.colorId });
  }).map((f) => f.type);
}

export const isDirty = (options: FaceOptions, draft: Draft): boolean => changedTypes(options, draft).length > 0;

const colorRgb = (options: FaceOptions, colorId: number | undefined, fallback: unknown): Rgb | null => {
  const c = colorId !== undefined ? options.colors.find((x) => x.id === colorId) : undefined;
  return c ? { r: c.r, g: c.g, b: c.b } : parseRgb(fallback);
};

/** The face the player would have after the draft, drawn with OUR renderer (the same parse as a real descriptor). */
export function specFromDraft(options: FaceOptions, draft: Draft): FaceSpec | null {
  const types = new Set<number>([...options.items.map((i) => i.type), ...Object.keys(draft).map(Number)]);
  const items: { type: number; id: number; rgb: Rgb | null }[] = [];
  for (const type of types) {
    const cur = currentItem(options, type);
    const eff = effective(options, draft, type);
    if (type === 16 && eff.id === 0) continue; // no facial hair
    if (type === 17 && eff.id === 0) continue;
    items.push({ type, id: eff.id, rgb: colorRgb(options, eff.colorId, cur?.rgb) });
  }
  return parseFace({ items });
}

/* ------------------------------ save body ------------------------------ */

export class FaceEditError extends Error {
  code: 'nothing' | 'not_free' | 'unknown_color' | 'color_not_allowed' | 'too_many';
  constructor(code: FaceEditError['code'], message: string) {
    super(message);
    this.name = 'FaceEditError';
    this.code = code;
  }
}

export interface SaveItem {
  type: number;
  id: number;
  colorId?: number;
}
export interface SaveBody {
  playerId: number;
  items: SaveItem[];
}

/**
 * The exact POST body. Only the features that changed are sent (1..7). Guards: the option must be listed in the group
 * with cost 0 and unlocked, type 17 / id 61 is never sent, colours must exist in the palette. A new beard without a
 * colour of its own takes the colour of the (possibly new) hair, like the game's editor.
 */
export function buildSaveBody(playerId: number, options: FaceOptions, draft: Draft): SaveBody {
  const items: SaveItem[] = [];
  for (const type of changedTypes(options, draft)) {
    const f = FEATURES.find((x) => x.type === type);
    if (!f) continue;
    const eff = effective(options, draft, type);
    if (type === 17 && eff.id === ACCESSORY_PAID) throw new FaceEditError('not_free', 'The paid accessory is never saved');
    const group = options.groups.find((g) => g.type === type);
    const opt = group?.items.find((i) => i.id === eff.id);
    if (!opt || optionState(type, opt) !== 'free') throw new FaceEditError('not_free', `Option ${type}/${eff.id} is not free`);
    const entry: SaveItem = { type, id: eff.id };
    if (f.color && !(type === 16 && eff.id === 0)) {
      let colorId = eff.colorId;
      if (colorId === undefined && type === 16) colorId = effective(options, draft, 12).colorId;
      if (colorId !== undefined) {
        if (options.colors.length > 0 && !options.colors.some((c) => c.id === colorId)) throw new FaceEditError('unknown_color', `Colour ${colorId} is not in the palette`);
        // the game only takes the colours listed for this part: a hair colour is not always valid for a beard
        const fixed = nearestAllowed(options, type, colorId);
        if (fixed === undefined && options.groups.some((x) => x.colorIds.length > 0)) throw new FaceEditError('color_not_allowed', `Part ${type} takes no colour`);
        if (fixed !== undefined) colorId = fixed;
        entry.colorId = colorId;
      }
    }
    items.push(entry);
  }
  if (items.length === 0) throw new FaceEditError('nothing', 'Nothing to save');
  if (items.length > MAX_SAVE_ITEMS) throw new FaceEditError('too_many', 'Too many items');
  if (items.some((i) => i.type === 17 && i.id === ACCESSORY_PAID)) throw new FaceEditError('not_free', 'The paid accessory is never saved');
  return { playerId, items };
}

/* ------------------------------ transport ------------------------------ */

export class FaceApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'FaceApiError';
    this.status = status;
  }
}

export interface Reply {
  status: number;
  json: unknown;
}
export type FaceTransport = (method: 'GET' | 'POST', path: string, body?: unknown) => Promise<Reply>;

const realTransport: FaceTransport = async (method, path, body) => {
  if (typeof fetch !== 'function') throw new FaceApiError(0, 'network');
  let res: Response;
  try {
    res = await apiTransport(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new FaceApiError(0, 'network');
  }
  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    /* not JSON */
  }
  return { status: res.status, json };
};

let override: FaceTransport | null = null;
/** Read lazily (never at import time): a test that replaces '../api' by a partial mock must not break just by loading this module. */
const isMock = (): boolean => {
  try {
    return MOCK === true;
  } catch {
    return false;
  }
};
const transport: FaceTransport = (method, path, body) => (override ?? (isMock() ? mockTransport : realTransport))(method, path, body);
/** Tests inject a transport (null restores the default one). */
export function setFaceEditorTransport(t: FaceTransport | null): void {
  override = t;
}

function messageOf(json: unknown, status: number): string {
  const j = json as { error?: unknown; errorMessage?: unknown; message?: unknown; Message?: unknown } | undefined;
  for (const v of [j?.errorMessage, j?.error, j?.message, j?.Message]) if (typeof v === 'string' && v) return v;
  return `HTTP ${status}`;
}

export async function fetchFaceOptions(playerId: number): Promise<FaceOptions> {
  const r = await transport('GET', `/api/face/options?player_id=${encodeURIComponent(String(playerId))}`);
  if (r.status < 200 || r.status >= 300) throw new FaceApiError(r.status, messageOf(r.json, r.status));
  const o = parseFaceOptions(r.json);
  if (!o) throw new FaceApiError(r.status, 'unreadable');
  return { ...o, playerId: o.playerId || playerId };
}

export interface SaveResult {
  success: boolean;
  /** the server's / the game's message, verbatim */
  message?: string;
}

/** POSTs the body; a non-2xx answer becomes a FaceApiError with the server's message; a 2xx answer carries the game's {success, errorMessage}. */
export async function saveFace(body: SaveBody): Promise<SaveResult> {
  const r = await transport('POST', '/api/face/save', body);
  if (r.status < 200 || r.status >= 300) throw new FaceApiError(r.status, messageOf(r.json, r.status));
  const j = r.json as { success?: unknown; errorMessage?: unknown } | undefined;
  if (j?.success === false) return { success: false, message: typeof j.errorMessage === 'string' && j.errorMessage ? j.errorMessage : undefined };
  return { success: true };
}

/* ------------------------- mock (VITE_MOCK=1, no server) ------------------------- */

function mockPalette(): PaletteColor[] {
  const out: PaletteColor[] = [];
  let id = 1;
  for (let i = 0; i < 14; i++) {
    const a = SKIN_TONES[Math.min(SKIN_TONES.length - 1, Math.floor((i / 14) * SKIN_TONES.length))];
    const b = SKIN_TONES[Math.min(SKIN_TONES.length - 1, Math.floor((i / 14) * SKIN_TONES.length) + 1)];
    const t = ((i / 14) * SKIN_TONES.length) % 1;
    out.push({ id: id++, r: Math.round(a.r + (b.r - a.r) * t), g: Math.round(a.g + (b.g - a.g) * t), b: Math.round(a.b + (b.b - a.b) * t) });
  }
  for (const c of HAIR_TONES) out.push({ id: id++, ...c });
  for (let l = 0; id <= 40; l++) out.push({ id: id++, r: 20 + l * 6, g: 16 + l * 5, b: 14 + l * 4 });
  for (let h = 0; id <= 71; h++) {
    const c = hslToRgb((h * 37) % 360, 0.7, 0.5);
    out.push({ id: id++, r: c.r, g: c.g, b: c.b });
  }
  return out;
}

const MOCK_COLORS = mockPalette();
const mockSaved = new Map<number, Record<number, { id: number; colorId?: number }>>();

function mockOptions(playerId: number): unknown {
  const base: Record<number, { id: number; colorId?: number }> = { 11: { id: 49, colorId: 4 }, 12: { id: HAIR_IDS[playerId % HAIR_IDS.length], colorId: 16 }, 13: { id: EYES_IDS[0], colorId: 20 }, 14: { id: BROW_IDS[0], colorId: 16 }, 15: { id: 56 } };
  const cur = { ...base, ...(mockSaved.get(playerId) ?? {}) };
  const rgbOf = (colorId?: number) => {
    const c = MOCK_COLORS.find((x) => x.id === colorId);
    return c ? { r: c.r, g: c.g, b: c.b } : null;
  };
  return {
    playerId,
    items: Object.entries(cur).map(([type, v]) => ({ type: Number(type), id: v.id, colorId: v.colorId ?? 0, rgb: rgbOf(v.colorId) })),
    groups: [
      { type: 12, name: 'Hair', colorIds: [], items: [0, ...HAIR_IDS].map((id) => ({ id, cost: 0, unlocked: true })) },
      { type: 13, name: 'Eyes', colorIds: [], items: EYES_IDS.map((id) => ({ id, cost: 0, unlocked: true })) },
      { type: 14, name: 'Eyebrows', colorIds: [], items: BROW_IDS.map((id) => ({ id, cost: 0, unlocked: true })) },
      { type: 16, name: 'Facial hair', colorIds: [], items: [0, ...FACIAL_IDS].map((id) => ({ id, cost: 0, unlocked: true })) },
      {
        type: 17,
        name: 'Accessories',
        items: [
          { id: 0, cost: 0, unlocked: true },
          { id: ACCESSORY_GLASSES, cost: 0, unlocked: true },
          { id: ACCESSORY_PAID, cost: 5, unlocked: false },
        ],
      },
    ],
    colors: MOCK_COLORS,
  };
}

async function mockTransport(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Reply> {
  if (method === 'GET' && path.startsWith('/api/face/options')) {
    const id = Number(new URL(path, 'http://x').searchParams.get('player_id'));
    return { status: 200, json: mockOptions(id) };
  }
  if (method === 'POST' && path === '/api/face/save') {
    const b = body as SaveBody;
    if (b.items.some((i) => i.type === 17 && i.id === ACCESSORY_PAID)) return { status: 403, json: { error: 'This option is not free' } };
    const cur = mockSaved.get(b.playerId) ?? {};
    for (const i of b.items) cur[i.type] = { id: i.id, colorId: i.colorId };
    mockSaved.set(b.playerId, cur);
    return { status: 200, json: { success: true, resultObjects: [] } };
  }
  return { status: 404, json: { error: 'not found' } };
}
