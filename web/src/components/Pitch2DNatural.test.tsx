import { Profiler } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import reportFx from '../../fixtures/gameFull.json';
import lineupsFx from '../../fixtures/gameLineups.json';
import type { GameFull, GameLineups } from '../api/types';
import { REST, buildMotion, motionStats, type PassMode } from '../domain/pitchMotion';
import { ReplayClock } from '../domain/replayClock';
import { Pitch2DNatural } from './Pitch2DNatural';

const report = reportFx as unknown as GameFull;
const lineups = lineupsFx as unknown as GameLineups;
const motion = buildMotion(report, lineups);

/** A clock parked at the end of `cursor` (paused / scrubbed) or running from `head`. */
const mkClock = (head: number, running = false, tickMs = 250) => {
  const c = new ReplayClock(head);
  c.configure(running, tickMs, 1e9);
  return c;
};
const at = (cursor: number) => mkClock(cursor + REST);

const base = {
  motion,
  cursor: 10,
  still: false,
  trail: false,
  passes: 'key' as PassMode,
  perf: false,
  homeCss: '#f4ba00',
  awayCss: '#063e91',
  label: 'Visualização esquemática a partir dos eventos do jogo',
};
const shown = (c: HTMLElement) => [...c.querySelectorAll<SVGGElement>('g.dot.nat')].filter((g) => g.style.display !== 'none');

