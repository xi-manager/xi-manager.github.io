// Watchlist store (module level, shared by Market, the watchlist screen, Home and the bell).
// - The local mirror (localStorage) is read at start: Home and the bell need NO api call.
// - `syncWatchlist()` (called by the market screens only) reads /api/watchlist once, merges it with the mirror and writes back when they differ.
// - Every change is saved to the mirror at once and to /api/watchlist; a failing call only sets `offline` (the list keeps working locally).
import { useSyncExternalStore } from 'react';
import { api } from '../api';
import {
  dueSoon,
  fitLimits,
  loadLocalWatchlist,
  mergeWatchlists,
  normaliseWatchlist,
  pruneEnded,
  removeWatch,
  saveLocalWatchlist,
  toggleWatch,
  updateWatch,
  type WatchItem,
} from '../domain/watchlist';
import { useNow } from './hooks';

export interface WatchState {
  items: WatchItem[];
  /** the server list was read (or failed): the screen can stop showing "loading" */
  synced: boolean;
  /** the last save / read to the server failed: the list lives on this device only */
  offline: boolean;
}

let state: WatchState = { items: loadLocalWatchlist(), synced: false, offline: false };
const listeners = new Set<() => void>();
let inflight: Promise<void> | null = null;

function set(next: Partial<WatchState>): void {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

async function push(items: WatchItem[]): Promise<void> {
  try {
    await api.saveWatchlist(items);
    if (state.offline) set({ offline: false });
  } catch {
    if (!state.offline) set({ offline: true });
  }
}

function commit(items: WatchItem[]): void {
  const fitted = fitLimits(items);
  saveLocalWatchlist(fitted);
  set({ items: fitted });
  void push(fitted);
}

/** Reads the server copy once (concurrent calls share the request), merges it with the local mirror and saves the union when it differs. */
export function syncWatchlist(force = false): Promise<void> {
  if (state.synced && !force) return Promise.resolve();
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const res = await api.watchlist();
      const server = normaliseWatchlist(res);
      const merged = pruneEnded(mergeWatchlists(server, state.items), Date.now());
      saveLocalWatchlist(merged);
      set({ items: merged, synced: true, offline: false });
      if (JSON.stringify(merged) !== JSON.stringify(server)) await push(merged);
    } catch {
      set({ synced: true, offline: true }); // keep the local mirror
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** The list as it is right now (for async code that must not use a stale render). */
export const getWatchItems = (): WatchItem[] => state.items;

export function toggleWatched(item: WatchItem): { watched: boolean; full: boolean } {
  const r = toggleWatch(state.items, item);
  if (r.items !== state.items) commit(r.items);
  return { watched: r.watched, full: r.full };
}
export const unwatch = (transferId: number): void => commit(removeWatch(state.items, transferId));
export const patchWatch = (transferId: number, patch: { maxBid?: number | null; note?: string | null }): void => commit(updateWatch(state.items, transferId, patch));
/** Replaces the whole list (used when live market data refreshed price / deadline). */
export function replaceWatchlist(items: WatchItem[]): void {
  if (JSON.stringify(items) !== JSON.stringify(state.items)) commit(items);
}

/** Test helper: forget everything (module state, mirror stays untouched unless `clearMirror`). */
export function resetWatchlist(opts: { clearMirror?: boolean } = {}): void {
  if (opts.clearMirror) {
    try {
      localStorage.removeItem('xi-manager.watchlist');
    } catch {
      /* ignore */
    }
  }
  inflight = null;
  state = { items: opts.clearMirror ? [] : loadLocalWatchlist(), synced: false, offline: false };
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = (): WatchState => state;

export function useWatchlist(): WatchState {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Watched auctions that end in less than an hour (re-evaluated every minute). Reads the local mirror only: zero api calls. */
export function useWatchDue(): WatchItem[] {
  const { items } = useWatchlist();
  const now = useNow(items.length > 0 ? 60_000 : 3_600_000);
  return dueSoon(items, now);
}
