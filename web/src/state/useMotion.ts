import { useEffect, useState } from 'react';
import type { GameFull, GameLineups } from '../api';
import { peekMotion, prepareMotion, type Motion } from '../domain/pitchMotion';

/**
 * The natural-movement plan of a report, or null while it is being prepared. It is built in small idle slices
 * (prepareMotion) as soon as it is wanted, so the heavy work never runs inside a React render or an animation
 * frame. `wanted` = the owner uses the Natural movement: it is prepared even while the commentary is on screen.
 */
export function useMotion(report: GameFull, lineups: GameLineups | null, wanted: boolean): Motion | null {
  const [motion, setMotion] = useState<Motion | null>(() => peekMotion(report, lineups));
  useEffect(() => {
    if (!wanted) return;
    const hit = peekMotion(report, lineups);
    if (hit) {
      setMotion(hit);
      return;
    }
    let alive = true;
    prepareMotion(report, lineups)
      .then((m) => {
        if (alive) setMotion(m);
      })
      .catch(() => {
        /* the 2D view then stays on its placeholder; the commentary and the simple movement are unaffected */
      });
    return () => {
      alive = false;
    };
  }, [report, lineups, wanted]);
  return motion;
}
