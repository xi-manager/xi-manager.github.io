// Market watchlist (round 7). Items are small and stored through GET/PUT /api/watchlist (max 200 items, 40 KB);
// when that call fails the list lives in localStorage only. The local copy is ALWAYS kept as a mirror, so Home and the
// bell can show reminders without an API call.
export interface WatchItem {
  transferId: number;
  /** 0 on the market (the game hides it) */
  playerId: number;
  name: string;
  /** ISO end of the auction */
  deadline: string;
  /** last asking price we saw */
  price?: number;
  skill?: number;
  age?: number;
  /** preferred position id 1..4 */
  pos?: number;
  /** owner's ceiling for a bid (game money) */
  maxBid?: number;
  note?: string;
}

export const MAX_WATCH_ITEMS = 200;
export const MAX_WATCH_BYTES = 40 * 1024;
export const NOTE_MAX = 80;
/** a watched auction that ends in less than this triggers the in-app reminder */
export const REMIND_WINDOW_MS = 60 * 60 * 1000;
/** ended auctions stay in the list this long (so the owner sees how it ended), then they are dropped */
export const KEEP_ENDED_MS = 24 * 60 * 60 * 1000;
export const WATCH_STORE = 'xi-manager.watchlist';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** Tolerant parse of whatever the server (or localStorage) holds: bad entries are dropped, duplicates (same transferId) merged, max 200. */
export function normaliseWatchlist(raw: unknown): WatchItem[] {
  const list = Array.isArray(raw) ? raw : isObj(raw) && Array.isArray(raw.items) ? raw.items : [];
  const seen = new Set<number>();
  const out: WatchItem[] = [];
  for (const v of list) {
    if (!isObj(v)) continue;
    const transferId = num(v.transferId);
    if (transferId === undefined || transferId <= 0 || seen.has(transferId)) continue;
    const name = typeof v.name === 'string' ? v.name.slice(0, 60) : '';
    if (!name) continue;
    seen.add(transferId);
    const maxBid = num(v.maxBid);
    const note = typeof v.note === 'string' && v.note.trim() ? v.note.trim().slice(0, NOTE_MAX) : undefined;
    out.push({
      transferId,
      playerId: num(v.playerId) ?? 0,
      name,
      deadline: typeof v.deadline === 'string' ? v.deadline : '',
      price: num(v.price),
      skill: num(v.skill),
      age: num(v.age),
      pos: num(v.pos),
      maxBid: maxBid !== undefined && maxBid > 0 ? Math.round(maxBid) : undefined,
      note,
    });
    if (out.length >= MAX_WATCH_ITEMS) break;
  }
  return out;
}

/** The small record kept for a market listing (name is cut to 60 characters). */
export function itemFromMarket(p: { transferId: number; playerId?: number; name: { fullName: string }; deadline: string; price: number; skill?: number; age?: number; prefPlayPosition?: { id: number } }): WatchItem {
  return { transferId: p.transferId, playerId: p.playerId ?? 0, name: p.name.fullName.slice(0, 60), deadline: p.deadline, price: p.price, skill: p.skill, age: p.age, pos: p.prefPlayPosition?.id };
}

export const isWatched = (items: WatchItem[], transferId: number): boolean => items.some((i) => i.transferId === transferId);

/** Adds the item (newest first) or removes it when already there. A full list refuses to grow: `full` is true then. */
export function toggleWatch(items: WatchItem[], item: WatchItem): { items: WatchItem[]; watched: boolean; full: boolean } {
  if (isWatched(items, item.transferId)) return { items: items.filter((i) => i.transferId !== item.transferId), watched: false, full: false };
  if (items.length >= MAX_WATCH_ITEMS) return { items, watched: false, full: true };
  return { items: [item, ...items], watched: true, full: false };
}

export const removeWatch = (items: WatchItem[], transferId: number): WatchItem[] => items.filter((i) => i.transferId !== transferId);

/** Sets (or clears, with null / 0 / NaN) the owner's ceiling and the note of one item. */
export function updateWatch(items: WatchItem[], transferId: number, patch: { maxBid?: number | null; note?: string | null }): WatchItem[] {
  return items.map((i) => {
    if (i.transferId !== transferId) return i;
    const next = { ...i };
    if (patch.maxBid !== undefined) {
      if (patch.maxBid === null || !Number.isFinite(patch.maxBid) || patch.maxBid <= 0) delete next.maxBid;
      else next.maxBid = Math.round(patch.maxBid);
    }
    if (patch.note !== undefined) {
      const n = (patch.note ?? '').trim().slice(0, NOTE_MAX);
      if (n) next.note = n;
      else delete next.note;
    }
    return next;
  });
}

