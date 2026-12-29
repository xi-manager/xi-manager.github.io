// Shield (type 1) and kit (type 2; 3 = away kit with the same groups today, treated as the kit) editor logic.
//   GET  /api/canvas/options?type= -> {type, items:[{type,id,colorId,rgb}], groups:[{type,name,colorIds,items:[{id,cost,unlocked}]}], colors:[{id,r,g,b}]}
//   POST /api/canvas/save {type, items:[{type,id,colorId?}]}  (+ header X-Confirm-Spend = the exact total when it unlocks paid items)
// Rules (verified 2026-12-29, docs/API_NOTES.md 2j): options with cost 0 or unlocked:true are free; an option with cost > 0 and unlocked:false
// costs X-Coins ONCE (charged at save time, then free to use again); each part accepts only the colours of its `group.colorIds`.
// The server computes the same total and refuses (428) when the header is missing or different.
import type { CanvasGroup, CanvasOptions, CanvasSaveBody } from '../api';

export const SHIELD_TYPE = 1;
export const KIT_TYPE = 2;
export type CanvasKind = 'shield' | 'kit';
export const kindOf = (type: number): CanvasKind => (type === SHIELD_TYPE ? 'shield' : 'kit');

/** What each part of the preview is. */
export type PartRole = 'base' | 'pattern' | 'symbol' | 'ribbon' | 'shirt' | 'shirtPattern' | 'shorts' | 'shortsPattern' | 'extra';

const ORDER: Record<CanvasKind, PartRole[]> = {
  shield: ['base', 'pattern', 'symbol', 'ribbon'],
  kit: ['shirt', 'shirtPattern', 'shorts', 'shortsPattern'],
};

/** Name hints, tried before the order. The game's group names are English ("Base", "Pattern", "Symbol", "Ribbon", "Shirt", "Shorts"...). */
const NAME_HINTS: Record<CanvasKind, [RegExp, PartRole][]> = {
  shield: [
    [/ribbon|banner|scroll/i, 'ribbon'],
    [/symbol|emblem|icon|logo|badge/i, 'symbol'],
    [/pattern|stripe/i, 'pattern'],
    [/base|shape|shield|form/i, 'base'],
  ],
  kit: [
    [/short.*(pattern|stripe)|(pattern|stripe).*short/i, 'shortsPattern'],
    [/(shirt|jersey|top).*(pattern|stripe)|(pattern|stripe).*(shirt|jersey|top)|^pattern|^stripe/i, 'shirtPattern'],
    [/short|pants/i, 'shorts'],
    [/shirt|jersey|top|base/i, 'shirt'],
  ],
};

export interface Part {
  group: CanvasGroup;
  role: PartRole;
}

/** Groups -> parts of the preview: by name hint first, then the remaining groups in ascending group id fill the remaining roles in order. */
export function partsOf(type: number, groups: CanvasGroup[]): Part[] {
  const kind = kindOf(type);
  const sorted = [...groups].sort((a, b) => a.type - b.type);
  const free = new Set<PartRole>(ORDER[kind]);
  const roleOfGroup = new Map<number, PartRole>();
  for (const g of sorted) {
    const hit = NAME_HINTS[kind].find(([re, role]) => re.test(g.name) && free.has(role));
    if (hit) {
      roleOfGroup.set(g.type, hit[1]);
      free.delete(hit[1]);
    }
  }
  const left = ORDER[kind].filter((r) => free.has(r));
  for (const g of sorted) {
    if (roleOfGroup.has(g.type)) continue;
    roleOfGroup.set(g.type, left.shift() ?? 'extra');
  }
  return sorted.map((g) => ({ group: g, role: roleOfGroup.get(g.type) as PartRole }));
}

/** Tolerant parser of GET /api/canvas/options; null when there are no groups. */
export function parseCanvas(raw: unknown): CanvasOptions | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as { type?: unknown; items?: unknown; groups?: unknown; colors?: unknown };
  if (!Array.isArray(o.groups) || o.groups.length === 0) return null;
  const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const groups: CanvasGroup[] = [];
  for (const g of o.groups as unknown[]) {
    const r = g as { type?: unknown; name?: unknown; colorIds?: unknown; items?: unknown } | null;
    const type = n(r?.type);
    if (type === null || !Array.isArray(r?.items)) continue;
    const items = (r?.items as unknown[])
      .map((i) => i as { id?: unknown; cost?: unknown; unlocked?: unknown } | null)
      .filter((i) => n(i?.id) !== null)
      .map((i) => ({ id: n(i?.id) as number, cost: n(i?.cost) ?? 0, unlocked: i?.unlocked !== false }));
    groups.push({ type, name: typeof r?.name === 'string' ? r.name : '', colorIds: Array.isArray(r?.colorIds) ? (r?.colorIds as unknown[]).filter((x): x is number => typeof x === 'number') : [], items });
  }
  if (groups.length === 0) return null;
  const items = (Array.isArray(o.items) ? (o.items as unknown[]) : [])
    .map((i) => i as { type?: unknown; id?: unknown; colorId?: unknown; rgb?: unknown } | null)
    .filter((i) => n(i?.type) !== null && n(i?.id) !== null)
    .map((i) => ({ type: n(i?.type) as number, id: n(i?.id) as number, colorId: n(i?.colorId), rgb: Array.isArray(i?.rgb) ? (i?.rgb as number[]) : null }));
  const colors = (Array.isArray(o.colors) ? (o.colors as unknown[]) : [])
    .map((c) => c as { id?: unknown; r?: unknown; g?: unknown; b?: unknown } | null)
    .filter((c) => n(c?.id) !== null && n(c?.r) !== null && n(c?.g) !== null && n(c?.b) !== null)
    .map((c) => ({ id: n(c?.id) as number, r: n(c?.r) as number, g: n(c?.g) as number, b: n(c?.b) as number }));
  return { type: n(o.type) ?? 0, items, groups, colors };
}

