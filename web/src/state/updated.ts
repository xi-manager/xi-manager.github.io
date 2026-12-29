// "Atualizado às HH:MM": the moment the most recent data call of the app succeeded (any useAsync). Shown in the page bar.
import { useSyncExternalStore } from 'react';

let last: number | null = null;
const listeners = new Set<() => void>();

export function markUpdated(at: number = Date.now()): void {
  last = at;
  listeners.forEach((l) => l());
}

export const lastUpdated = (): number | null => last;

const subscribe = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Re-renders when a data call succeeds. */
export const useLastUpdated = (): number | null => useSyncExternalStore(subscribe, lastUpdated, lastUpdated);

/** Tests. */
export function resetUpdated(): void {
  last = null;
}
