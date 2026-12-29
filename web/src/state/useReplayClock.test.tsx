// Round 6d: the replay clock hook publishes the integer minute only when it changes (never per frame).
import { useState } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { REST } from '../domain/pitchMotion';
import { useReplayClock } from './useReplayClock';

let queue: ((t: number) => void)[] = [];
function fakeRaf() {
  queue = [];
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => {
    queue.push(cb);
    return queue.length;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
}
function frame(t: number) {
  const q = queue;
  queue = [];
  act(() => {
    for (const cb of q) cb(t);
  });
}

let renders = 0;
let seekApi: ((m: number, at?: 'end' | 'start') => void) | null = null;
let clockApi: ReturnType<typeof useReplayClock>['clock'] | null = null;

function Harness({ last = 90, tickMs = 250, enabled = true, initialPlaying = true }: { last?: number; tickMs?: number; enabled?: boolean; initialPlaying?: boolean }) {
  renders++;
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(initialPlaying);
  const { clock, seek } = useReplayClock(0, { playing, enabled, tickMs, last, onMinute: setCursor, onEnd: () => setPlaying(false) });
  seekApi = seek;
  clockApi = clock;
  return (
    <div>
      <span data-testid="cursor">{cursor}</span>
      <span data-testid="playing">{String(playing)}</span>
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  renders = 0;
});

describe('useReplayClock', () => {
  it('120 frames (2 s at 4x) re-render the screen only when the minute changes: about 8 times, not 120', () => {
    fakeRaf();
    const { getByTestId } = render(<Harness />);
    const afterMount = renders;
    let t = 1000;
    for (let i = 0; i < 120; i++) {
      frame(t);
      t += 16.7;
    }
    const extra = renders - afterMount;
    expect(extra).toBeGreaterThanOrEqual(6);
    expect(extra).toBeLessThanOrEqual(10);
    expect(Number(getByTestId('cursor').textContent)).toBeGreaterThanOrEqual(7);
    expect(clockApi?.head).toBeGreaterThan(7.5);
  });

  it('1x: a re-render about once per second of play', () => {
    fakeRaf();
    render(<Harness tickMs={1000} />);
    const afterMount = renders;
    let t = 1000;
    for (let i = 0; i < 180; i++) {
      frame(t);
      t += 16.7; // 3 s
    }
    expect(renders - afterMount).toBeLessThanOrEqual(4);
  });

  it('paused, disabled or instant: no animation frame is requested at all', () => {
    const raf = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    render(<Harness initialPlaying={false} />);
    cleanup();
    render(<Harness enabled={false} />);
    cleanup();
    render(<Harness tickMs={0} />);
    expect(raf).not.toHaveBeenCalled();
  });

  it('runs to the end of the last minute, publishes the last minute and stops playing', () => {
    fakeRaf();
    const { getByTestId } = render(<Harness last={3} />);
    let t = 1000;
    for (let i = 0; i < 400 && getByTestId('playing').textContent === 'true'; i++) {
      frame(t);
      t += 16.7;
    }
    expect(getByTestId('playing').textContent).toBe('false');
    expect(getByTestId('cursor').textContent).toBe('3');
    expect(clockApi?.head).toBeCloseTo(3 + REST, 6);
  });

  it('seek moves the playhead (end of the minute by default, start for a restart) without waiting for a frame', () => {
    fakeRaf();
    render(<Harness initialPlaying={false} />);
    act(() => seekApi?.(30));
    expect(clockApi?.head).toBeCloseTo(30 + REST, 6);
    act(() => seekApi?.(0, 'start'));
    expect(clockApi?.head).toBe(0);
  });

  it('a hidden tab stops counting: no time passes while it is hidden', () => {
    fakeRaf();
    render(<Harness />);
    frame(1000);
    frame(1016);
    const h = clockApi?.head ?? 0;
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    frame(120_000); // the first frame after coming back
    expect(clockApi?.head).toBe(h);
    frame(120_016);
    expect(clockApi?.head).toBeGreaterThan(h);
  });
});