/* ------------------------------ selection ------------------------------ */

export interface Selection {
  id: number;
  colorId: number | null;
}
/** Chosen option and colour per group type. */
export type Sel = Record<number, Selection>;

export function initialSel(opts: CanvasOptions): Sel {
  const out: Sel = {};
  for (const g of opts.groups) {
    const cur = opts.items.find((i) => i.type === g.type);
    const id = cur && g.items.some((i) => i.id === cur.id) ? cur.id : (g.items[0]?.id ?? 0);
    const colorId = cur && cur.colorId !== null && g.colorIds.includes(cur.colorId) ? cur.colorId : (cur?.colorId ?? null);
    out[g.type] = { id, colorId };
  }
  return out;
}

export type OptionKind = 'free' | 'paid' | 'owned';
/** free = cost 0 or already unlocked; paid = cost > 0 and still locked (selecting it adds to the total). */
export function optionKind(group: CanvasGroup, id: number): OptionKind {
  const it = group.items.find((i) => i.id === id);
  if (!it) return 'paid';
  if (it.cost <= 0) return 'free';
  return it.unlocked ? 'owned' : 'paid';
}

/** Index of an option inside its group: the preview draws our own art for the n-th option of the group (never the game's). */
export const optionIndex = (group: CanvasGroup, id: number): number => Math.max(0, group.items.findIndex((i) => i.id === id));

export interface Change {
  type: number;
  id: number;
  colorId: number | null;
}

/** Parts whose option or colour differs from what the team has now. */
export function changesOf(opts: CanvasOptions, sel: Sel): Change[] {
  const base = initialSel(opts);
  const out: Change[] = [];
  for (const g of opts.groups) {
    const a = base[g.type];
    const b = sel[g.type];
    if (!b) continue;
    if (a.id !== b.id || a.colorId !== b.colorId) out.push({ type: g.type, id: b.id, colorId: b.colorId });
  }
  return out;
}

/**
 * X-Coins to spend: the sum of `cost` of the options that are NEWLY unlocked by this save (cost > 0, unlocked:false, and not the
 * option the team already wears). The server computes the same number and answers 428 when the header differs.
 */
export function priceOf(opts: CanvasOptions, sel: Sel): number {
  const base = initialSel(opts);
  let total = 0;
  for (const g of opts.groups) {
    const b = sel[g.type];
    if (!b || b.id === base[g.type].id) continue;
    const it = g.items.find((i) => i.id === b.id);
    if (it && it.cost > 0 && !it.unlocked) total += it.cost;
  }
  return total;
}

/** Number of paid options in the current selection (for the text "2 peças pagas"). */
export function paidCount(opts: CanvasOptions, sel: Sel): number {
  const base = initialSel(opts);
  let n = 0;
  for (const g of opts.groups) {
    const b = sel[g.type];
    if (!b || b.id === base[g.type].id) continue;
    const it = g.items.find((i) => i.id === b.id);
    if (it && it.cost > 0 && !it.unlocked) n++;
  }
  return n;
}

export type SaveBlock = 'nothing' | 'colour' | 'option' | 'paidOff' | null;
/**
 * Can this selection be saved? 'paidOff': it would unlock paid options while paid actions are off (also refused by the BFF with 403).
 * 'colour' / 'option': a choice the game would refuse (a colour outside group.colorIds, an option the group does not list).
 */
export function saveBlock(opts: CanvasOptions, sel: Sel, paidActions: boolean): SaveBlock {
  const ch = changesOf(opts, sel);
  if (ch.length === 0) return 'nothing';
  for (const c of ch) {
    const g = opts.groups.find((x) => x.type === c.type);
    if (!g || !g.items.some((i) => i.id === c.id)) return 'option';
    if (c.colorId !== null && !g.colorIds.includes(c.colorId)) return 'colour';
  }
  if (priceOf(opts, sel) > 0 && !paidActions) return 'paidOff';
  return null;
}

/** Body of POST /api/canvas/save: only the changed parts; the colour is always sent with a changed option (like the face editor). Throws on anything refusable. */
export function buildSaveBody(type: number, opts: CanvasOptions, sel: Sel): CanvasSaveBody {
  const ch = changesOf(opts, sel);
  if (ch.length === 0) throw new Error('nothing to save');
  const items = ch.map((c) => {
    const g = opts.groups.find((x) => x.type === c.type);
    if (!g || !g.items.some((i) => i.id === c.id)) throw new Error(`unknown option ${c.type}/${c.id}`);
    if (c.colorId !== null && !g.colorIds.includes(c.colorId)) throw new Error(`colour ${c.colorId} is not allowed for this part`);
    return c.colorId === null ? { type: c.type, id: c.id } : { type: c.type, id: c.id, colorId: c.colorId };
  });
  return { type, items };
}

/** The colours of a part: group.colorIds ONLY, in the order the game lists them. */
export function partColors(opts: CanvasOptions, group: CanvasGroup): { id: number; r: number; g: number; b: number }[] {
  const byId = new Map(opts.colors.map((c) => [c.id, c]));
  return group.colorIds.map((id) => byId.get(id)).filter((c): c is { id: number; r: number; g: number; b: number } => !!c);
}

/** Colour of a selection for drawing; a neutral grey when the game gave no colour. */
export function colorOf(opts: CanvasOptions, colorId: number | null): { r: number; g: number; b: number } {
  const c = colorId === null ? undefined : opts.colors.find((x) => x.id === colorId);
  return c ? { r: c.r, g: c.g, b: c.b } : { r: 150, g: 160, b: 170 };
}
