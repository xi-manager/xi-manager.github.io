// Player presentation system: avatar (determinism, fallback, lazy loading) and PlayerCard variants.
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import squadFx from '../../fixtures/squad.json';
import { I18nProvider } from '../i18n';
import { resetFaceCache, setFaceFetcher } from '../domain/faceCache';
import { meterPercent, PlayerCard, PosChip, type CardPlayer } from './PlayerCard';
import { PlayerAvatar } from './PlayerAvatar';

const REAL = {
  items: [
    { type: 11, id: 49, rgb: { r: 179, g: 139, b: 112 } },
    { type: 12, id: 95, rgb: { r: 87, g: 68, b: 53 } },
    { type: 13, id: 52, rgb: { r: 166, g: 150, b: 140 } },
    { type: 14, id: 93, rgb: { r: 87, g: 68, b: 53 } },
    { type: 15, id: 56 },
  ],
};

const wrap = (ui: ReactElement) => render(<I18nProvider initial="en">{ui}</I18nProvider>);
const player = (squadFx.playerList as unknown as CardPlayer[]).find((p) => p.name.fullName === 'Batuhan Özer') as CardPlayer;

beforeEach(() => {
  resetFaceCache();
  setFaceFetcher(async () => REAL);
});
afterEach(() => {
  cleanup();
  setFaceFetcher(null);
});

