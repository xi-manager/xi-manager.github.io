# XI Manager web app

React 18 + Vite 5 + TypeScript. Plain CSS with design tokens (`src/theme/tokens.css`). Two languages: pt-PT and English (`src/i18n`). See the repository README for what it is and how to use it.

```bash
npm ci
npm run dev:mock      # demo with fixtures, no game account needed
npm run dev           # the real thing in your browser (no server), http://localhost:5173
npm test              # vitest (jsdom)
npm run typecheck
npm run build         # the no-server site, output in dist/
npm run build:server  # the same app for the optional Node server (see docs/SERVER_MODE.md)
npm run check:dist    # checks the built site (CSP first in <head>, no inline scripts, no third-party hosts)
```

## Layout
```
src/api/        typed client: types.ts, http.ts (talks to /api/*), mock.ts (fixtures), transport.ts (how /api/* leaves the app)
src/direct/     the no-server mode: core.mjs = the "virtual server" that answers /api/* inside the browser and talks to the game
src/domain/     pure logic: lineup, tactics, pitch, matchText, bets, watchlist, csv, analyser, ...
src/state/      session, match watcher, wallet, hooks
src/screens/    one file per screen; src/components/ shared parts
src/i18n/       pt.ts (source of truth), en.ts and round files; commentary.pt.ts = pt-PT dictionary for the game's commentary
fixtures/       invented or anonymised responses used by the mock and the tests (see fixtures/README.md)
public/         manifest, service worker, icons
```
