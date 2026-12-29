# XI Manager UX audit (round 5, 2026-12-29)

Method: heuristic review of every screen from the code and CSS at 360, 412, 768 and 1280 px (mobile ergonomics, visibility, feedback, error prevention, recognition over recall), with the real-shape fixtures. It was NOT done with screenshots on a device (no browser in this session): the "what to check" list in the report says what to look at on the phone and on a tablet/desktop.

## Defects found and the fix applied

| # | Screen | Defect (heuristic) | Fix in round 5 |
|---|---|---|---|
| 1 | Squad, Tactics, Market, Opponent, Bids | The same player was drawn four different ways (token, row, market card, opponent row): inconsistent, recognition suffers | One `<PlayerCard>` (row / tile / token / compact) used everywhere |
| 2 | All | Details hidden: no face, no position colour, skill only as a number, form arrow missing in some lists | Own SVG face, position chip (colour + text), skill number + meter, form arrow, role badges C/FK/PK/PM |
| 3 | Market sell list, bids, opponent XI, Home | No way from a name to its detail | Every card opens the player sheet; sell list has "Ficha"; Home has the best players as tiles |
| 4 | Market | 1 700+ items, filters scroll away, every card re-renders | 30 per page + "Carregar mais", sticky filters, memoised rows |
| 5 | Navigation | Tactics held a primary tab; no place for Opponent, Stats, Staff, Office, Settings; roadmap invisible | Tabs Início/Plantel/Jogos/Mercado/Mais; "Mais" hub with every section; unbuilt ones are "Em breve" routes |
| 6 | Sections | Squad and Tactics were unrelated pages (no sibling navigation) | Section tab strip with real URLs (`/squad/tactics`), swipe on touch, last tab remembered |
| 7 | 768 / 1280 px | One 1040 px column; list and detail never side by side; rail only 5 items | Rail with 9 items; master/detail pane (list left, detail right) for Squad, Tactics, Market, Matches, Opponent |
| 8 | All | Team switch only on Home; no freshness information; no refresh | Header team switcher, bell with unseen games, "Atualizado às HH:MM", refresh button, pull-to-refresh, confirmation when it would discard unsaved edits |
| 9 | Opponent, Player sheet, Stats | Staff-gated data rendered as locked cards although the trials are now active | Real views (last five, team stats, form chart, league tables); the locked card stays as the fallback |
| 10 | Account sheet | Language/match view hidden in a sheet; no theme or density | Definições screen (language, theme Auto/Claro/Escuro, density Confortável/Compacto, match view); team name card |
| 11 | Squad | No overview of the squad (balance by position, ages) | Chart kit: skill by position, age distribution (collapsible card) |
| 12 | League table, fixtures | Team named in four different ways, not always tappable | `<TeamChip>` (crest in the kit colour + name, opens the Opponent screen) |
| 13 | Empty states | Some ended without a next step | Scorers, staff, placeholders say why it is empty and what to do |
| 14 | Touch | Bell, account and team switch missing from the header; refresh gesture absent | Added; every target >= 44 px |

## Per width

- **360 px**: tokens 76 px wide, four per row (kept); the face adds ~30 px per token, so the pitch is about 90 px taller than in round 4 (trade-off: faces are what the owner asked for; the "Compacto" density removes the meters and shrinks faces in lists). Rows stay one line of name + one line of stats + icons.
- **412 px (Pixel 9)**: same layout, a little more air; the section tab strip shows 3 tabs without scrolling.
- **768 px**: two columns on Home and Squad (pitch + list) as before; hub in two columns; tiles in four.
- **1280 px**: left rail (104 px), list (fluid) and detail pane (320-400 px, sticky). Content max 1520 px.

## Not fixed (kept for later rounds)

- Contrast of the light theme was reasoned from tokens (chart-2 `#9a6400` on white ≈ 5:1) but not measured in a browser.
- The skill meter assumes a 1-10 scale (levels seen so far are 4-8); the number is always shown and the bar is clamped.
- Pull-to-refresh is a custom touch gesture; Android Chrome's own pull-to-refresh is disabled (`overscroll-behavior-y: contain`) so there is no double reload.
- Match report screen kept as is (round 3 design); it will get lineups/ratings panels in round 5b. (Done in round 6, see below.)

## Round 6 (2026-12-29, build 2026-12-29.5): the placeholders became screens

Same method (code and CSS review, real-shape fixtures; no browser in this session).

| # | Screen | Risk found | Decision |
|---|---|---|---|
| 15 | Match report | Five tabs do not fit 360 px in one row | The replay bar's segmented control scrolls horizontally (`.replaybar .seg`), each tab keeps >= 44 px; Equipas and Estatísticas behave like Resultado (no clock, marks the game as seen) |
| 16 | Substitutions | Native selects are the safest control on a phone, but a player used twice is easy to pick | Used players are disabled in the lists AND validated (alert inside the sheet, Apply disabled); unconfirmed conditions say "por confirmar" |
| 17 | Finances | Event types have no names | Number + the newest text of the type; filter is a native select; signs +/− plus hidden words (never colour only); chart has the table alternative |
| 18 | Sponsor | A disabled button without a reason is a dead end | The reason is always written under it ("Disponível a partir de…" or "ainda não está ligado"); countdown is a `role=timer` |
| 19 | Press | User text of unknown origin | Rendered as text only (`<br>` becomes paragraphs, other tags are dropped); runs of one character collapse; composer visible but disabled with the exact note |
| 20 | Youth | A paid action one tap away | Confirmation sheet with cost, face, skills, deadline, squad N → N+1 and funds; refused (button off + reason) when funds are short or a squad limit is known; the server text shows inside the sheet (a modal sits above the toast) |
| 21 | Transfer history | 167 rows of faces | Rows are paged by 30 ("Mostrar mais"), faces are lazy as everywhere else |
| 22 | Bell | Counts without a list are noise | Counts from `teamMenuItems`, lists from `teamLog?group=` for 500, 700, 310 and 1400; other counts are said, not hidden; "Marcar como lido" hidden until verified |
| 23 | Mais | "Em breve" cards were clutter once everything exists | None left; "Fora do âmbito" lists Apostas, Chat, Loja X-Coins with the reason, and "O que falta" is the honest list |

Not fixed / to look at on the devices: the 2D tab order, long team names in the lineup headings at 360 px, the five-tab segmented control (scrolls), the finance list at 1280 px (single column), light-theme contrast of the new chips (reasoned from tokens, not measured).