/** Refreshes price / deadline of watched items from the live market list (same transferId); other fields stay. */
export function refreshFromMarket(items: WatchItem[], market: { transferId: number; price: number; deadline: string }[]): WatchItem[] {
  const m = new Map(market.map((x) => [x.transferId, x]));
  let changed = false;
  const next = items.map((i) => {
    const live = m.get(i.transferId);
    if (!live || (live.price === i.price && live.deadline === i.deadline)) return i;
    changed = true;
    return { ...i, price: live.price, deadline: live.deadline };
  });
  return changed ? next : items;
}

const endMs = (i: WatchItem): number => {
  const t = new Date(i.deadline).getTime();
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
};

/** Milliseconds until the auction ends (negative = ended, Infinity = unknown date). */
export const msLeft = (i: WatchItem, now: number): number => endMs(i) - now;

/** Auctions that end in less than `windowMs` (default 1 h) and have not ended yet, soonest first. This is the reminder rule. */
export function dueSoon(items: WatchItem[], now: number, windowMs: number = REMIND_WINDOW_MS): WatchItem[] {
  return items.filter((i) => {
    const left = msLeft(i, now);
    return left > 0 && left < windowMs;
  }).sort((a, b) => endMs(a) - endMs(b));
}

/** Watched auctions that already ended. */
export const ended = (items: WatchItem[], now: number): WatchItem[] => items.filter((i) => msLeft(i, now) <= 0);

/** Drops auctions that ended more than `keepMs` ago. */
export const pruneEnded = (items: WatchItem[], now: number, keepMs: number = KEEP_ENDED_MS): WatchItem[] => items.filter((i) => msLeft(i, now) > -keepMs);

/** Active first (soonest end first), then ended ones (latest end first). */
export function sortWatch(items: WatchItem[], now: number): WatchItem[] {
  const active = items.filter((i) => msLeft(i, now) > 0).sort((a, b) => endMs(a) - endMs(b));
  const done = items.filter((i) => msLeft(i, now) <= 0).sort((a, b) => endMs(b) - endMs(a));
  return [...active, ...done];
}

export type PriceStatus = 'noMax' | 'below' | 'atMax' | 'over';
/** Price now against the owner's ceiling. `over` means "do not bid more than you decided". */
export function priceStatus(i: WatchItem): PriceStatus {
  if (i.maxBid === undefined || i.price === undefined) return 'noMax';
  if (i.price > i.maxBid) return 'over';
  if (i.price === i.maxBid) return 'atMax';
  return 'below';
}

/** Compact countdown parts for display ("2 h 05 min"); `done` when the auction ended. */
export function leftParts(i: WatchItem, now: number): { done: boolean; unknown: boolean; days: number; hours: number; minutes: number } {
  const left = msLeft(i, now);
  if (left === Number.POSITIVE_INFINITY) return { done: false, unknown: true, days: 0, hours: 0, minutes: 0 };
  if (left <= 0) return { done: true, unknown: false, days: 0, hours: 0, minutes: 0 };
  const m = Math.floor(left / 60000);
  return { done: false, unknown: false, days: Math.floor(m / 1440), hours: Math.floor((m % 1440) / 60), minutes: m % 60 };
}

/** Keeps the list inside the server's limits (200 items, 40 KB of JSON): drops the oldest-ending items first. */
export function fitLimits(items: WatchItem[]): WatchItem[] {
  let out = items.slice(0, MAX_WATCH_ITEMS);
  while (out.length > 0 && JSON.stringify({ items: out }).length > MAX_WATCH_BYTES) out = out.slice(0, -1);
  return out;
}

/** The bid sheet starts at this amount: the asking price, but never above the owner's ceiling (the ceiling wins). */
export function suggestedBid(i: WatchItem): number | null {
  if (i.price === undefined) return null;
  return i.maxBid !== undefined && i.price > i.maxBid ? null : i.price;
}

/* ------------------------------ local mirror ------------------------------ */

export function loadLocalWatchlist(): WatchItem[] {
  try {
    const raw = localStorage.getItem(WATCH_STORE);
    return raw ? normaliseWatchlist(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveLocalWatchlist(items: WatchItem[]): void {
  try {
    localStorage.setItem(WATCH_STORE, JSON.stringify(items));
  } catch {
    /* storage unavailable or full: the server copy still exists */
  }
}

/** Union of two lists by transferId (`primary` wins), capped at 200. Used when the server list and the local mirror differ. */
export function mergeWatchlists(primary: WatchItem[], secondary: WatchItem[]): WatchItem[] {
  const seen = new Set(primary.map((i) => i.transferId));
  return normaliseWatchlist([...primary, ...secondary.filter((i) => !seen.has(i.transferId))]);
}
