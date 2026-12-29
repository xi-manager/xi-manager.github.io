// UI preferences kept in localStorage (no personal data).
export type MatchView = 'commentary' | 'pitch' | 'result';
const KEY = 'xi-manager.matchView';
const VIEWS: MatchView[] = ['commentary', 'pitch', 'result'];

export function storedMatchView(): MatchView | null {
  try {
    const v = localStorage.getItem(KEY);
    return VIEWS.includes(v as MatchView) ? (v as MatchView) : null;
  } catch {
    return null;
  }
}

export function saveMatchView(v: MatchView): void {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* ignore */
  }
}

const HOWTO_KEY = 'xi-manager.howto';

/** First-run helper card on Home: true once the user closed it on this device. */
export function isHowToDismissed(): boolean {
  try {
    return localStorage.getItem(HOWTO_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissHowTo(): void {
  try {
    localStorage.setItem(HOWTO_KEY, '1');
  } catch {
    /* ignore */
  }
}

/** Low-end hint: very little memory or very few cores (Pixel-class phones report 8 cores). */
export function isLowEnd(): boolean {
  const nav = (typeof navigator === 'undefined' ? {} : navigator) as { deviceMemory?: number; hardwareConcurrency?: number };
  return (nav.deviceMemory !== undefined && nav.deviceMemory <= 2) || (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency <= 2);
}

/** Saved choice wins; otherwise reduced motion / low-end devices start in the text commentary. */
export function resolveMatchView(reducedMotion: boolean, stored: MatchView | null = storedMatchView(), lowEnd: boolean = isLowEnd()): MatchView {
  if (stored) return stored;
  return reducedMotion || lowEnd ? 'commentary' : 'pitch';
}
