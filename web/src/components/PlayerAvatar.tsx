import { memo, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { fallbackFace, type FaceSpec, type Rgb } from '../domain/face';
import { faceVersion, loadFace, peekFace, subscribeFaces } from '../domain/faceCache';
import { FaceArt } from './FaceArt';

// The drawing lives in FaceArt (renderer v2); re-exported because other modules and tests import it from here.
export { FaceArt } from './FaceArt';

export interface PlayerAvatarProps {
  /** Real player id; 0 or less (market items) = generated face from `fallbackKey` / `name`. */
  playerId: number;
  name: string;
  /** Stable key for the generated face (transfer id, name...). */
  fallbackKey?: string | number;
  size?: number;
  /** Shirt colour (team colour). */
  shirt?: Rgb;
  /** Player age: grey temples from 33, more grey and lines from 38. */
  age?: number;
}

type Loaded = { id: number; ver: number; spec: FaceSpec | null };

/**
 * Round face of a player. Decorative (aria-hidden): the name is always written next to it.
 * - lazily loaded (IntersectionObserver, 120 px margin; immediate when the API does not exist),
 * - shimmer placeholder of the SAME size while loading (no layout shift),
 * - failure or id 0 -> generated face with a subtle dashed ring (`data-face="generated"`),
 * - re-reads the descriptor when the face editor invalidated it (`invalidateFace`).
 */
export const PlayerAvatar = memo(function PlayerAvatar({ playerId, name, fallbackKey, size = 40, shirt, age }: PlayerAvatarProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const real = playerId > 0;
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const ver = useSyncExternalStore(subscribeFaces, () => faceVersion(playerId));

  useEffect(() => {
    if (visible || !real) return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '120px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible, real]);

  const cached = real ? peekFace(playerId) : null;
  useEffect(() => {
    if (!real || !visible || cached !== undefined) return;
    let cancelled = false;
    void loadFace(playerId).then((spec) => {
      if (!cancelled) setLoaded({ id: playerId, ver, spec });
    });
    return () => {
      cancelled = true;
    };
  }, [real, visible, cached, playerId, ver]);

  const fromState = loaded && loaded.id === playerId && loaded.ver === ver ? loaded.spec : undefined;
  const resolved = cached !== undefined ? cached : fromState; // FaceSpec | null (failed / no id) | undefined (still loading)
  const style = { width: size, height: size };

  if (resolved === undefined) return <span ref={ref} className="avatar skeleton" style={style} aria-hidden="true" data-face="loading" />;
  const spec = resolved ?? fallbackFace(fallbackKey ?? (name || playerId));
  return (
    <span ref={ref} className="avatar" style={style} aria-hidden="true" data-face={spec.generated ? 'generated' : 'real'}>
      <FaceArt spec={spec} shirt={shirt} size={size} age={age} />
    </span>
  );
});
