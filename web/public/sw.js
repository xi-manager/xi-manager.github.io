// XI Manager service worker: app shell only. Never touches /api/* (no caching, no interception).
//
// BUILD_ID must equal BUILD_ID in src/components/build.ts (src/components/build.test.ts enforces it).
// Bump both on every release: a changed byte here is what makes the browser install a new worker, and the
// cache name carries the id so an old cache can never be mixed with a new bundle.
//
// Strategy: NETWORK FIRST for the page (index.html), icons and manifest, so a new release is picked up at once.
// The hashed files in /assets/ (their name changes with every build, so they can never be stale) are served from the
// cache first: the 600+ KB bundle is downloaded once per release instead of on every visit. No stale-while-revalidate.
const BUILD_ID = '2026-12-29.25';
const CACHE = `xi-manager-shell-${BUILD_ID}`;
// The app may live at the root of a host or in a sub-folder (GitHub Pages: /<repo>/): every path is relative to the worker's scope.
const BASE = new URL(self.registration.scope).pathname;
const PRECACHE = [BASE + 'manifest.webmanifest', BASE + 'icons/icon.svg', BASE + 'icons/icon-maskable.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => Promise.allSettled(PRECACHE.map((u) => c.add(new Request(u, { cache: 'reload' })))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
      // Tell every open page which build is now active; a page running another build shows "new version, reload".
      const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const page of pages) page.postMessage({ type: 'xi-manager-sw-activated', build: BUILD_ID });
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'skipWaiting') self.skipWaiting();
});

async function networkFirst(req, key) {
  const cache = await caches.open(CACHE);
  let res;
  try {
    try {
      res = await fetch(req, { cache: 'no-store' }); // bypass the HTTP cache too
    } catch (e) {
      if (e instanceof TypeError && req.mode === 'navigate') res = await fetch(req); // init not allowed on this request type
      else throw e;
    }
    if (res && res.ok && res.type === 'basic') cache.put(key, res.clone()).catch(() => undefined);
    return res;
  } catch {
    const hit = await cache.match(key);
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const shell = await cache.match(BASE);
      if (shell) return shell;
    }
    return Response.error();
  }
}

async function immutableFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => undefined);
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith(BASE + 'api/')) return; // never cache or intercept the API

  // Navigations (SPA): always the network; the cached copy of "/" is the offline shell.
  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, BASE));
    return;
  }
  // content-hashed build files: safe to keep (the cache name carries the build id)
  if (url.pathname.startsWith(BASE + 'assets/')) {
    event.respondWith(immutableFirst(req));
    return;
  }
  event.respondWith(networkFirst(req, req));
});
