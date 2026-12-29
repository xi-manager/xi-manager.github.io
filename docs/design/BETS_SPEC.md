# Betting ("Apostas da ronda") — design spec (round 7e, build 2026-12-29.18)

Source: docs/ux/BRIEF13.md. Code: `app/web/src/screens/Bets.tsx`, `domain/bets.ts`, `i18n/r14.ts` (`bt_*` keys), `theme/r13.css`.

## Problem and goal
Place the league's round bet from the phone without surprises: you must pick EVERY match, it is once per round, the stake (in-game money, never X-Coins) is fixed by the game and cannot be undone.

## Flow and states
1. `/league/bets` (last tab of Liga; also in Mais and as a task on Home's "Hoje" card).
2. **Open**: header (round, deadline countdown + clock time with zone, pot, stake, max win, "Aposta: N dinheiro do jogo, não são X-Coins") -> 5 match cards -> sticky bar "3 de 5 jogos escolhidos" + **Apostar** (off until all picked) -> confirmation sheet (every pick, stake, balance before -> after, "cannot be changed", Cancel is the focused default) -> ONE `placeBet`.
3. **Errors** stay in the sheet: 428 shows the real price and waits for a new tap (never re-sends); 409 / network -> "Atualizar a ronda"; game text shown verbatim; a known balance below the stake disables the confirm button.
4. **Read-only**: already bet (my picks as words), closed and not bet ("Sem palpite"), played (result per match, hit / miss in words, winners table with my team marked "A tua equipa", what my team won).
5. **Empty**: no round (`betRoundID 0`) -> honest message. **Loading**: skeleton. **Load error**: error block with retry; a failed "Ronda anterior" never breaks the open round.
6. "Ronda anterior" (from `lastBetRound`) under the round: picks vs real results, hits, winners, what I won.

## Layout (mobile first)
- One column of cards; each match = two team rows (crest + name, score on the right when played), kick-off in the owner's zone, then the three targets in a 3-column grid.
- Targets: min 64 x 48 px, `role=radio` group per match (arrows move), symbol 1 / X / 2 + small word (Casa / Empate / Fora) + community % when `betCount > 0`.
- Selected = tick icon + 4 px border + filled background (never colour alone). Read-only cells repeat it; the real result has a dashed frame and is also written as text.
- Sticky bar reuses `.savebar` (sits above the tab bar, toast-aware). Wide screens: same single column inside the section layout.
- Tokens only (`--accent`, `--surface-*`, `--border`, `--tap`, `--s-*`, `--r-*`); no colour literals.

## Accessibility
- Each radio has an `aria-label` with the words ("Vitória de X", "Empate") + percentage; the symbol is decorative.
- Countdown is not a live region (no announcement every second); the progress bar has `role=progressbar` + text.
- Sheet = native dialog (focus trap, ESC); errors are `role=alert`; winners table has a caption, header scopes and `aria-current` on my row.
- Contrast: selected text uses `--accent-ink` on `--accent`; muted text only on surfaces already used elsewhere.

## Open questions / trade-offs
- The `winners[].team` shape is not captured live: the screen accepts `{id,name}`, a name or an id (my row by id, or by exact name).
- Balance shown is `economy().balance` (funds minus open bids); the game says the stake leaves the team funds. If the game checks `funds`, the "after" number can be off by the open bids. Recommendation: keep `balance` (the safer, lower number).
- Percentages use `betCount` as the denominator (as briefed); if the game's counts ever sum to something else the numbers are shown as given (clamped 0-100).
- Home hint (`xi-manager.bets.hint`) is only as fresh as the last visit to the bets screen; it never calls the API. A push/reminder needs the server (see "O que falta").
