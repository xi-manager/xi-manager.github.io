# XI Manager

**An unofficial web app for the browser game [Xpert Eleven](https://www.xperteleven.com/).** Manage your team from your phone, tablet or computer: line-up and tactics, transfers, matches (commentary, a 2D view, full screen), stats, finances and more. **No server, no install of anything to run**: it is a web app that talks to the game directly from your browser, and you can install it like any app.

> **Not affiliated with, endorsed by or sponsored by the makers of Xpert Eleven.** "Xpert Eleven" is their name and trademark. This project bundles no game assets or game text. It talks to the same web API as the official app, so use it at your own risk and in line with the game's terms. See [docs/LEGAL.md](docs/LEGAL.md).

Status: **beta** (version 0.1.0). It works day to day for its author. Expect rough edges; please report them.

## Use it
1. Open **https://joao-reis.github.io/xi-manager/** in your browser.
2. Sign in with your Xpert Eleven username and password.
3. Optional: install it. Android/Chrome and desktop Chrome/Edge: *Install app*. iPhone/iPad (Safari): *Share > Add to Home Screen*.

Your login stays **in your browser** and is sent only to the game's own server (`api.xperteleven.com`). There is no XI Manager server and nothing is sent to the project. Details and limits: [docs/PRIVACY_AND_SECURITY.md](docs/PRIVACY_AND_SECURITY.md).

<!-- screenshots: to be added -->

## What you get
- **Squad**: line-up on a pitch, formations, roles (captain, free kicks, penalties, playmaker), shirt numbers, training, substitutions with conditions, squad analyser and a *best XI* suggestion (with roles) that is never applied by itself.
- **Tactics** and tactic reports, opponent view (compare squads, last five games).
- **Transfers**: market with filters, bids, selling, watch-list with deadline reminders, evaluation, transfer history.
- **Matches**: read the commentary, or watch a 2D replay; **full screen**; result card to share; the commentary follows the app language (pt-PT translation included).
- **League**: table, fixtures, news, scorers, cup, round betting (with in-game money).
- **Club**: finances and trends from your own history, sponsor, youth academy, staff, press, shield / kit / player faces editor, season dashboard, CSV export.
- **Start from zero**: create a team in a public league, create a private league for friends, or join a friend's league.
- Two languages (Portuguese pt-PT, English), light / dark / automatic theme, installable (PWA).
- **Safety first**: nothing that costs X-Coins happens unless you switch it on and confirm the exact price; every write to the game goes through an allow-list.

Not included (yet): push notifications with the app closed (they need a small server), league chat, requesting a team in an official league. See [docs/FEATURES.md](docs/FEATURES.md) and the issues.

## Devices
| Device | Status |
|---|---|
| Android phone, Chrome | used daily by the author |
| iPhone / iPad, Safari | not tested by the author yet: please report |
| Windows / macOS / Linux, Chrome / Edge / Firefox / Safari | not tested by the author yet: please report |

On iPhone/iPad, **install it to the home screen**: otherwise Safari may forget your login after about a week of not opening it.

## Two ways to use it
1. **Browser only (default, recommended):** open the website. Nothing to install or run.
2. **Your own server (optional):** one command runs the same app on a small server of yours. It adds history snapshots taken in the background, history and watch-list shared by all your devices, and keeps your login off the browser. See [docs/SERVER_MODE.md](docs/SERVER_MODE.md).

## Run your own copy
It is a static site. Any web host works (HTTPS is needed to install it, except on `localhost`).
```bash
git clone https://github.com/joao-reis/xi-manager.git
cd xi-manager/web
npm ci
npm run build          # output in web/dist, copy it to any static host
npx vite preview       # or try it locally on http://localhost:4173
```
Hosting it under a sub-folder (like GitHub Pages does): `VITE_BASE=/xi-manager/ npm run build`. More in [docs/SELF_HOST.md](docs/SELF_HOST.md).

## Try it without a game account
```bash
cd web && npm ci && npm run dev:mock     # any username and password works, data comes from fixtures
```

## How it behaves towards the game
It identifies itself honestly (`X-Client: XI Manager/<version> (unofficial client; <this repository>)`, `Platform: Web`), keeps its request rate low, caches what it can, and never scrapes. Each person's browser talks to the game on its own, like the official app. If the game's makers ask for changes or ask us to stop, we will.

## Contributing
Bug reports, translations, feature requests and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: [SECURITY.md](SECURITY.md). Be kind: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Licence
[MIT](LICENSE).