/** A manual requestAnimationFrame: nothing runs until flush() is called with a frame time. */
function fakeRaf() {
  let queue: ((t: number) => void)[] = [];
  const raf = vi.fn((cb: (t: number) => void) => {
    queue.push(cb);
    return queue.length;
  });
  vi.stubGlobal('requestAnimationFrame', raf);
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  return {
    raf,
    flush(t: number) {
      const q = queue;
      queue = [];
      for (const cb of q) cb(t);
    },
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Pitch2DNatural', () => {
  it('draws both XIs with the shirt numbers, the ball and the referee, and keeps the honesty label', () => {
    const { container } = render(<Pitch2DNatural {...base} clock={at(10)} />);
    const svg = container.querySelector('svg.pitch2d.natural');
    expect(svg?.getAttribute('aria-label')).toContain('Visualização esquemática a partir dos eventos do jogo');
    expect(shown(container)).toHaveLength(22);
    for (const g of shown(container)) expect(g.style.transform).toMatch(/^translate\(/);
    const numbers = shown(container).map((g) => g.querySelector('text')?.textContent ?? '');
    expect(numbers.every((n) => n.length > 0)).toBe(true);
    expect(container.querySelector('.ball')).not.toBeNull();
    expect(container.querySelector('.ref')).not.toBeNull();
  });

  it('shows the real scorer in the goal flash at the end of the goal minute and nothing a minute later', () => {
    const goal = render(<Pitch2DNatural {...base} cursor={26} clock={at(26)} />);
    expect(goal.container.querySelector('.goalflash')?.textContent).toContain('Gunther Öttinger');
    goal.unmount();
    const after = render(<Pitch2DNatural {...base} cursor={28} clock={at(28)} />);
    expect(after.container.querySelector('.goalflash')?.textContent).toBe('');
  });

  it('marks the dots involved in the chance with their names', () => {
    const { container } = render(<Pitch2DNatural {...base} cursor={26} clock={at(26)} />);
    const labelled = [...container.querySelectorAll<SVGTextElement>('text.nlabel')].filter((el) => el.style.display !== 'none').map((el) => el.textContent);
    expect(labelled.sort()).toEqual(['Macintosh', 'Öttinger']);
  });

  it('reduced motion: a static picture, no animation frame is ever requested, one repaint per minute', () => {
    const { raf } = fakeRaf();
    const clock = mkClock(10.5, true);
    const { container, rerender } = render(<Pitch2DNatural {...base} still clock={clock} />);
    expect(shown(container)).toHaveLength(22);
    rerender(<Pitch2DNatural {...base} still cursor={11} clock={clock} />);
    expect(raf).not.toHaveBeenCalled();
  });

  it('while the clock runs: one animation loop, cancelled on unmount; the ball trail only when asked', () => {
    const raf = vi.fn(() => 7);
    const cancel = vi.fn();
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', cancel);
    const clock = mkClock(10, true);
    const { container, rerender, unmount } = render(<Pitch2DNatural {...base} clock={clock} />);
    expect(raf).toHaveBeenCalledTimes(1);
    expect((container.querySelector('.trail') as SVGElement).style.display).toBe('none');
    rerender(<Pitch2DNatural {...base} trail clock={clock} />);
    expect((container.querySelector('.trail') as SVGElement).style.display).toBe('');
    expect(container.querySelector('.trail')?.getAttribute('points')).toMatch(/\d,\d/);
    expect(raf).toHaveBeenCalledTimes(1); // the loop is already running, not restarted
    unmount();
    expect(cancel).toHaveBeenCalledWith(7);
  });

  it('second half: the picture is mirrored (the home team now attacks to the left)', () => {
    const first = render(<Pitch2DNatural {...base} cursor={44} clock={at(44)} />);
    const x1 = (g: SVGGElement) => Number(/translate\(([-\d.]+)px/.exec(g.style.transform)?.[1]);
    const homeFirst = shown(first.container).slice(0, 11).map(x1);
    first.unmount();
    const second = render(<Pitch2DNatural {...base} cursor={50} clock={at(50)} />);
    const homeSecond = shown(second.container).slice(0, 11).map(x1);
    const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
    expect(mean(homeFirst)).toBeLessThan(52.5);
    expect(mean(homeSecond)).toBeGreaterThan(52.5);
  });
});

describe('Pitch2DNatural: smoothness (round 6d)', () => {
  it('no React render per frame: 120 frames move everything and cause no extra render', () => {
    const { flush } = fakeRaf();
    const clock = mkClock(10, true, 250);
    let renders = 0;
    const { container } = render(
      <Profiler id="pitch" onRender={() => renders++}>
        <Pitch2DNatural {...base} clock={clock} />
      </Profiler>,
    );
    const rendersAfterMount = renders;
    const before = shown(container).map((g) => g.style.transform);
    let t = 1000;
    for (let i = 0; i < 120; i++) {
      flush(t);
      t += 16.7;
    }
    expect(renders).toBe(rendersAfterMount); // the loop writes style.transform only
    expect(clock.head).toBeGreaterThan(17); // ~2 s at 4x = 8 match minutes
    expect(clock.head).toBeLessThan(19);
    expect(shown(container).map((g) => g.style.transform)).not.toEqual(before);
  });

  it('the heavy build never runs inside the frame loop', () => {
    const { flush } = fakeRaf();
    const clock = mkClock(0, true, 250);
    render(<Pitch2DNatural {...base} cursor={0} clock={clock} />);
    const builds = motionStats.builds;
    let t = 1000;
    for (let i = 0; i < 300; i++) {
      flush(t);
      t += 16.7;
    }
    expect(motionStats.builds).toBe(builds);
  });

  it('a long frame never makes the match jump: the playhead moves by at most 50 ms of game time per frame', () => {
    const { flush } = fakeRaf();
    const clock = mkClock(10, true, 250);
    render(<Pitch2DNatural {...base} clock={clock} />);
    flush(1000); // first frame: the clock only takes its time stamp
    const h0 = clock.head;
    flush(6000); // a 5 s hiccup (tab hidden, GC, device sleep)
    expect(clock.head - h0).toBeCloseTo(50 / 250, 5);
  });

  it('only transform and opacity are written to the moving dots (no transition left, no per-frame attribute churn)', () => {
    const { flush } = fakeRaf();
    const clock = mkClock(10, true, 250);
    const { container } = render(<Pitch2DNatural {...base} clock={clock} />);
    flush(1000);
    flush(1016.7);
    for (const g of shown(container)) {
      expect(g.getAttribute('transform')).toBeNull();
      expect(g.style.transition).toBe('');
    }
  });

  it('the performance overlay is off by default and, when asked, shows FPS, worst frame and slow frames', () => {
    const { flush } = fakeRaf();
    const off = render(<Pitch2DNatural {...base} clock={mkClock(10, true)} />);
    expect(off.container.querySelector('[data-testid="perf-overlay"]')).toBeNull();
    off.unmount();
    const clock = mkClock(10, true);
    const { container } = render(<Pitch2DNatural {...base} perf clock={clock} />);
    let t = 1000;
    for (let i = 0; i < 40; i++) {
      flush(t);
      t += i === 20 ? 80 : 16.7; // one slow frame
    }
    const text = container.querySelector('[data-testid="perf-overlay"]')?.textContent ?? '';
    expect(text).toMatch(/FPS \d+/);
    expect(text).toMatch(/pior frame \d+ ms/);
    expect(text).toMatch(/lentos \(>34 ms\): 1 de \d+/);
  });
});
