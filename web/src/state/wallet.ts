// One shared wallet (X-Coins, game money, paid-actions switch). Read-only on the client: the numbers come from GET /api/wallet.
// Every screen that shows or changes it uses this store, so "refresh after every paid action" is a single call.
import { useEffect, useSyncExternalStore } from 'react';
import { api, type WalletInfo } from '../api';

interface Snapshot {
  wallet: WalletInfo | null;
  loading: boolean;
  /** the last load failed (the wallet may be stale or missing) */
  failed: boolean;
}

let snap: Snapshot = { wallet: null, loading: false, failed: false };
const subs = new Set<() => void>();
let inflight: Promise<WalletInfo | null> | null = null;

function set(next: Snapshot): void {
  snap = next;
  subs.forEach((f) => f());
}

/** Loads the wallet again (call it after every paid action). Concurrent calls share one request. */
export function refreshWallet(): Promise<WalletInfo | null> {
  if (inflight) return inflight;
  set({ ...snap, loading: true });
  inflight = Promise.resolve()
    .then(() => api.wallet())
    .then((w) => {
      set({ wallet: w, loading: false, failed: false });
      return w;
    })
    .catch(() => {
      set({ ...snap, loading: false, failed: true });
      return null;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Replaces the cached wallet (e.g. after POST /api/paid/settings answered with the new switch state). */
export function patchWallet(patch: Partial<WalletInfo>): void {
  if (snap.wallet) set({ ...snap, wallet: { ...snap.wallet, ...patch } });
}

/** Tests only: forget everything. */
export function resetWallet(): void {
  inflight = null;
  set({ wallet: null, loading: false, failed: false });
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};
const get = () => snap;

/** The shared wallet; the first user triggers the load. */
export function useWallet(): Snapshot & { refresh: () => Promise<WalletInfo | null> } {
  const s = useSyncExternalStore(subscribe, get, get);
  useEffect(() => {
    if (!snap.wallet && !snap.loading && !snap.failed) void refreshWallet();
  }, []);
  return { ...s, refresh: refreshWallet };
}
