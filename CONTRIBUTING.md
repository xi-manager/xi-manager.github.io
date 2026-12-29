# Contributing to XI Manager

Thank you for helping! Ideas, bug reports, translations, docs and code are all welcome.

## Easiest ways to help
- **Try it and report what breaks** (especially on iPhone/iPad, Safari, Firefox, small and large screens): open a *Bug report*.
- **Ask for a feature**: open a *Feature request*. Say what you want to do in the game and why.
- **Translate**: the app has Portuguese (pt-PT) and English. Adding a language is mostly one file in `web/src/i18n/`; see the *Translation* issue form.
- **Test with mock data**: no game account needed, see below.

## Run it for development
```bash
cd web
npm ci
npm run dev:mock     # full demo with fixtures, any username/password works
npm test             # unit and screen tests (vitest)
npm run typecheck
npm run build
```
There is no server: the app answers its own `/api/*` calls in the browser (`web/src/direct/`) and talks to the game directly.

## Ground rules
- Keep the game safe: **no feature may spend X-Coins or real money without an explicit, priced confirmation**, and every write to the game goes through the allow-list in `web/src/direct/core.mjs` with a strict body check.
- Never commit secrets, real game credentials, other players' names, or captured game data. Fixtures must be invented or anonymised.
- Do not copy game assets, images or text. Commentary templates are translated lookups of text the game sends at run time.
- Add or update tests with your change. Colours come from design tokens (`web/src/theme/tokens.css`), never literals.
- Be gentle with the game's servers: no polling loops, no bulk requests.

## Pull requests
1. Fork, create a branch, make small focused commits.
2. Run `npm run typecheck && npm test && npm run build` in `web/`.
3. Sign off your commits (`git commit -s`). By doing so you certify the [Developer Certificate of Origin](https://developercertificate.org/): you wrote the code or have the right to submit it under the MIT licence.
4. Open the PR and fill in the template. A maintainer will review; please be patient.

## Decisions
Bigger decisions are written down as ADRs in `docs/adr/`. Propose a new one in a PR if your change needs it.
