<p align="center">
  <img src="web/public/icons/icon-192.png" alt="XI Manager logo" width="112" height="112">
</p>

<h1 align="center">XI Manager</h1>

<p align="center">
  <b>⚽ Manage your <a href="https://www.xperteleven.com/">Xpert Eleven</a> team from any phone, tablet or computer.</b><br>
  Fast, installable and free. Nothing to set up, no server.
</p>

<p align="center">
  <a href="https://xi-manager.github.io/"><b>👉 Open the app: https://xi-manager.github.io/</b></a>
</p>

<p align="center">
  <a href="https://github.com/xi-manager/xi-manager.github.io/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/xi-manager/xi-manager.github.io/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-green"></a>
  <img alt="Status: beta" src="https://img.shields.io/badge/status-beta-orange">
</p>

> ⚠️ **Unofficial.** Not affiliated with, endorsed by or sponsored by the makers of Xpert Eleven. "Xpert Eleven" is their name and trademark. This project bundles no game assets or game text and talks to the same web API as the official app, so use it at your own risk and in line with the game's terms. More in [docs/LEGAL.md](docs/LEGAL.md).

## 🚀 Start in 30 seconds

1. 🌐 Open **https://xi-manager.github.io/**
2. 🔑 Sign in with your Xpert Eleven username and password
3. 📲 *(optional)* Put it on your home screen so it opens like an app:
   - **Android (Chrome):** open the **⋮** menu → **Add to Home screen** (some versions say **Install app**), then confirm
   - **iPhone / iPad (Safari):** **Share** button → **Add to Home Screen**
   - **Computer (Chrome / Edge):** click the install icon at the right end of the address bar, or the browser menu → **Install XI Manager** (if you see neither, you can simply keep using it in a tab)

   The menu wording changes between browser versions. Installing is optional: everything works in a normal tab too.

**New to Xpert Eleven?** Create your account in the game first, then sign in here. Once you are in, the app can give you a team: **Get a team** (menu *More*) lets you join a public league, an official league, a friend's league, or create a private one.

🔒 Your login stays **in your browser** and goes only to the game's own server (`api.xperteleven.com`). There is no XI Manager server and nothing is sent to the project. Details: [docs/PRIVACY_AND_SECURITY.md](docs/PRIVACY_AND_SECURITY.md).

## ✨ What you can do

| | |
|---|---|
| 👕 **Squad** | Line-up on a pitch, formations, captain / free kicks / penalties, shirt numbers, training, substitutions, squad analyser and a *best XI* suggestion (never applied by itself) |
| 🧠 **Tactics** | Tactics and reports, opponent view, compare squads, last five games |
| 💸 **Transfers** | Market with filters, bids, selling, watch-list with reminders, evaluation, history |
| 📺 **Matches** | Read the commentary or watch a 2D replay, full screen, shareable result card (pt-PT commentary included) |
| 🏆 **League** | Table, fixtures, news, scorers, league boards, cup, round betting with in-game money |
| 🏟️ **Club** | Finances and trends, sponsor, youth academy, staff, press, shield / kit / face editor, season dashboard, CSV export |
| ✅ **Ready for the match?** | One card on Home that checks line-up, tactics and substitutions before kick-off |
| 🌍 **Everywhere** | Portuguese (pt-PT) and English, light / dark theme, works on phone, tablet and desktop |

🛡️ **Safety first:** nothing that costs X-Coins happens unless you switch it on and confirm the exact price, and every write to the game goes through an allow-list.

📌 **Not included yet:** push notifications with the app closed (they need a small server), league chat. See [docs/FEATURES.md](docs/FEATURES.md), the [roadmap](docs/ROADMAP.md) and the [issues](https://github.com/xi-manager/xi-manager.github.io/issues).

## 📱 Devices

| Device | Status |
|---|---|
| Android phone, Chrome | ✅ used daily by the author |
| iPhone / iPad, Safari | 🧪 not tested by the author yet, please report |
| Windows / macOS / Linux, Chrome / Edge / Firefox / Safari | 🧪 not tested by the author yet, please report |

🍎 On iPhone / iPad, **install it to the home screen**: otherwise Safari may forget your login after about a week without opening it.

## 🧩 Two ways to use it

1. **Browser only (default, recommended):** open the website. Nothing to install or run.
2. **Your own server (optional):** one command runs the same app on a small server of yours. It adds history snapshots taken in the background, history and watch-list shared by all your devices, and keeps your login out of the browser. See [docs/SERVER_MODE.md](docs/SERVER_MODE.md).

## 🛠️ Run your own copy

It is a static site, so any web host works (HTTPS is needed to install it, except on `localhost`).

```bash
git clone https://github.com/xi-manager/xi-manager.github.io.git
cd xi-manager.github.io/web
npm ci
npm run build          # output in web/dist: copy it to any static host
npx vite preview       # or try it locally on http://localhost:4173
```

Under a sub-folder (like a GitHub Pages project site): `VITE_BASE=/your-folder/ npm run build`. More in [docs/SELF_HOST.md](docs/SELF_HOST.md).

🎮 **Try it without a game account:**

```bash
cd web && npm ci && npm run dev:mock     # any username and password works, data comes from fixtures
```

## 🤝 How it behaves towards the game

It identifies itself honestly (`X-Client: XI Manager/<version> (unofficial client; <this repository>)`, `Platform: Web`), keeps its request rate low, caches what it can and never scrapes. Each person's browser talks to the game on its own, like the official app. If the game's makers ask for changes or ask us to stop, we will.

## 💬 Contribute

Bug reports, translations, ideas and pull requests are welcome 🙌
- 🐛 Found a bug or have an idea? [Open an issue](https://github.com/xi-manager/xi-manager.github.io/issues/new/choose)
- 💡 Questions and chat: [Discussions](https://github.com/xi-manager/xi-manager.github.io/discussions)
- 🔧 Want to code? Read [CONTRIBUTING.md](CONTRIBUTING.md)
- 🔐 Security issue? See [SECURITY.md](SECURITY.md)
- 💚 Be kind: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)

## 📄 Licence

[MIT](LICENSE)
