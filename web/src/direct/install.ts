// Direct mode (no server): the app answers its own /api/* calls in the browser (core.mjs) and talks to the game's API directly.
// It replaces the app's transport (api/transport.ts); window.fetch is left alone.
import { setTransport } from '../api/transport';
import { createCore, type StorageLike, type VirtualResult } from './core.mjs';

type Core = ReturnType<typeof createCore>;

const lower = (h?: HeadersInit): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!h) return out;
  if (h instanceof Headers) h.forEach((v, k) => (out[k.toLowerCase()] = v));
  else if (Array.isArray(h)) for (const [k, v] of h) out[k.toLowerCase()] = v;
  else for (const [k, v] of Object.entries(h)) out[k.toLowerCase()] = String(v);
  return out;
};

export function toResponse(r: VirtualResult): Response {
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.type, 'Cache-Control': 'no-store', ...r.extra } });
}

export function installDirect(storage: StorageLike = window.localStorage): Core {
  // The core talks to the game with the REAL fetch; the app's own /api/* calls go to the core through the transport seam.
  const core = createCore({
    storage,
    sessionStorage: typeof sessionStorage !== 'undefined' ? sessionStorage : undefined,
    // ask the browser not to evict our storage under pressure (it may refuse; that is fine)
    onLogin: () => { void navigator.storage?.persist?.().catch(() => undefined); },
    fetch: window.fetch.bind(window),
    repoUrl: 'https://github.com/xi-manager/xi-manager.github.io',
  });
  setTransport(async (input, init) => {
    const url = new URL(input, window.location.href);
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers = lower(init?.headers);
    const bodyText = typeof init?.body === 'string' ? init.body : '';
    return toResponse(await core.handle({ method, url: url.pathname + url.search, headers, bodyText }));
  });
  core.startBackground();
  return core;
}
