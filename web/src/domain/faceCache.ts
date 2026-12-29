// Face loading: at most 4 requests in flight, one request per player id (de-duplicated), memory + localStorage
// cache with a 7-day TTL. A failed call is remembered for this session only (the avatar then falls back to a
// generated face), so a flaky network does not poison the 7-day cache.
import { MOCK } from '../api';
import { FACE_SCHEMA, parseFace, type FaceSpec } from './face';
import { transport } from '../api/transport';

export const FACE_TTL_MS = 7 * 24 * 3600 * 1000;
export const MAX_IN_FLIGHT = 4;
const PREFIX = 'xi-manager.face.';

export type FaceFetcher = (playerId: number) => Promise<unknown>;

const defaultFetcher: FaceFetcher = async (playerId) => {
  if (MOCK || typeof fetch !== 'function') throw new Error('no face service');
  const res = await transport(`/api/face?player_id=${encodeURIComponent(String(playerId))}`, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

let fetcher: FaceFetcher = defaultFetcher;
const mem = new Map<number, FaceSpec>();
const failed = new Set<number>();
const inflight = new Map<number, Promise<FaceSpec | null>>();
const waiting: (() => void)[] = [];
let active = 0;
let peak = 0;

/* Versions: an avatar that is on screen re-reads its face when the descriptor of that player is invalidated (face editor). */
const versions = new Map<number, number>();
const listeners = new Set<() => void>();
/** Bumped by `invalidateFace`; 0 until then. Use with useSyncExternalStore. */
export const faceVersion = (id: number): number => versions.get(id) ?? 0;
export function subscribeFaces(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Forgets the cached descriptor of one player (memory, failure mark, localStorage, request in flight) and tells the
 * avatars on screen. The next `loadFace` asks the server again. Used after a successful face save.
 */
export function invalidateFace(id: number): void {
  mem.delete(id);
  failed.delete(id);
  inflight.delete(id);
  try {
    localStorage.removeItem(PREFIX + id);
  } catch {
    /* storage unavailable */
  }
  versions.set(id, faceVersion(id) + 1);
  listeners.forEach((fn) => fn());
}

/** Tests inject a fetcher (null restores the real one). */
export function setFaceFetcher(f: FaceFetcher | null): void {
  fetcher = f ?? defaultFetcher;
}

/** Tests: forget everything (memory, failures, queue statistics). localStorage entries are removed too. */
export function resetFaceCache(): void {
  mem.clear();
  failed.clear();
  inflight.clear();
  versions.clear();
  waiting.length = 0;
  active = 0;
  peak = 0;
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
  } catch {
    /* storage unavailable */
  }
}

/** Highest number of simultaneous requests seen since the last reset (tests assert <= 4). */
export const peakInFlight = (): number => peak;

function readStored(id: number, now: number): FaceSpec | null {
  try {
    const raw = localStorage.getItem(PREFIX + id);
    if (!raw) return null;
    const e = JSON.parse(raw) as { t?: number; v?: FaceSpec };
    if (typeof e.t !== 'number' || now - e.t > FACE_TTL_MS || !e.v || !e.v.skin || e.v.schema !== FACE_SCHEMA) {
      localStorage.removeItem(PREFIX + id);
      return null;
    }
    return e.v;
  } catch {
    return null;
  }
}

function store(id: number, v: FaceSpec, now: number): void {
  try {
    localStorage.setItem(PREFIX + id, JSON.stringify({ t: now, v }));
  } catch {
    /* quota or private mode: memory cache still works */
  }
}

/** Synchronous look-up (memory, then localStorage). undefined = not known yet; null = failed this session. */
export function peekFace(id: number, now: number = Date.now()): FaceSpec | null | undefined {
  const m = mem.get(id);
  if (m) return m;
  if (failed.has(id)) return null;
  const s = readStored(id, now);
  if (s) {
    mem.set(id, s);
    return s;
  }
  return undefined;
}

function slot(): Promise<void> {
  if (active < MAX_IN_FLIGHT) {
    active++;
    peak = Math.max(peak, active);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waiting.push(() => {
      active++;
      peak = Math.max(peak, active);
      resolve();
    });
  });
}

function release(): void {
  active--;
  const next = waiting.shift();
  if (next) next();
}

/** Loads (or returns the cached) face of a real player; null when the call failed or the answer was unusable. */
export function loadFace(id: number): Promise<FaceSpec | null> {
  const known = peekFace(id);
  if (known !== undefined) return Promise.resolve(known);
  const running = inflight.get(id);
  if (running) return running;
  const startVersion = faceVersion(id);
  let p: Promise<FaceSpec | null> | undefined;
  p = (async () => {
    await slot();
    try {
      const spec = parseFace(await fetcher(id));
      const stale = faceVersion(id) !== startVersion; // invalidated while the request was running: do not store an old answer
      if (spec) {
        if (!stale) {
          mem.set(id, spec);
          store(id, spec, Date.now());
        }
        return spec;
      }
      if (!stale) failed.add(id);
      return null;
    } catch {
      if (faceVersion(id) === startVersion) failed.add(id);
      return null;
    } finally {
      release();
      if (inflight.get(id) === p) inflight.delete(id);
    }
  })();
  inflight.set(id, p);
  return p;
}