describe('PlayerAvatar', () => {
  it('shows a shimmer first, then the real face drawn from the game colours and ids', async () => {
    const { container } = wrap(<PlayerAvatar playerId={16960749} name="Adil Meydan" size={40} />);
    await waitFor(() => expect(container.querySelector('.avatar')?.getAttribute('data-face')).toBe('real'));
    const svg = container.querySelector('svg.face-art') as SVGElement;
    // real style ids, not "id mod n": hair 95 = spiky, type 14 id 93 = EYEBROWS (not a beard), eyes 52, mouth 56, no facial hair
    expect(svg.getAttribute('data-hair')).toBe('95');
    expect(svg.getAttribute('data-brow')).toBe('93');
    expect(svg.getAttribute('data-eyes')).toBe('52');
    expect(svg.getAttribute('data-mouth')).toBe('56');
    expect(svg.getAttribute('data-facial')).toBe('0');
    expect(svg.getAttribute('data-acc')).toBe('0');
    expect(container.querySelector('.avatar')?.getAttribute('aria-hidden')).toBe('true'); // decorative: the name is written next to it
  });

  it('keeps its size while loading (no layout shift)', () => {
    setFaceFetcher(() => new Promise(() => undefined)); // never answers
    const { container } = wrap(<PlayerAvatar playerId={5} name="A B" size={44} />);
    const el = container.querySelector('.avatar') as HTMLElement;
    expect(el.getAttribute('data-face')).toBe('loading');
    expect(el.style.width).toBe('44px');
    expect(el.style.height).toBe('44px');
  });

  it('player id 0 (market) draws a generated face from the key, flagged as generated, without any request', () => {
    const fetcher = vi.fn(async () => REAL);
    setFaceFetcher(fetcher);
    const a = wrap(<PlayerAvatar playerId={0} name="Mario Apanta" fallbackKey={14274493} />);
    const first = a.container.innerHTML;
    expect(a.container.querySelector('.avatar')?.getAttribute('data-face')).toBe('generated');
    cleanup();
    const b = wrap(<PlayerAvatar playerId={0} name="Mario Apanta" fallbackKey={14274493} />);
    expect(b.container.innerHTML).toBe(first); // deterministic: same key, same face
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('a failed call falls back to a generated face', async () => {
    setFaceFetcher(async () => {
      throw new Error('down');
    });
    const { container } = wrap(<PlayerAvatar playerId={999} name="Someone" />);
    await waitFor(() => expect(container.querySelector('.avatar')?.getAttribute('data-face')).toBe('generated'));
  });

  it('loads lazily: with IntersectionObserver nothing is requested until the avatar is near the screen', async () => {
    const fetcher = vi.fn(async () => REAL);
    setFaceFetcher(fetcher);
    const holder: { fire: (() => void) | null } = { fire: null };
    class FakeIO {
      constructor(cb: (e: { isIntersecting: boolean }[]) => void) {
        holder.fire = () => cb([{ isIntersecting: true }]);
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('IntersectionObserver', FakeIO);
    try {
      const { container } = wrap(<PlayerAvatar playerId={321} name="Lazy" />);
      expect(fetcher).not.toHaveBeenCalled();
      expect(container.querySelector('.avatar')?.getAttribute('data-face')).toBe('loading');
      act(() => holder.fire?.());
      await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(container.querySelector('.avatar')?.getAttribute('data-face')).toBe('real'));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('PlayerCard variants draw the same data', () => {
  const variants = ['row', 'tile', 'token', 'compact'] as const;

  it.each(variants)('%s: name or short name, skill, a face, and special-skill icons', (variant) => {
    const { container } = wrap(<PlayerCard player={player} variant={variant} label="Batuhan Özer" onClick={() => undefined} />);
    expect(container.querySelector('.avatar')).not.toBeNull();
    expect(container.textContent).toContain(variant === 'token' || variant === 'compact' ? 'Özer' : 'Batuhan Özer');
    expect(container.textContent).toContain(String(player.skill));
    expect(container.querySelectorAll('svg.skillicon').length).toBeGreaterThan(0);
  });

  it('every variant is a button that calls onClick (and a plain block without it)', () => {
    for (const variant of variants) {
      const onClick = vi.fn();
      const { container, unmount } = wrap(<PlayerCard player={player} variant={variant} label="x" onClick={onClick} />);
      fireEvent.click(container.querySelector('button') as HTMLElement);
      expect(onClick).toHaveBeenCalledTimes(1);
      unmount();
    }
    const { container } = wrap(<PlayerCard player={player} variant="row" />);
    expect(container.querySelector('button')).toBeNull();
  });

  it('row: first <b> is the name, form arrow with a hidden word, role badges C/FK/PK/PM, skill meter', () => {
    const p: CardPlayer = { ...player, formTrend: 5, roles: { captain: true, freeKicker: true, penaltyTaker: false, playMaker: true } };
    const { container } = wrap(<PlayerCard player={p} variant="row" onClick={() => undefined} />);
    expect(container.querySelector('b')?.textContent).toBe('Batuhan Özer');
    expect([...container.querySelectorAll('.chip.role')].map((c) => c.textContent)).toEqual(['C', 'FK', 'PM']);
    expect(container.querySelector('.chip.role')?.getAttribute('aria-label')).toBe('Captain');
    expect(container.textContent).toContain('↑');
    expect(container.textContent).toContain('rising');
    expect((container.querySelector('.meter i') as HTMLElement).style.width).toBe(`${meterPercent(player.skill)}%`);
  });

  it('a hidden skill shows "?" and an empty meter', () => {
    const { container } = wrap(<PlayerCard player={{ ...player, skill: undefined }} variant="row" />);
    expect(container.querySelector('.pc-skill .num')?.textContent).toBe('?');
    expect((container.querySelector('.meter i') as HTMLElement).style.width).toBe('0%');
  });

  it('token keeps its accessible name from `label` and hides the visible duplicates', () => {
    const { container } = wrap(<PlayerCard player={player} variant="token" label="Batuhan Özer, Goalkeeper, Skill 4, No. -" onClick={() => undefined} />);
    expect(container.querySelector('button')?.getAttribute('aria-label')).toBe('Batuhan Özer, Goalkeeper, Skill 4, No. -');
    expect(container.querySelector('.tk-top')?.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('PosChip', () => {
  it('colour AND text: GK amber, D blue, MF green, F red', () => {
    for (const [id, cls, text] of [[1, 'pos-gk', 'GK'], [2, 'pos-d', 'D'], [3, 'pos-mf', 'MF'], [4, 'pos-f', 'F']] as const) {
      const { container, unmount } = wrap(<PosChip id={id} />);
      const chip = container.querySelector('.poschip') as HTMLElement;
      expect(chip.classList.contains(cls)).toBe(true);
      expect(chip.textContent).toBe(text);
      unmount();
    }
  });

  it('percent of the meter is clamped to 0..100', () => {
    expect(meterPercent(5)).toBe(50);
    expect(meterPercent(50)).toBe(100);
    expect(meterPercent(0)).toBe(0);
    expect(meterPercent(undefined)).toBe(0);
  });
});
