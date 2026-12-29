import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dismissHowTo, isHowToDismissed, isLowEnd, resolveMatchView, saveMatchView, storedMatchView } from './prefs';

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('match view preference', () => {
  it('has no stored view on a fresh device', () => {
    expect(storedMatchView()).toBeNull();
  });

  it('round-trips each valid view', () => {
    for (const v of ['commentary', 'pitch', 'result'] as const) {
      saveMatchView(v);
      expect(storedMatchView()).toBe(v);
    }
  });

  it('ignores garbage in storage', () => {
    localStorage.setItem('xi-manager.matchView', 'hologram');
    expect(storedMatchView()).toBeNull();
  });

  it('survives unavailable storage (private mode / quota) without throwing', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    expect(storedMatchView()).toBeNull();
    expect(() => saveMatchView('pitch')).not.toThrow();
    expect(isHowToDismissed()).toBe(false);
    expect(() => dismissHowTo()).not.toThrow();
  });
});

describe('resolveMatchView', () => {
  it('a saved choice always wins', () => {
    expect(resolveMatchView(true, 'pitch', true)).toBe('pitch');
    expect(resolveMatchView(false, 'result', false)).toBe('result');
    expect(resolveMatchView(false, 'commentary', false)).toBe('commentary');
  });

  it('without a choice, reduced motion or a low-end device start in the text commentary', () => {
    expect(resolveMatchView(true, null, false)).toBe('commentary');
    expect(resolveMatchView(false, null, true)).toBe('commentary');
    expect(resolveMatchView(true, null, true)).toBe('commentary');
  });

  it('without a choice, a normal device starts in 2D', () => {
    expect(resolveMatchView(false, null, false)).toBe('pitch');
  });

  it('reads the stored value by default', () => {
    saveMatchView('result');
    expect(resolveMatchView(false)).toBe('result');
  });
});

describe('isLowEnd', () => {
  it('flags <= 2 GB of memory or <= 2 cores', () => {
    vi.stubGlobal('navigator', { deviceMemory: 2, hardwareConcurrency: 8 });
    expect(isLowEnd()).toBe(true);
    vi.stubGlobal('navigator', { deviceMemory: 8, hardwareConcurrency: 2 });
    expect(isLowEnd()).toBe(true);
  });

  it('does not flag a Pixel-class phone, nor a browser that reports nothing', () => {
    vi.stubGlobal('navigator', { deviceMemory: 8, hardwareConcurrency: 8 });
    expect(isLowEnd()).toBe(false);
    vi.stubGlobal('navigator', {});
    expect(isLowEnd()).toBe(false);
  });
});

describe('first-run helper card', () => {
  it('is shown until dismissed, and stays dismissed', () => {
    expect(isHowToDismissed()).toBe(false);
    dismissHowTo();
    expect(isHowToDismissed()).toBe(true);
    expect(localStorage.getItem('xi-manager.howto')).toBe('1');
  });
});
