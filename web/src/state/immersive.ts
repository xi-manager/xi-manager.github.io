// Full-screen viewing of a match (phone, PC, iPad). Two layers on purpose:
//  1. the Fullscreen API where the browser has it (Android Chrome, desktop, iPadOS; NOT iPhone Safari, which only allows it for video),
//  2. an "immersive" CSS overlay (class on the match screen) that covers the app chrome everywhere, so the iPhone gets the same big view
//     (installed as a home-screen app the iPhone already hides the browser bars).
// Esc or the same button leave it; leaving the API fullscreen by the browser's own gesture also leaves the overlay.
import { useCallback, useEffect, useState } from 'react';

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

const fsElement = (): Element | null => (document as FsDoc).fullscreenElement ?? (document as FsDoc).webkitFullscreenElement ?? null;

export function fullscreenApiAvailable(): boolean {
  const el = document.documentElement as FsEl;
  return typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function';
}

export function useImmersive(): { on: boolean; toggle: () => void; exit: () => void } {
  const [on, setOn] = useState(false);
  const [viaApi, setViaApi] = useState(false);

  const exit = useCallback(() => {
    setOn(false);
    setViaApi(false);
    try {
      if (fsElement()) {
        const d = document as FsDoc;
        void (d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen?.());
      }
    } catch {
      /* already out */
    }
  }, []);

  const enter = useCallback(() => {
    setOn(true); // the overlay works without the API
    const el = document.documentElement as FsEl;
    try {
      const p = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen?.();
      if (p && typeof (p as Promise<void>).then === 'function') {
        (p as Promise<void>).then(
          () => setViaApi(true),
          () => undefined, // refused (iPhone, a policy): the overlay stays
        );
      }
    } catch {
      /* the overlay stays */
    }
  }, []);

  const toggle = useCallback(() => (on ? exit() : enter()), [on, enter, exit]);

  // the browser's own way out (Esc, swipe) ends the overlay too
  useEffect(() => {
    if (!viaApi) return;
    const onChange = () => {
      if (!fsElement()) {
        setOn(false);
        setViaApi(false);
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, [viaApi]);

  // Esc leaves the overlay (when there is no API fullscreen the browser does not do it for us); the page does not scroll behind it
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    root.classList.add('immersive-on');
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') exit();
    };
    window.addEventListener('keydown', key);
    return () => {
      root.classList.remove('immersive-on');
      window.removeEventListener('keydown', key);
    };
  }, [on, exit]);

  // leaving the screen never leaves the browser in fullscreen
  useEffect(
    () => () => {
      try {
        if (fsElement()) {
          const d = document as FsDoc;
          void (d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen?.());
        }
      } catch {
        /* ignore */
      }
    },
    [],
  );

  return { on, toggle, exit };
}
