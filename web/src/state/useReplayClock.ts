import { useCallback, useEffect, useRef } from 'react';
import { REST } from '../domain/pitchMotion';
import { ReplayClock, cancelFrame, requestFrame } from '../domain/replayClock';

export interface ReplayClockOptions {
  /** The owner pressed play. */
  playing: boolean;
  /** False while nothing should move (Result view, the panels, the 2D motion still being prepared). */
  enabled: boolean;
  /** Wall milliseconds per match minute; 0 = instant (the clock does not advance by itself). */
  tickMs: number;
  /** Last minute of the report. */
  last: number;
  /** Called with the integer minute when it changes (a few times per second at most, outside the draw work). */
  onMinute: (minute: number) => void;
  /** Called once when the playhead reaches the end of the last minute. */
  onEnd: () => void;
}

/**
 * Owns the ONE ReplayClock of a report. The requestAnimationFrame loop below accumulates game time (each frame
 * clamped to MAX_DT_MS); React is told the integer minute only when it changes, so there is no per-frame (and no
 * per-timer-tick) re-render. The 2D view reads the float playhead from the clock itself.
 * While the tab is hidden the browser stops animation frames and the clock is also told to forget the gap, so the
 * match does not jump when you come back.
 */
export function useReplayClock(initialHead: number, o: ReplayClockOptions): { clock: ReplayClock; seek: (minute: number, at?: 'end' | 'start') => void } {
  const ref = useRef<ReplayClock | null>(null);
  if (!ref.current) ref.current = new ReplayClock(initialHead);
  const clock = ref.current;
  const published = useRef(Math.min(o.last, Math.floor(initialHead)));
  const cb = useRef(o);
  cb.current = o;
  const run = o.playing && o.enabled && o.tickMs > 0 && o.last > 0;

  useEffect(() => {
    clock.configure(run, o.tickMs, o.last + REST);
    if (!run) return;
    let id = 0;
    const loop = (now: number) => {
      id = 0;
      const head = clock.tick(now);
      const end = cb.current.last;
      const minute = Math.min(end, Math.floor(head));
      if (minute !== published.current) {
        published.current = minute;
        cb.current.onMinute(minute);
      }
      if (head >= end + REST) {
        cb.current.onEnd();
        return;
      }
      id = requestFrame(loop);
    };
    id = requestFrame(loop);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') clock.pause();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (id) cancelFrame(id);
      document.removeEventListener('visibilitychange', onVisibility);
      clock.configure(false, o.tickMs, o.last + REST);
    };
  }, [clock, run, o.tickMs, o.last]);

  /** Moves the playhead: scrub / skip show the END of the minute, a restart starts at its beginning. Set the React minute yourself. */
  const seek = useCallback(
    (minute: number, at: 'end' | 'start' = 'end') => {
      published.current = minute;
      clock.seek(at === 'end' ? minute + REST : minute);
    },
    [clock],
  );

  return { clock, seek };
}
