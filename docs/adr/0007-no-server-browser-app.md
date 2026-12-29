# 0007. First public version runs without a server (browser talks to the game)

- Status: Accepted (owner, 2026-12-29: "Quero a primeira versão sem servidor... depois só metemos o servidor se for necessário")
- Date: 2026-12-29
- Deciders: João (owner), Project Lead; independent review by Claude Opus (docs/design/SERVERLESS_REVIEW.md)
- Requires owner approval: yes (security model change)

## Context
Until now the app needed a small Node server (BFF) that held the game login, proxied an allow-list of calls and composed some bodies. For a public project that means every user must run a server, and the owner does not want to run or manage servers or accounts.
Verified on 2026-12-29: the game's API answers CORS preflights with `Access-Control-Allow-Origin: *`, reflects any requested request header, exposes X-Coins/Team-Econ, and accepted a real browser-style JSON login from a foreign Origin. Credentials travel in request headers, not cookies.

## Decision
- The public build is a **static PWA with no server**. The app answers its own `/api/*` calls inside the browser (`web/src/direct/`, a port of the BFF logic reached through a transport seam) and talks to the game directly. Credentials and caches live in the user's browser storage.
- The Node server stays in the repository as **optional "server mode"** (docs/SERVER_MODE.md): same React app, built with `npm run build:server`. It is the answer to people who want background history snapshots, several devices sharing data, their login off the browser, and future push notifications, and the fallback if the game ever closes CORS.
- Hosting: GitHub Pages on a **dedicated organisation origin** (not a user site shared with other projects), deployed only from version tags with the owner's approval, actions pinned by commit SHA.

## Consequences
- Security model: before, the password never reached the browser and the BFF was a security boundary. Now any script running on the app's origin could read the stored password and call any game endpoint. The guards (allow-list, price confirmation, caps) are safety rails against mistakes, not against code running in the page. Mitigations: dedicated origin, strict meta CSP (no third-party code ever), anti-framing, "remember on this device" choice (session-only storage option), no telemetry, tag-only deployments with approval, SHA256SUMS of each release, daily CORS watch, self-host option, honest identification (`X-Client`, `Platform: Web`, Origin).
- Lost without a server: background snapshots (taken on open instead), push notifications, a shared cache.
- Browsers cannot set `User-Agent`; identification uses `X-Client`, `App-Version` and the Origin.
- Every call is preflighted (the game sends no `Access-Control-Max-Age`): requests double. The core limits itself to 4 parallel calls and honours 429.
- Paid (X-Coin) features stay opt-in, off by default, with exact-price confirmation and a daily cap.

## Not done yet (tracked as issues)
IndexedDB storage and optional passphrase encryption, leader-tab coordination, export/import of history, client diagnostics page, Trusted Types, build provenance attestations.
