// Content-Security-Policy of the no-server build, delivered as a <meta> tag (static hosts such as GitHub Pages cannot send headers).
// What it guarantees: only our own scripts run, nothing is loaded from third parties, and the only place the page may talk to is the game's API.
// What a meta tag cannot do (frame-ancestors, report-uri, sandbox) is covered elsewhere (a frame-buster in main.tsx).
export const GAME_API_ORIGIN = 'https://api.xperteleven.com';
export const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  `connect-src 'self' ${GAME_API_ORIGIN}`,
  "manifest-src 'self'",
  "worker-src 'self'",
  "font-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ');
