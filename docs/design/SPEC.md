# XI Manager — UX spec (v0.3)

Unofficial, local, mobile-first client for a browser football-management game. Working name **XI Manager** (placeholder, no trademarks in the UI). Primary device: Pixel 9, Chrome, ~412×915 dp portrait. Also iPad and desktop. Owner goal: *play and manage the team, buy and sell players, and have the match as commentary (or 2D with moving dots) when it is ready.*

## 1. Principles

- Squad/XI, Tactics and Market are one tap from Home (three large buttons) and in the tab bar.
- The server plays the matches (3/week, 20:00 in international leagues). The client cannot start or speed up a match and says so.
- **Round 6e amends the X-Coin rule:** XI Manager never BUYS X-Coins and never auto-spends; spending X-Coins you already have is possible only with the opt-in switch in Conta, with a per-spend confirmation of the exact price (see §17).
- Whole-model writes: GET the model, change it, POST the whole model back (deep clone + edits, upstream spelling `formationPreperation` kept). Server `errorMessage` is shown verbatim.
- No X-Coins, no purchases. Any feature not backed by a real call would carry a "simulation" badge. The 2D match view is the one derived visual and carries its own honesty label (see §6).
- Own identity: dark-first (light variant follows the OS), pitch greens, strong numerals, own SVG/CSS only. Crests are generated from the team id; no original assets, fonts or text; the app never loads external images.

## 2. Information architecture

Bottom tab bar on mobile (60 dp + safe area); left rail from 840 px.

| Tab | Route | Content |
|---|---|---|
| Home | `/` | match banner, quick actions (Squad / Tactics / Market), next match + countdown, teams, funds, last results |
| Squad | `/squad` | pitch of the XI + player list, tap-to-swap, Save |
| Tactics | `/tactics` | all tactic fields, Save |
| Matches | `/games` | Fixtures / Table |
| Market | `/market` | funds, Buy / My players (sell), pending bids |
| — | `/match/:gameId` | match report (three viewing modes) |
| — | `/opponent[/:teamId]` | opponent screen (see §11): defaults to the opponent of the next game; reached from Home, Tactics and any team in the table / fixtures |
| — | `/login` | connect |

Account sheet (header): connected-as, language (pt-PT / en), **default report view**, disconnect.

## 3. Flows and states

Every data screen has **loading** (skeleton, `aria-busy`), **error** (message + Retry), **empty** (explanation + next step) and **success**.

1. **Connect**: username + password → `POST /api/session/login`; inline `role=alert` errors; password show/hide; `autocomplete` set. Already authenticated → Home.
2. **Home**
   - *Match banner* (top, accent): "Jogo terminado: ver relato" + score, opens the report, whenever a played game is unseen.
   - *Next match card*: crests, date, **countdown** until kickoff; after kickoff and before the result appears: "Jogo em curso, o relato fica disponível quando o servidor o terminar." Warnings: invalid lineup, default tactics. Note that the server plays the match.
   - *Result watching*: poll `myLastGames` + `newGames` every **30 s** while the app is open and on `visibilitychange`→visible. No push server exists: optional Notification API prompt ("Avisar-me quando o jogo terminar"), works only with the app open.
   - Teams (switch active team), funds (balance, reserved in bids), last 5 results (W/D/L letters + score → report).
3. **Squad & lineup**: pitch (F top → GK bottom), list grouped XI / Reserve / Out; tap a player, then another to swap, or use "Move to" chips. Live validation: *XI n/11*, *GK present*, formation. Save disabled with an explanation when invalid; Save posts the whole squad model; Discard.
4. **Tactics**: segmented controls (playStyle, aggression, offence, defence), switches (pressure, longball, offsideTrap, injurySubs, assistantSubs), selects (formationPreperation, markedPlayerId from `opponentPlayers`). Save posts the whole model.
5. **Matches**: Fixtures by round (my games highlighted, next round scrolled into view; played games open the report). Table with crests, AI marker, my team highlighted.
6. **Match report** — see §5.
7. **Market** — see §4.

## 4. Buy / sell on a phone

- **Filters**: quick position control (All/GK/D/MF/F) + a filter sheet: age, skill and price ranges, order by deadline/skill/price (`orderBy` 1/2/3), descending. Active-filter count on the button, Reset, "load more" when `hasMore`.
- **Bid dialog** (bottom sheet): player facts, price and deadline, amount **defaulting to the asking price** (must be ≥ price), balance, **funds remaining after the reserved amount**, insufficient-funds warning, note that the amount is reserved immediately and resolved at the deadline. Success toast; economy and bids refresh. Server errors verbatim.
- **My pending bids** (`GET bids`): list below the market; if the shape cannot be parsed, a notice shows the reserved total instead.
- **Sell**: "My players" list with *List for sale* → sheet with asking price (> 0). Warning "buy first, sell after" whenever the squad has ≤ 13 players; the call is still allowed so the server stays the authority and its message (e.g. *You are not allowed to have less than 13 players in your squad!*) is shown verbatim.

## 5. Match report: three viewing modes

Segmented control at the top: **Relato** (text timeline) · **2D** (animated pitch with the commentary line underneath) · **Resultado** (final score, key events, stats, ratings; no replay). The same event stream (`minutes[].events[]`) drives every mode, so events and score are identical; at full time the score shown is the API's `FulltimeScore`.

- Preference saved in `localStorage` (`xi-manager.matchView`), also settable in the account sheet. With no saved choice, `prefers-reduced-motion` and low-end devices (`deviceMemory ≤ 2` or `hardwareConcurrency ≤ 2`) start in Relato; others in 2D.
- Switching mode mid-replay keeps the minute and the play state (Resultado suspends the clock and resumes when you leave it).
- Replay controls (Relato/2D): play/pause/restart, **1× (1 s per match minute) / 4× (default) / Instant**, scrub bar by minute, **Skip to result**. Opening an already seen report goes to the end with "Rever desde o início". Seen game ids are kept per team in `localStorage` (`xi-manager.seen.<teamId>`, numbers only).
- Stats: half-time (from minute 45) and full-time: goals, chances, possession bars.
- Relato: newest first; icons for goal/chance/save/miss/cards/injury; placeholders `[PLAYER] [TEAM] [ASSIST]` filled from `playerName|scorerName|offenderName|injuredName`, `teamName`, `assistName`; preludes (types 5, 15) hidden. Goals announced in a visually hidden live region.

### 2D mode: data mapping (real fields, verified on report 20000001)

**Honesty rule:** the API has NO player or ball coordinates. The view carries the label *"Visualização esquemática a partir dos eventos do jogo"* plus a note, and never shows anything that is not derived from real fields.

| Visual | Source |
|---|---|
| Starting XI, rows GK/D/MF/F, dots evenly spread; formation = count per row | `gameLineups.homeLineup.players[] / awayLineup.players[]` (`lineupPosition.id` 1–4), fallback `gameFull.*.players[]`; placeholder 4-4-2 if absent |
| Dot label | `shirtNumber` if > 0, else initials |
| Dot colour | `gameFull.homeTeam.color / awayTeam.color {r,g,b}`; token fallbacks when too similar (distance ≤ 90) |
| Substitutions | `playerInMinute` / `playerOutMinute`: dot leaves, the substitute takes the same slot |
| Red card | `redCardMinute`: dot leaves after that minute (team plays with 10), red marker |
| Yellow / injury markers | `yellowCardMinute`, `injuryMinute` (+ events type 10 / 20) |
| Goal / assist | `goalMinutes[]`, `assistMinutes[]` and goal events (`scorerId`, `assistId`) |
| Ratings at full time | `performance` (list with goals/assists/cards) |
| Team blocks and ball up/down the pitch | `minutes[].homeTeamPossession` |
| Teams swap ends | `minutes[].period` 1 → 2 |
| Attack run | chance event (`type 50`, `playerId`, `chanceType`): shooter dot runs to the attacking third; assist dot passes (3 phases per minute: build-up → strike → outcome) |
| Outcome | `type 70` `resultType` 1 = ball to the defending GK, 2 = off target; `type 60` = ball into the goal, "GOLO!" line, score +1 |
| Score, stats | `game.homeTeamScore / awayTeamScore` (final) and goal events (live) |

Animation = CSS transforms/transitions on SVG groups (no per-frame JS, ≈ 23 draw updates, light on CPU). `prefers-reduced-motion`: transitions off and pulse off, default mode Relato.

## 6. Layout

- **Mobile (<600)**: single column, 16 px gutters, sticky tab bar, bottom sheets (native `<dialog>`).
- **Tablet (600–839)**: two columns on Home, Squad pitch + list from 720.
- **Desktop (≥840)**: left rail, content max 1040 px, dialogs centred.

## 7. Components

`Crest`, `Icon`, `Segmented`, `Switch`, `Sheet`, `Skeleton`, `ErrorState`, `EmptyState`, `Notice`, `Toast`, `StatRow`, `Pitch2D`, plus screen-level pieces. Tokens in `src/theme/tokens.css`: colour (bg, surface 1–3, border, text, muted, accent, warn, danger, info, win/draw/loss, pitch, home/away dot), 4-px spacing, radius, type scale (system font stack, tabular numerals), motion durations (0 under reduced motion), safe-area insets.

## 8. Accessibility (WCAG 2.2 AA)

- Contrast: body ≥ 7:1, muted ≥ 4.5:1, accent buttons use dark ink; light variant keeps the same ratios (to be re-measured in the browser).
- Targets ≥ 48 dp (inputs/segments 42–48; tab bar 60).
- Focus ring 3 px, DOM order = visual order, skip link, dialogs trap/restore focus.
- Every control labelled; segmented controls are radio groups in a `fieldset`; switches `role=switch`; icons decorative with text beside them; W/D/L and errors never colour-only.
- The pitch (squad and 2D) is a visual aid with equivalent text: squad list, commentary line and timeline; `aria-pressed` for selection.
- Reduced motion: see §5. Safe areas on header, tab bar, sheets, toast.

## 9. PWA

Hand-written `manifest.webmanifest` (standalone, maskable icon), service worker caching the app shell only; `/api/*` is never cached or intercepted. SVG icons (any + maskable).

## 11. Round 4: player details, special skills, tactic helper, opponent (v0.3)

- **Special skills**: own SVG icon set for ids 1-24 (`components/SkillIcon.tsx`). The outer SHAPE encodes the category (circle = loyalty/roles, diamond = behaviour, square = tactic related, hexagon = physical, shield = goalkeeper, star = gold heart), the glyph the skill, a 3-4 letter code appears in the legend: colour is never the only cue. `<SkillBadges ids max />` is one `role=img` with the names in its `aria-label`. Unknown ids: neutral `?` icon + "Especialidade #n". Texts are the game's own (docs/ux/SKILLS.md), always prefixed "Segundo o jogo"; no numbers of ours; ids 7 (no text) and 8/17/21 (matched by name) are flagged. "Legenda das especialidades" sheet on Squad, Tactics, Market, Opponent.
- **Tokens and rows**: pitch token = shirt number ("-" when 0), skill, up to 3 icons, name (76 x 78 px, 4 per row at 360 px). List row = number, name, position, skill, form + trend arrow (glyph + hidden word; scale 1-5 assumed, 3 = flat), age, status chip, all icons, role chips.
- **Player sheet** (tap anywhere): facts, skills with the game text, Move to, roles (one holder, "Sugerir" is deterministic and explicit: highest skill in the XI with Leader / Intelligent / Freekick-Shooter / Cool), lazy profile (compatibility, value, Diva "Quer o número N", sale status, sacking = information only), season table, shirt-number picker (immediate write to the game, whole profile POSTed), Swap with. Staff-gated answers render a calm locked card.
- **Pitch** (`components/PitchBoard.tsx`): both goals, penalty areas, centre circle; own goal at the bottom ("A tua baliza"), "Baliza do adversário" at the top, "Atacas ↑". The opponent pitch is mirrored. The 2D match view marks both goals and, per half, which way each team attacks (labels swap at half-time).
- **Tactics**: new switch "Jogo sujo (truques)" (`cheat`), win bonus selector from `winMoneyLevels`, sticky "Equipa em campo" strip, helper card (counts of XI players per related skill + the game's sentence, never a prediction), opponent list with skills and the existing marked-player choice.
- **Safe selling**: `transferStatus.success=false` -> "Não vendável agora" + the game's `infoMessage`, button disabled with the reason; price input defaults inside `minSellPrice..maxSellPrice` and is clamped (also on submit); min > max warns "Intervalo inválido, o jogo pode recusar".
- **Opponent screen**: header, head to head from MY point of view (team1/team2 mapped to me), team comparison (bars; only skill, form, value say "better"), line-by-line top-N averages (1/4/4/2 by preferred position, unknown skills ignored) with the factual "A tua linha X está N níveis abaixo da deles", "Procurar no mercado" (`/market?pos=&skill=`), players to watch, expected XI on the mirrored pitch, roster by position with sort, locked cards for lastFive / teamStats.

## 10. Open questions / assumptions (recommendation in brackets)

1. Enumerations unknown: playStyle range (shown 1–7), offence/defence/aggression levels (0–2, numbered), `formationPreperation` list, special-skill ids (shown as numbers), status types. [confirm from original app strings, then fill i18n]
2. `GET bids` shape not captured; parsed tolerantly. [probe once, then type it]
3. Market filter "no limit" defaults assumed: age 15–50, skill 0–99, price 0–2 000 000 000, `position.id` 0 = all. [one read-only call to confirm]
4. `sellPlayer` success shape and minimum price unknown. [probe on a throwaway sale]
5. `newGames` items assumed to be Game objects (`gameId`, `date`, scores); a game is "new" until its report is opened in this app. [verify]
6. `gameLineups` is `{homeLineup:{players[]}, awayLineup:{players[]}}` (not a bare array). `gameFull.*.players[]` carries `lineupPosition` but only the lineups carry the minute fields.
7. PNG icons not generated (no image tooling here); SVG icons provided. [export 192/512 PNG for older Android installability]

## 12. Round 5: navigation shell, player presentation system, chart kit, staff data (v0.4)

Supersedes the tab table of §2 (the old `/tactics` link redirects to `/squad/tactics`). Audit: `docs/ux/AUDIT.md`.

### 12.1 Navigation shell

- **Bottom tabs (phone)**: Início `/`, Plantel `/squad` (opens the last tab used), Jogos `/games`, Mercado `/market` (last tab), Mais `/more`. Active tab = `primaryOf(path)`; everything outside the first four belongs to Mais.
- **Mais hub** (`screens/More.tsx`, registry `domain/nav.ts`): Plantel (Onze, Táticas, Substituições), Adversário, Liga (Classificação, Notícias, Calendário, Marcadores), Taça, Transferências (Mercado, Licitações, Histórico), Escritório (Finanças, Patrocínio, Pessoal), Jovens, Imprensa, Estatísticas (A minha equipa, Liga), Definições, Conta. Cards of unbuilt sections carry the chip "Em breve" and open a placeholder screen that says what it will contain (`Placeholder`): Substituições, Notícias, Taça, Histórico, Finanças, Patrocínio, Jovens, Imprensa. Status `staff` ("Requer pessoal (indisponível)") exists in the registry for future staff-only sections; none uses it today.
- **Section pages** (`SectionLayout`): a strip of real links (`aria-current="page"`), one URL per tab: `/squad`, `/squad/tactics`, `/squad/subs`; `/league`, `/league/fixtures`, `/league/news`, `/league/scorers`; `/market`, `/market/history` (Licitações = `/market#bids`); `/office`, `/office/sponsor`, `/office/staff`; `/stats`, `/stats/league`. The last tab is stored per section (`xi-manager.lastTab.<section>`). Swipe (>= 60 px, mostly horizontal, not started on tables, charts, controls) changes tab (`swipeTarget`).
- **Wide screens (>= 840 px)**: left rail (104 px) with the five tabs plus Adversário, Liga, Estatísticas, Escritório; on Squad, Tactics, Market, Matches and Opponent the content becomes list (left) + sticky detail pane (right, 320-400 px). Mechanism: `Sheet` has a `pane` flag; wide + a detail slot provided by the shell -> the sheet is drawn in the pane (non-modal, focus moves to it, Escape closes); otherwise it is the usual bottom-sheet dialog. Matches: the "i" button of a game row (wide only) shows scoreboard, chances/possession and links in the pane.
- **Header**: team switcher (crest, name, league; opens a sheet with the teams), bell (count of finished games not yet watched; list; "more alerts soon"), account link. **Page bar** (scrolls with the page): title, "Atualizado às HH:MM" (time of the last successful data call of the app) and a refresh button; pull-to-refresh from the top of the page (custom gesture, 90 px). Refresh remounts the screen; if a save bar reports unsaved edits a sheet asks first ("Atualizar e descartar?").

### 12.2 Player presentation system

- **Faces** (`PlayerAvatar`, `domain/face.ts`, `domain/faceCache.ts`): our own SVG, never the game's art. `GET /api/face?player_id=ID` -> `{items:[{type,id,rgb}]}`. Loaded lazily (IntersectionObserver, 120 px margin; immediately where it does not exist), max 4 requests in flight, one request per id, memory + localStorage cache with a 7-day TTL (`xi-manager.face.<id>`), failures remembered for the session only. Shimmer placeholder of the same size (no layout shift). Fallback (call failed, or id 0 = market items): deterministic generated face from a hash of `faceKey` (transfer id / name), with a dashed ring and `data-face="generated"`.

| Part of our drawing | Source | Rule |
|---|---|---|
| skin colour | type 11 `rgb` | as is |
| hair colour | type 12 `rgb` | as is |
| eyebrows | type 13 `rgb` | as is |
| beard / highlight colour | type 14 `rgb` | as is |
| hair style (6: crop, side parting, receding, long, curly, spiky) | type 12 `id` | id mod 6 |
| face shape (3: oval, wide, narrow with chin) | type 11 `id` | id mod 3 |
| beard | type 14 `id` | id mod 3 = 0 |
| mouth (3: smile, neutral, smirk) | type 15 `id` | id mod 3 |
| shirt | team colour | `gameFull.*.color` when known, else a hue from the team id (`teamRgb`) |

  `rgb` is parsed tolerantly ({r,g,b}, [r,g,b], "r,g,b", "#rrggbb"): the BFF answer was documented but not captured, the 196-byte size fits a 5-item array of triples. Verify on the phone that faces are `real`, not `generated`.
- **PlayerCard** (`components/PlayerCard.tsx`) is the only way players are drawn. Variants: `row` (lists: face + position chip, name, role badges C/FK/PK/PM, No., form + arrow, age, skill icons, status chip, big skill number + meter), `tile` (grids, Home), `token` (pitch), `compact` (Tactics strip). With `onClick` it is a button that opens the player sheet; the accessible name of tokens/compact comes from `label` (the visible parts are aria-hidden duplicates), rows use their content. `PlayerToken` is a thin wrapper of the token variant.
- **Position colour language**: GR/GK amber `--pos-gk`, D blue `--pos-d`, M/MF green `--pos-mf`, A/F red `--pos-f`, always with the short text (`PosChip`).
- **Skill meter**: assumes a 1-10 scale (levels seen: 4-8; UNVERIFIED), clamped; the number is always written.
- **TeamChip**: crest (kit colour) + name, opens `/opponent/:id` (not for my own team). Used in the league table, statistics, last five, scorers, game pane.

### 12.3 Editing

- Shirt number and roles: PlayerSheet, round 4 logic (unchanged).
- **Team name**: Conta shows the current name from `GET editTeam` (`nameChangeAllowed`, `nameChangeReason`) and an "Alterar nome" button that is ALWAYS disabled for now with the note "Em verificação" (`updateTeam` is not allow-listed until the owner confirms the cost). The text says whether the game would allow the change or why not.
- **Player renaming: no endpoint is known and nothing is offered** (neither a field nor a button). Finding: `GET playerProfile` carries `nameChange: true` and `nameChangeCost: 5`, so the game seems to have a paid rename (the unit is probably X-Coins); no call was found. If it is ever wired it needs the owner's approval first (cost in X-Coins = not allowed by the principles).

### 12.4 Chart kit (`components/charts.tsx`, own, SVG, no dependency)

`LineChart`, `BarChart` (horizontal or vertical, 1-2 series), `Sparkline`, `StackedBar`. Each chart is one `<figure>`: a title, an `aria-label` with title + description on the picture (the SVG itself is aria-hidden), a legend with numbers when there are several series (never colour only) and a "Ver tabela" toggle (`aria-expanded`) that shows the data as a real table. Colours `--chart-1..4` (separate light values), animated drawing (stroke dash / bar growth) switched off by `prefers-reduced-motion` through `--dur-draw: 0`. Used for: player form line (+ average line), goals/assists per season, squad skill by position, age distribution, opponent line comparison, team statistics, league tables.

### 12.5 Staff-gated data (staff trials active until 2027-01-10; the locked card stays the fallback)

- **Estatísticas > A minha equipa** (`teamStats`): win/draw/loss % (StackedBar), goals per match for/against, formations used (only those with games; table lists them with %), goal types scored/conceded, home/away/total block (`statsStandings`; the `entries` list with English names is not used), favourite and worst opponent as TeamChips. Opponent screen shows the compact version (bar + goals per match).
- **Estatísticas > Liga** (`leagueStats?type=1|2|3`): the game answers `{teams:[{team, managerName, value}]}` for each type and says nothing about what it measures (type 2 is all zeros today). We call them **Quadro 1/2/3** and say so; no invented names. `leaguePlayerStats` (scorers) is `{entries:[], winAmount:0}` now: empty state with a reason; entries are parsed tolerantly (never seen filled).
- **Opponent last five** (`lastFive?team_id`: `{team, games[5]}`): each game has `formation` as a 3-digit number (343 = 3-4-3), `home` (is the listed team at home), scores and teams. The result is DERIVED from the scores seen from the listed team; in the real answer `result` is 2 for the three defeats and 3 for the two draws (win presumably 1), but it is not used. Shows result chips, formation chips, opponent TeamChips, score links to the report, "formação mais usada" and goals for/against in the five.
- **Player form** (`playerForm?player_id`): `formList` is OLDEST FIRST, newest last: verified, the last value (15) equals the player's current `form` in the squad. `averageForm` (14) is drawn as the dashed reference line (it is not the mean of the six values, so it is the game's own average). `trainingSessions` is not shown.
- **Escritório > Pessoal** (`staffList`, `staffProfile?staff_id`, `hireStaff`): one card per staff (Economist -> form/economy data, Analyst -> team and league statistics, Team spy -> opponent last five) with name, state, `validDate` in local time and days left. Not hired: the profile is read; ONLY an option with cost 0 offers "Contratar período gratuito (N dias)" (confirmation sheet; body `{id, name, period}` from `hireBody`, which throws for anything else); paid options are text only ("indisponível no XI Manager, gasta X-Coins"), an option without a cost is never free; no purchase UI and no X-Coin balance anywhere. `staffProfile`'s real shape was not captured: `domain/staff.ts` looks for `prices`/`options`/`periods` with `period|days|duration` and `cost|price|amount|coins` (fixture `staff.json` is INVENTED for the shape).

### 12.6 Visual system, density, performance

Tokens added in `tokens.css`: position colours, chart colours, shadows (`--shadow-1/2`, `--card-glow`), display numerals (`--font-num`, `--fs-display`), `--rail-w`, `--pane-w`, `--row-pad-y`, `--row-min`. Themes: Automático (OS), Claro, Escuro (`html[data-theme]`); density Confortável / Compacto (`html[data-density]`, smaller faces, no meters, tighter cards). Both are set in Definições and applied at start. Market: 30 cards per step ("Carregar mais" shows the next 30, then asks the server for the next page), sticky filters, memoised rows. Contrast >= 4.5:1 kept by token choice (not measured in a browser).

### 12.7 Open questions (recommendation in brackets) [round 5]

1. Real `/api/face` rgb format and whether opponents' faces are served too. [check on the phone: `data-face="real"` in the avatar element]
2. `staffProfile` shape and the exact name of the cost-0 option. [capture once with the lead and replace the invented fixture]
3. What `leagueStats` types 1/2/3 measure. [compare with the table after a few rounds; rename then]
4. Skill scale for the meter (1-10 assumed). [confirm from a full-league roster]
5. Does the BFF allow GET `editTeam`? The Conta card degrades to "Dados indisponíveis" if not. [allow-list the read-only GET]
6. Pull-to-refresh vs. browsers that ignore `overscroll-behavior`. [accept: the refresh button is always there]

## 13. Round 6: the placeholders become screens (v0.5, build 2026-12-29.5)

Supersedes the "Em breve" cards of §12.1: every item of the Mais hub is a real route. Audit: `docs/ux/AUDIT.md`. Strings: `i18n/r6.ts` (pt-PT source, en mirror). Styles: `theme/r6.css` (tokens only). Heavy screens are `React.lazy` chunks: Estatísticas, Histórico, Finanças/Patrocínio, Imprensa.

### 13.1 Substitutions (`/squad/subs`, `screens/Subs.tsx`, `domain/subs.ts`)

- Game id from `GET tactics` (`game.gameId`); `GET substitutions?game_id=` → `{gameId, squad, automaticSubs, subSlighltyInjured [sic], subs[{minute, playerInId, playerOutId, type}]}`. No game → empty state "Sem próximo jogo" and nothing to edit.
- List of planned subs: minute chip, condition chip, out → in as two compact `PlayerCard`s, Edit / Remove. Add/Edit sheet with four native selects (out: XI only; in: bench only; minute 5..90 step 5; condition). Used players are disabled in the lists and validated: out in the XI, in on the bench, different players, no player in two subs, minute multiple of 5. Issues are a `role=alert` list inside the sheet and under the row.
- Conditions: 0 = Sempre (VERIFIED); 1 = "Se estiver a perder", 2 = "Se estiver a perder por mais de 1 golo" are offered but labelled "por confirmar" (+ a note); the server message is shown verbatim if it refuses them.
- Switches `automaticSubs`, `subSlighltyInjured`. Unsaved bar (`SaveBar`); Save POSTs the WHOLE model (`subsBody`: clone, only `subs` sorted by minute and the two flags changed). The server `errorMessage` is shown verbatim in the page (and in a toast).
- Home widget (`HomeSeason`): number of planned subs and the next sponsor date, each hidden when its call fails.

### 13.2 Match report: five tabs (`MatchReport.tsx`, `components/MatchPanels.tsx`, `domain/matchPanels.ts`)

`Relato | 2D | Resultado | Equipas | Estatísticas`. The first three are the replay views (the saved default view is still one of them); Equipas and Estatísticas show the final data like Resultado (no clock, game marked as seen, controls hidden).

- **Equipas**: referee (`game.referee`: name, skill, hardness); man of the match (`game.homeTeamRanks / awayTeamRanks .manOfTheMatch`, model `{name, playerId, positionId}`, or a top-level `manOfTheMatch`; when the API sends none, the best `performance` is shown as "Melhor nota", flagged derived); per side: formation chip (`homeTactics.formation`, else counted from the XI), the XI by line, the substitutes that came on, the unused bench collapsed. Each row is a `PlayerCard` with shirt number, rating and own-SVG marks (goal, assist, yellow, red, injury, on, off) with minute and a text alternative. Tactics report per side as a definition list with the **dirty-tricks flag** as a bordered line ("Jogo sujo: ATIVO / não / sem dados").
- **Estatísticas**: half and full time bars (goals, chances, possession); chances and how they ended (type 50 chances; type 70 `resultType` 1 defended, 2 off target; goals; cards); goal kinds from `goalText` ("Goal: <kind> by [PLAYER]…"); the possession line = running share of the RECORDED minutes with `homeTeamPossession` true (the API lists the flag only for minutes with events, so the line is honest about that). Every chart has the "Ver tabela" alternative.

### 13.3 Escritório (`screens/Office.tsx`, `domain/finance.ts`, `domain/sponsor.ts`)

- **Finanças** (`/office`): balance, funds, reserved; line chart of the end-of-day balance RECONSTRUCTED backwards from `balance` (balance after the newest event = `balance`; the opening balance is printed; the note says the game may list only recent events); bar chart income vs outcome per `transTypeId` (no names exist: "Tipo N · <text of the newest event>"); movements grouped by local day with a native select filter by type; amounts carry +/− and a hidden word.
- **Patrocínio** (`/office/sponsor`): `checkSponsorActivity` → pot (`econ`), maximum, next date in local time with zone name, `role=timer` countdown. The collect button is ALWAYS rendered and disabled: before `nextDate` the reason is "Disponível a partir de <data>"; after it, "ainda não está ligado" while `SPONSOR_WRITE_VERIFIED = false` (`domain/sponsor.ts`). Never shows or plays ads (the ad path is not modelled).

### 13.4 Liga (`screens/LeagueExtra.tsx`, `screens/Stats.tsx`, `components/PositionChart.tsx`)

- **Notícias** (`/league/news`): `leagueLog` entries (type 6 new manager, 7 signing, 8 departure; others as "Notícia") grouped by local day; the game's text with `[TEAM] [USER] [PLAYER]` filled from `data` (teams = `TeamChip`, my own team plain; players bold); signings and departures carry a `PlayerCard` row; `SKILL` / `PRICE` extras as chips (PRICE may be a number or the game's own word: "Sacked", "Quit", "From youth academy").
- **Marcadores**: three tables "Marcadores 1/2/3" (the game does not say what types 1..3 count; no invented name), columns rank, player (position chip), age, team, value (from `models/scoring/Entry`: rank, rankValue, name, age, prefPlayPosition, team); caption + empty state "Ainda sem marcadores".
- **Taça** (`/cup`): `cup` model; empty model = "Sem taça nesta liga"; otherwise chips (season, rounds, teams, one/two legs), dates, current and next round as fixture rows.
- **Posição por ronda** under the table: line chart (`LineChart invert`: 1 at the top) rebuilt from the fixture results (3/1/0 points, goal difference, goals scored, name); calm note when nothing was played.

### 13.5 Transfer history (`/market/history`, `screens/History.tsx`)

Summary (spent, earned, counts with and without a price, best sale, best buy), bar charts per month (moves; money when any price > 0), tabs Entradas / Saídas / Ofertas diretas; rows are `PlayerCard` rows paged by 30. The game gives NO other club in either list, so "from/to team" is not shown (said on the screen). Direct bids/offers come from `GET bids` (`directBidsList`, `directOffersList`) and are read only.

### 13.6 Youth (`/youth`, `screens/Youth.tsx`, `domain/youth.ts`)

- Investment: seven levels as radios with the cost of each, talent type as a segmented control, note "Cobrado pelo jogo mais tarde; período desconhecido."; `SaveBar` POSTs `saveYouthAcademy` = the whole youth model with `investmentId` / `talentTypeId` changed.
- Youths waiting: `PlayerCard` row with deadline and "Promover"; the confirmation sheet shows the face, skill, special skills, cost 30 000, deadline, squad N → N+1 and funds; the button is off with a reason when funds < 30 000 or when a squad limit (`SQUAD_LIMIT`, none known) would be exceeded. `promoteYouth` body = the bare integer.

### 13.7 Notifications and press

- **Bell** (`components/BellPanel.tsx`): badge = unseen games + sum of `teamMenuItems.notifications.entries` (> 0, excluding -1 and 0). Sheet: finished games, then a segmented control over the groups 500 Plantel, 700 Imprensa, 310 Mercado, 1400 (not identified) with their counts; each list is `teamLog?group=` as plain text with placeholders filled; other counts are listed by type. "Marcar como lido" exists only when `READ_NOTIFICATIONS_VERIFIED` (feed.ts) is true.
- **Imprensa** (`/press`): list + article sheet with comments, READ ONLY. Content is text only (`<br>` → paragraphs, tags dropped, long runs of one character collapsed). The composer is rendered disabled with "Escrever artigos (bónus de 250 000 se tiver 250+ caracteres): em breve"; constants `PRESS_WRITE_VERIFIED`, `PRESS_COMMENT_VERIFIED`, `KUDOS_VERIFIED` (domain/press.ts) are false.

### 13.8 Mais

No "Em breve" left. "Fora do âmbito" (cards without a link): Apostas (não planeado), Chat (não disponível), Loja X-Coins (nunca). "O que falta" (`/more/todo`, `domain/todo.ts`) lists planned items, items waiting for verification/approval and items out of scope, each with the reason.

### 13.9 Open questions [recommendation]

1. Do conditions 1 and 2 of a substitution exist in the API as `type` 1 and 2? [lead verifies with one throwaway sub, then drop the "por confirmar" label]
2. Is there a limit of planned substitutions or of squad size? [none known; the server decides and its message shows]
3. Where does the real response carry the man of the match and the referee? [parser looks at `game.*TeamRanks.manOfTheMatch`, a top-level `manOfTheMatch` and `game.referee`; check one real `gameFull` and simplify]
4. What do `leaguePlayerStats` types 1..3 and `transTypeId` values mean? [name them after comparing with a filled season]
5. Is `teamMenuItems` allow-listed in the BFF for GET? [it is used for the bell counts; without it the bell falls back to unseen games only]

## 14. Round 6b: natural movement in the 2D view (v0.6, build 2026-12-29.6)

Owner feedback: during attacks the dots only moved forward and back in rows. The 2D view now has two movement modes, chosen under the pitch: **Movimento: Natural | Simples** (`xi-manager.pitchMotion`; default Natural, but Simples when `prefers-reduced-motion` or a low-end device, see §5). **Simples is the previous behaviour, byte for byte** (`domain/pitch.ts`, `components/Pitch2D.tsx` are untouched apart from three `export`s). The label *"Visualização esquemática a partir dos eventos do jogo"* stays: the API still has NO coordinates, so everything below is GENERATED from real fields and never adds a fact.

Files: `domain/pitchMotion.ts` (pure engine, memoised per report), `components/Pitch2DNatural.tsx` (one rAF loop, `style.transform` only), `domain/pitchPrefs.ts`, `domain/pitchText.ts` (the two settings strings), `theme/pitchmotion.css`.

### 14.1 Data -> movement

| Real field | What it drives |
|---|---|
| Lineups: `lineupPosition` (GK/D/MF/F), shirt number, `playerIn/OutMinute`, `redCardMinute` | one individual home slot per player (lane x line): full-backs / wingers wide, centre-backs / centrals narrow, per-player stagger (+-2.5 m x, +-1.5 m y) and a slow per-minute wander; a substitute takes the slot of the player he replaces; a red card leaves ten and the lines re-spread |
| `minutes[].homeTeamPossession` (+ game `FulltimePossession` as a weak prior) | smoothed possession share (EMA over the recorded flags, interpolated between minutes, never snaps) -> block height AND width: attacking team stretches wide and pushes up unevenly (defensive line holds, full-backs overlap, strikers stay up), defending team compresses narrow and drops |
| Possession flag of each minute (seeded draw by share when a minute has no flag) | who has the ball: a chain of carry / pass legs between teammates; a change of possession is a short loose-ball pass to the nearest opponent |
| Ball position (derived) | defending team shifts sideways towards the ball side and drops or steps up with it; the nearest defender presses the carrier; the last defender is the offside line (forwards hold it, a faint dashed line shows it) |
| Chance (type 50 `playerId`) / goal (type 60 `scorerId`, `assistId`) | 2-5 build-up passes (GK/D -> MF -> winger -> assist provider -> shooter) that END at the real assist provider and the real shooter, then the shot. A generated passer is used only when the event has no `assistId`, and is never labelled |
| Result (type 70 `resultType` 1 / 2, goal) | 1 = the shot ends at the defending GK, who keeps the ball; 2 = wide of the post, then a goal kick; goal = into the net, scorer celebrates, the other team restarts from the centre; chance with no result = the shooter keeps the ball (nothing invented) |
| Cards (type 10), injuries (type 20) | marker as before; the offender / injured player stands still for a minute, the referee runs to the offender, a physio dot runs on from the touchline to the injured player |
| `period` | teams swap ends at half-time: the one deliberate cut, hidden by a 350 ms fade |
| Players in the current chance | ring + surname label; ring on the ball carrier, faint line for the last pass (fades in 1.4 s), optional ball trail |

### 14.2 Time model and constants

One match minute = 1 s at 1x (250 ms at 4x). The window of report minute m is [m, m+1): its chance is released at m + 0.15, the build-up happens in the 2-5 s BEFORE (it may start in the previous minutes), the outcome lands at about m + 0.5, the restart ends at about m + 1. Paused / scrubbed / Instant show the END of the minute; pausing mid-minute freezes where it is. Everything is a pure function of the playhead time: no per-frame randomness, scrubbing backwards is exact (seeds: gameId, minute, side, player / index).

| Constant | Value |
|---|---|
| Waypoint grid | every 0.25 match minutes, precomputed once, sampled with cubic Hermite |
| Waypoint step cap | 5.8 m/s, so the curve peaks at 8.7 m/s (< `RUN_MAX` = 9, asserted by a test) |
| Pass duration | 0.45 s + 0.02 s/m, clamped 0.5 - 1.2 s; hold before a pass 0.14 - 0.46 s |
| Shot | 0.35 s; goal rest 0.15 s; restart to the centre >= 0.5 s |
| Minimum distance (soft collision) | 7.2 m same team, 5.6 m opponents |
| Idle jitter | <= 0.22 m, only while a player is standing |
| Substitution / red card | the leaving dot jogs towards the touchline for 3 s and fades; the substitute fades in from the touchline |
| Ball | sits 3.6 m in front of the carrier (does not hide the shirt number) |

### 14.3 Settings, accessibility, performance

- Under the pitch: radio group **Movimento: Natural | Simples** (saved) and, in Natural, the switch **Rastos da bola** (saved). Both are plain controls, 44 px high, labelled; the hint is in "Mais sobre a vista".
- `prefers-reduced-motion`: default Simples; if the owner picks Natural anyway the picture is static (one frame per minute, no rAF, no pass line or trail). The commentary line and the timeline stay the equivalent text.
- Performance: React renders the SVG once (22 dots + substitutes, ball, referee, physio, lines); a single rAF loop writes `style.transform` / `display` only, and stops when paused. The engine runs once per report (about 380 steps x 22 players).

### 14.4 Known limits and open questions [recommendation]

1. The shape is a heuristic: no real formation names or tactics (`longball`, `pressure`, `playStyle`) are used yet. [map them to the pass choice and the line height if the owner wants it]
2. `homeTeamPossession` exists only for the minutes with a record; the rest is a seeded draw weighted by the share, so quiet minutes are plausible, not true.
3. Two chances in consecutive minutes compress the second build-up (it may be a single pass).
4. The half-time cut is a fade, not a walk across the pitch (it would need 10 s of timeline).
5. Phone check list: the 4-goal game 20000002 (build-up ends at the right scorer and assist, celebration, restart) and the 0-0 game 24344204 (quiet circulation, no event choreography, block moves with possession).

## 15. Round 8: faces v2, face gallery, face editor (v0.7, build 2026-12-29.7)

Owner feedback: "I cannot change the player's face, or I don't know where it is: I tapped the player and it does not let me. The faces look a bit childish." Supersedes the face mapping table of §12.2 (that table read the item types WRONG: type 14 is EYEBROWS, not a beard, and the art was picked by `id mod n`). Files: `domain/face.ts` (spec, id tables, ageing), `components/FaceArt.tsx` (renderer), `components/PlayerAvatar.tsx`, `domain/faceCache.ts` (+ `invalidateFace`), `domain/faceEditor.ts` + `domain/facePalette.ts` (editor logic), `components/FaceEditor.tsx`, `screens/FaceGallery.tsx`, `theme/faces.css`, strings `i18n/r8.ts`.

### 15.1 Data: the real item types

`GET /api/face?player_id=ID` -> `{items:[{type,id,rgb|null}]}` (cached, ~200 B). 11 = face / skin (1 shape, colour = skin), 12 = hair (style + colour), 13 = eyes (2 styles, colour = iris), 14 = EYEBROWS (8 styles, colour), 15 = mouth (1 style), 16 = facial hair (10 options, 0 = none), 17 = accessories (60 free, 0 = none; 61 paid). A descriptor only lists what the player has (usually 11-15): a missing 16 / 17 = none; a missing 12 = bald, 13 = eyes 52, 14 = eyebrows 54, 15 = mouth 56. The stored spec carries `schema: 2`; a cached v1 spec (7-day cache) is dropped on read.

| Type | Real id -> our art |
|---|---|
| 11 skin | one face shape; colour = `rgb` as is |
| 12 hair | 0 bald (scalp highlight, hair only at the sides) · 50 short crop · 51 side parting · 75 textured quiff · 76 slicked back · 77 medium swept (covers ears) · 78 receding hairline · 94 short curls · 95 spiky crop · 96 long, shoulder length · 97 buzz cut |
| 13 eyes | 52 almond, open · 53 narrow, heavier lid; colour = iris (darkened 20 %) |
| 14 eyebrows | 54 thin, slight curve · 55 medium, soft arch · 69 thick, straight · 70 thick, arched · 90 angled, stern · 91 thin, high arch · 92 bushy · 93 light and long |
| 15 mouth | 56 neutral (the only style) |
| 16 facial hair | 0 none · 58 light stubble · 59 moustache · 68 goatee + moustache · 71 chin strap · 72 short beard · 73 full beard · 74 long beard · 98 moustache + soul patch · 99 heavy stubble |
| 17 accessory | 0 none · 60 glasses (any other non-zero id draws the same glasses) |

An id the game may add later maps deterministically onto one of ours (`resolveStyle`), never by `mod` for the known ids. Where the exact look of an id could not be seen in the game, the art above is OUR reading of the id (the names are ours; the owner judges them in the gallery).

### 15.2 Renderer v2 (`FaceArt`)

Own SVG, flat vector, `viewBox 6 4 52 52` inside a round frame: long face (about 1.4 : 1) with jaw and chin shading, neck with a shadow under the jaw, ears, shoulders and a collar in the team (kit) colour, nose with a soft side shadow and nostrils, small eyes (sclera, iris, pupil, lid line, no cartoon eyes), thin natural eyebrows, a neutral mouth with a faint lower lip, hair in 3 tones (colour from the real rgb, a highlight, a shadow; a soft hairline shadow on the forehead clipped to the head), facial hair as stubble / moustache / beards with the lips drawn on top, glasses. No filters: only linear gradients (skin, neck, kit) and clip paths.

- **Ageing** (`ageLook(age)`): < 33 nothing; 33-37 grey temples (0.7), grey mix 0.08-0.17, faint lines (forehead, nasolabial), brows +0.1; >= 38 temples 1, grey mix 0.32 + 0.06 per year (max 0.7), clear lines (second forehead line, crow's feet, eye bags), brows +0.3. Beards grey 1.4 x faster than hair. Age comes from `Player.age` through `PlayerCard` / `PlayerSheet` (`PlayerAvatar age`).
- **Sizes** 32, 44, 64, 96, 160 px. **<= 44 px = lite** (flat fills, no gradients / highlights / lines / eye detail, thicker brow and mouth strokes, about 40 % of the elements); **>= 45 px = full**. `data-detail="lite|full"` on the svg.
- **Memoised per descriptor**: `faceKey(spec, kit, size, age)` (colours, ids, kit, detail level, grey, lines); the markup only depends on it and gradient / clip ids derive from it, so two avatars of the same player share identical defs. Avatars re-read the descriptor when `invalidateFace(id)` runs (`useSyncExternalStore` on a per-player version).
- **Generated fallback** (`data-face="generated"`, dashed ring): no descriptor, failed call or id 0 (market). It uses the same renderer with REAL style ids picked by a hash (about 1 in 12 bald, 30 % facial hair, 1 in 14 glasses).
- Hooks for review and tests: `data-hair`, `data-brow`, `data-eyes`, `data-mouth`, `data-facial`, `data-acc`, `data-grey`, `data-lines` on the svg.

### 15.3 Face gallery (`/settings/faces`, link in Definições)

Permanent design-review tool, no network. Controls: background Dark | Light (redefines the surface tokens inside the gallery only, independent of the OS theme) and age 22 | 35 | 40. Blocks: sizes (32, 44, 64, 96, 160), hair (bald + 10 styles x black / brown / blond at 64 px), 8 eyebrows, beards (none + 9), 2 eyes (44, 96, 160), accessory (none + glasses) - the last four at 3 sizes - and **24 players of the mock squad** (sample descriptors from `sampleFace(playerId)` with the REAL ages of the squad; "Baralhar" reshuffles with a seed). Each cell is a `figure` with a text alternative, the art itself is decorative.

### 15.4 Face editor (free items only)

Entry: PlayerSheet of a player of the ACTIVE team (the sheet that edits my players, i.e. with `onShirtSaved`; `faceEditable` overrides): button **Editar cara** beside the 96 px face. Opponents, market items and every read-only sheet never show it.

- **Server** (same origin, already built and tested by the lead): `GET /api/face/options?player_id=ID` -> `{playerId, items:[{type,id,colorId,rgb}], groups:[{type,name,items:[{id,cost,unlocked}]}], colors:[{id,r,g,b}]}`; `POST /api/face/save {playerId, items:[{type,id,colorId?}]}` (1..7 entries) -> the game's `{success, errorMessage?, resultObjects}`; 403 for any option with cost != 0, 400 for unknown options.
- **Sheet** (modal bottom sheet, title "Editar cara de NOME"): live preview (160 px, v2 renderer, the player's age and kit) + chip **Só opções gratuitas** (+ "Alterações por guardar"), tabs **Cabelo · Sobrancelhas · Olhos · Barba · Acessório · Cor da pele** (`role=tablist`; a tab exists when the server lists its group; skin always), a horizontal strip of option previews (64 px, drawn with OUR art from the ids, `aria-pressed`, the current one marked; "Careca", "Sem barba", "Sem acessório" for id 0), colour swatches (44 px targets, `aria-pressed`) from the 71-colour palette, **Repor**, **Guardar cara** (sticky footer) with the note "Guardar grava já no jogo e não custa nada."
- **Palette per feature** (`facePalette.ts`): skin = only tones within RGB distance 85 of our six skin tones or of the current colour (at least the 12 closest), light to dark; hair / brows / beard = natural colours first (black, greys, browns, blondes, red-browns: hue 0-50 with saturation <= 0.85, or saturation < 0.18), dark to light, then fantasy colours by hue; eyes = natural eye colours (browns, greys, muted blue / green) then the rest.
- **Free only, three guards**: (1) the strip never lists an option with `cost > 0` (hidden, counted in "N opções pagas não aparecem aqui") and never the accessory 61, whatever the server says; a free but `unlocked=false` option is shown disabled with "bloqueada" and the reason; (2) `buildSaveBody` refuses anything not listed free and unlocked, 17 / 61 and colours outside the palette; (3) the server answers 403. No name editing anywhere (it costs real money).
- **Save body**: only the changed features, in tab order, e.g. `{playerId, items:[{type:12,id:97,colorId:18},{type:17,id:60}]}`. A colour-only change sends the current style id with the new `colorId`; a new beard without a colour of its own takes the colour of the (new) hair (like the preview); removing it sends `{type:16,id:0}`; the accessory never has a colour.
- **States**: loading (skeleton), options error (message verbatim + "Tentar de novo"), saving (button "A guardar…"), game refusal (`success:false` -> its `errorMessage` verbatim in a `role=alert` inside the sheet, which stays open), HTTP error (server `error` text verbatim), success (toast "Cara guardada no jogo.", sheet closes). After a success `invalidateFace(playerId)` drops the memory / localStorage descriptor, bumps the version (every avatar of the player redraws) and `loadFace` fetches the new one.
- With `VITE_MOCK=1` the editor talks to an in-memory mock (real ids, 71 invented colours, accessory 61 paid) so it can be tried without the server.

### 15.5 Open questions [recommendation]

1. Do the real `groups` list 0 (bald / no beard / no accessory) as an option? [we show exactly what the server lists; if 0 is missing the strip simply has no "none" tile - check on the phone]
2. Is `colorId` required when only the style changes? [we always send the current colour for 11-14 and 16 (not for 16 / id 0); remove if the game rejects it]
3. Does the eyes colour (type 13 `rgb`) really mean the iris colour? [the sample 166,150,140 is grey-brown: plausible; compare with a player on the phone]
4. Which of our readings of the style ids is wrong (e.g. 78 vs 94)? [judge in the gallery, then swap the entries in `HAIR` of `FaceArt.tsx`; the id table does not change]

## 16. Round 6d: 2D calm-down and smoothness, plus the verified writes (v0.8, build 2026-12-29.9)

Owner feedback after watching real games on the phone: "a constant passing line is odd; the defensive (offside) line is interesting" and "in Natural mode it sometimes looks like frames / steps, sometimes natural; it seems to block". Brief: `docs/ux/BRIEF9.md`. Strings of the 2D controls: `domain/pitchText.ts`; of the rest: `i18n/r9.ts`; styles: `theme/pitchmotion.css`, `theme/r9.css`.

### 16.1 Evaluation of the pass lines (honest)

- **What cluttered.** In Natural every pass of the generated quiet circulation drew a white dashed line (about one pass per 0.6-1 s of timeline, fade 1.4 timeline units). At 4x that is a new line every 150-300 ms replacing the previous one: a strobing stroke that crosses the pitch all the time, hides dots and the ball, and gives the eye something to chase instead of the play. It also **says something we do not know**: only the last pass of a chance chain ends at the REAL assist provider and the REAL shooter of the report; every other pass is generated by us (the API has no coordinates and no passes). A line suggests data that is not there.
- **What changed.** New setting under the pitch (Natural only): **Linhas de passe: Nunca | Só nos lances | Sempre**, saved as `xi-manager.pitchPasses`, default **Só nos lances**. "Só nos lances" draws ONE line, for the last pass of a chance / shot / goal build-up (assist -> shooter; `EvPlan.keyLeg`), at full strength while the ball travels and fading out in about **0.8 s of real time** after it arrives (`fade = 800 / tickMs` timeline units, so 4x gets 3.2 units, not 0.2). Never during quiet circulation. "Sempre" is the previous behaviour (byte for byte, `sampleFrame` default). The offside line (thin, dashed, 45 % white) and the carrier ring stay; both now glide instead of snapping (see 16.2 #5). Reduced motion: no pass line at all, as before.
- **Why.** The line is worth its ink only when it marks a real, rare, meaningful event. Quiet play is shown by the dots and the ball; the offside line is the one steady tactical cue (it follows possession and the last defender), so it is kept.

### 16.2 Why Natural stuttered: causes found in the code, ranked, and what was done

1. **Two clocks that drifted apart (main cause: stop-and-go).** `MatchReport` stepped the report minute with `setInterval` (and re-rendered the whole screen at every step) while `Pitch2DNatural` ran its own `performance.now()` anchor and clamped its time to `[minute, minute + 1]`. The anchor started a render late and the interval keeps drifting, so at every minute change the 2D time was pushed forward to the new minute (a small jump), and any late timer or long React render made the 2D time hit `minute + 1` and **wait there** (the "block"), then jump when the minute finally changed. **Fix:** ONE accumulated game clock (`domain/replayClock.ts`, `ReplayClock`), advanced by the requestAnimationFrame loop. Each frame adds `min(dt, 50 ms) / tickMs` match minutes, so a long frame (GC, a slow device, a returning tab) never makes the match jump; a hidden tab is told to forget the gap (`visibilitychange` -> `pause()`), so the match does not run on in the background. The 2D view reads the float playhead from the clock; the screen state only gets the integer minute (`state/useReplayClock.ts`), published when it changes (about 4 / s at 4x, 1 / s at 1x), never per frame.
2. **Heavy synchronous work on the render path.** `buildMotion` (waypoints for 22 players every 0.25 minute over ~95 minutes, ~380 steps with collision relaxation, plus the ball plan) ran inside `useMemo` during the first render of the 2D view, i.e. exactly when autoplay starts: one long task, then the first seconds of the animation were behind. **Fix:** the build is a generator (`makeGen`) driven in **idle slices of about 6 ms** (`prepareMotion`, `requestIdleCallback` or a timer between slices), started as soon as Natural is wanted, **even while the commentary is on screen**; `Pitch2DNatural` no longer builds anything (it requires a prebuilt `motion`) and shows a placeholder of the same shape ("A preparar a vista 2D…", `aria-busy`) until it is ready. The clock does not run while the plan is being prepared. `buildMotion` (one go, same generator) stays for tests and scripts. Result is identical: the sliced and the one-go build give the same positions (tested).
3. **A React render of the whole report every minute that re-created ~250 SVG nodes and ~180 ref callbacks.** The dots `.map` was inline, so each new minute re-ran the reconciliation of 22 dots with fresh `ref` closures (React detaches and re-attaches every one). **Fix:** the moving scene is a memoised element (`useMemo(<Scene/>)`) with stable ref callbacks; a minute change only updates the `aria-label` of the `<svg>`. A test counts renders: 120 frames cause **zero** extra renders of the pitch, and the screen re-renders about 8 times for 2 s at 4x (once per minute).
4. **Per-frame DOM writes without change detection.** Every frame rewrote `display`, `transform` and `opacity` of 22 dots and the pass line attributes. **Fix:** a value is written only when it changed (transform string per dot, opacity, display, pass-line endpoints, offside transform). Only `transform` and `opacity` are used on moving nodes.
5. **Visual steps that were not frame drops.** The carrier ring jumped from the passer to the receiver in one frame, and the offside line jumped whenever another player became the last defender. **Fix:** `JumpSmoother`: the ring and the line follow their target rigidly (no delay on normal movement) and every jump larger than the speed limit (`RUN_MAX * dt / tickMs` + 0.3 m) becomes a glide with a 90 ms decay; paused / scrubbed / half-time resets it. The half-time swap is still the one deliberate cut, hidden by the 350 ms fade.
6. **Celebration ring animated `r`** (an SVG geometry property, layout on every frame for 1.8 s). **Fix (Natural only):** `transform: scale` + `opacity` (`natpulse`, `transform-box: fill-box`), none under reduced motion. The Simples view keeps its old CSS.
7. **Checked and already fine (no change needed):** (c) CSS `transition` on rAF-driven nodes: `.pitch2d.natural .dot/.ball/.ref/.physio/.carrier { transition: none }` has higher specificity than the Simples rule, so there is no conflict; `will-change: transform` is on the dots; (e) the pass line, the trail and the offside line are single reused nodes (nothing is created or removed per frame); (f) no `filter` / `box-shadow` on moving dots (the shadow is a second `circle`), `.pitchwrap` already has `contain: layout paint`; (g) **no layout read** (`getBoundingClientRect`, `offsetWidth`...) in the loop. The ball trail (opt-in) allocates 12 points per frame: acceptable, off by default.

No number in this list was measured on a device (no shell here): the owner's check is the overlay below.

### 16.3 "Mostrar desempenho" (hidden overlay)

Switch under the pitch in Natural (default off, saved `xi-manager.pitchPerf`). A small monospace strip over the bottom of the pitch, text only, `role=group`, updated twice a second and nothing else (no network, no logging): **FPS** over the last second, the **worst frame** of the last second (ms between two animation frames), **slow frames** (> 34 ms, i.e. two missed frames) as `N de M` since the switch was turned on, and **desenho** = the worst time our own drawing took in the last second. Reading it: long frames with a small `desenho` mean the cost is painting / the GPU or another task, not our code; a clean overlay with a stuttering picture means perception (for example a team's shape changing at a minute boundary), not frame drops. Gaps over 1 s (pause, hidden tab) are not counted as frames.

### 16.4 "O que falta" quick wins (verified on the real game, docs/API_NOTES.md 2i)

| Feature | Where | Real call and body |
|---|---|---|
| Collect sponsor money | Escritório > Patrocínio (`SPONSOR_WRITE_VERIFIED = true`) | `POST sponsorActivity` with the `checkSponsorActivity` model **as received**, when `nextDate` has passed **or** the pot is > 0. Success: "Patrocínio recolhido: N", the sponsor card and the economy (funds row) are loaded again. Too early: `success:false`, `infoMessage "Next activity [DATE]"`, `resultObjects.DATE` -> "Ainda não: … a partir de <data local>". Any other text: verbatim, `role=alert`. Shows `maxEcon` and `gotStaff` ("Economista ativo"), and says the Economist raises the limit; it never says that waiting gives more. |
| Mark alerts as read | Sino (`READ_NOTIFICATIONS_VERIFIED = true`) | `POST readNotifications` with the **bare integer** group id (500, 310, 700, 1400). Disabled with a reason when the group has nothing unread; the answer is shown inside the sheet (the dialog is above the toast); the bell counts are read again. |
| Training camp | Plantel > Treino (`/squad/training`, 4th tab) | `POST trainPlayer` with a **JSON array** of playerIds, 1-18 own players, e.g. `[16762508]`. Shows `squad.trainingCost` per player, the total, the funds, the funds after; the checkboxes of further players are off when the funds (or 18) would be exceeded, with the reason written; a confirmation sheet; answer `{success, resultObjects:{boostDate}}` -> "A forma sobe a <data local>" + chip "Treino encomendado" until then (kept per team in `xi-manager.training.<teamId>`). `squad.trainingDuration` (20) is shown as information, unit not given by the game. A refusal is shown verbatim inside the sheet, which stays open. |
| Team editor | Definições > Conta ("A minha equipa") | `GET editTeam`, `POST updateTeam {name, arena, fanclub}` (all three, always, trimmed). Arena and fan club apply at once; a **new name** opens a confirmation sheet that explains it is a request to the league admin (not the owner in a public league), then shows "Pedido enviado" plus the game's own sentence verbatim; while `nameChangeAllowed` is false the name field is off and the game's reason is written. Empty fields are not sent. No shield / kit editing (it may cost X-Coins). |
| Admin inbox | Definições > Conta, only when `GET leagueAdmin?page_index=0` returns `teamNameApplications` | one row per application (team: current -> new name) with **Aprovar** / **Rejeitar**: `POST answerTeamNameChange` with the application object **exactly as received** plus `accepted: true | false`. Hidden when the call fails or has no such list. Field names other than `newTeamName`, `accepted`, `id` were not captured: the current name / team are looked up tolerantly (`oldTeamName`, `currentTeamName`, `team.name`, `teamName`). |

"O que falta" no longer lists substitution conditions, sponsor collect, mark as read, the training camp and the team editor basics. It keeps: shield and kit editing (may cost X-Coins), press write / comment / kudos, direct offers, paid staff, renaming players, betting, chat, X-Coin shop; and adds "Painel da época, analisador do plantel, melhor onze sugerido, histórico local e exportação CSV: próxima ronda".

### 16.5 Accessibility notes

- Training checkboxes are 28 px inside a 48 dp label target; each has the name "Selecionar <jogador>"; a disabled box points (`aria-describedby`) at the written reason; the running total is `aria-live=polite`.
- Every refusal text of the game sits in a `role=alert` block inside the screen or the sheet that caused it; success lines are `role=status`.
- The pass-line setting is a radio group (3 options, 44 px); "Mostrar desempenho" is a `role=switch` with its hint. The overlay is text, not colour only.
- The 2D placeholder keeps the pitch's aspect ratio (no layout shift) and is `role=status aria-busy`.

### 16.6 Open questions [recommendation]

1. Real numbers on the Pixel 9: FPS and "lentos" in the 4-goal game 20000002 at 4x and 1x. [owner reads the overlay; if "lentos" stays > 1 % with a small "desenho", look at painting: a static layer for the grass and a transform-only layer for the dots]
2. Is the key-pass line enough, or should the shot itself (ball to goal) also be marked? [wait for the owner's reading; the ball and the ring already show it]
3. Does `readNotifications` also change the per-entry `read` flag of `teamLog`? [the list is read again after the call; if not, hide the "Novo" chip locally]
4. Exact field names of `teamNameApplications` items beyond `newTeamName`, `accepted`, `id`. [capture one real item and drop the tolerant lookup]

## 17. Round 6e: verified press writes, tactics reports, evaluation, and the opt-in paid features (v0.9, build 2026-12-29.10)

Brief: `docs/ux/BRIEF10.md` (+ addendum: the paid switch lives in the app). Strings: `i18n/r10.ts` (every key starts with `x_`); styles: `theme/r10.css`. API bodies: docs/API_NOTES.md §2i-2k.

### 17.1 Wallet and the paid-features switch (Definições > Conta)

- `components/WalletCard.tsx` shows `X-Coins: N`, the game money and `Funções pagas: desligadas | ligadas (limite diário N)`, plus spent today and what is left. Data: `GET /api/wallet` through one shared store (`state/wallet.ts`: `useWallet`, `refreshWallet`); it is refreshed after every paid action and every time the spend sheet opens. Information only: no buy button, no link to a store, one line says so.
- Switch "Funções pagas (X-Coins)" (`role=switch`). OFF by default. Turning it ON opens a sheet with the plain warning ("As X-Coins da tua conta podem ter valor em dinheiro real. Cada gasto pede sempre a confirmação do preço exato. Comprar X-Coins não é possível nesta app."), the daily-cap input (default 20, 1..200, invalid = button off) and ONE button "Ativar funções pagas" -> `POST /api/paid/settings {enabled:true, acknowledge:"X-COINS-CAN-HAVE-REAL-MONEY-VALUE", dailyCap}`. Turning it OFF is immediate: `{enabled:false}`. When the wallet says `paidForcedByServer` the switch is replaced by a note (read only).
- Everything paid stays hidden or disabled while the switch is off; each place says so in one line ("As funções pagas estão desligadas. O dono liga-as em Conta, na carteira."). Nothing ever spends by itself.

### 17.2 "Confirmar gasto" (`components/SpendSheet.tsx`), the only door to an X-Coin spend

What it buys (one sentence), exact price, balance `antes -> depois`, daily cap left (`N de M`), a single `Gastar N X-Coins` button; Cancel comes first in the DOM and holds the initial focus; no checkbox. The button stays off, with a written reason, when the switch is off, the balance is unknown or too small, or the cap would be passed (`domain/paid.ts: spendPlan`). The caller's `onSpend(price)` makes the request with `X-Confirm-Spend: <price>`. **428**: the sheet reads `price` from the answer, shows "O preço mudou: agora são N X-Coins. Confirma outra vez." and waits (it never re-sends by itself). **403 / 429 / anything else**: the server text, verbatim, in a `role=alert` inside the sheet. Success: wallet refreshed, toast "Gastaste N X-Coins.".

### 17.3 Paid flows

- **Mudar o nome (PlayerSheet, own players only)**: `components/RenamePlayer.tsx`. Only when `playerProfile.nameChange` is true and `nameChangeCost` is a small positive integer (5 seen); name 2-40 letters (`validName`). `POST /api/paid/changePlayerName {playerId, name}` + header. The sheet title shows the new name at once; the list after a refresh.
- **Escudo e equipamento (Escritório > Identidade, `/office/identity`)**: `screens/Identity.tsx`, `domain/canvas.ts`, `components/CrestArt.tsx`. Type 1 = shield, 2 = kit (3 answers like 2 and is not offered). Parts = the game's groups mapped to preview roles by name, then by order (shield: forma, padrão, símbolo, fita; kit: camisola, padrão, calções, padrão). Per part: option tiles (our own thumbnail, `aria-pressed`, name `Opção N: gratuita | já desbloqueada, grátis | N X-Coins`) and colour swatches = `group.colorIds` ONLY. Free = cost 0 or `unlocked:true`. A paid tile (cost > 0, locked) carries a coin badge and the price; it is disabled while paid features are off (with the reason in its name) and chosen normally when they are on. Total = sum of the prices of options NEWLY unlocked by this save (the server computes the same); with total > 0 the button reads "Guardar e gastar N X-Coins" and opens the spend sheet; `POST /api/canvas/save {type, items:[{type,id,colorId?}]}` carries `X-Confirm-Spend: <total>`; with total 0 no header is sent. Our own art: 8 shield shapes, 8 patterns, 15 symbols, 9 ribbons, a shirt and shorts silhouette with the same patterns; the n-th option of a part is drawn with the n-th variant of ours (the game's art is never used; the label "Desenho nosso" and a note say the preview is XI Manager's reading).

### 17.4 Imprensa: writing (verified)

Composer enabled (`PRESS_WRITE_VERIFIED`, `PRESS_COMMENT_VERIFIED`, `KUDOS_VERIFIED` = true). Title <= 120, text <= 4000, comment <= 500, each with a counter; "N/250 caracteres para o bónus" turns into "chega para o bónus" at 250 (trimmed text, the text that is sent); "Próximo bónus possível a partir de <data local>" from `pressList.bonusStatus.resultObjects.DATE`. EVERY send (article, comment, kudos) first opens a sheet "Publicar na imprensa" with the warning **"Isto fica visível para a liga."**, a preview, Cancel first and one send button. Bodies: `{title, content}` (trimmed), `{pressId, text}`, kudos `POST kudos?press_id=ID` with the bare id. Success of an article shows the credited amount from `resultObjects.econ` (e.g. 200 000). The BFF allows 1 article, 10 comments, 20 kudos a day and answers 429 with a message, shown verbatim inside the sheet (which stays open, nothing lost).

### 17.5 Relatório táctico do adversário (Opponent > últimas 5; 35 000 game money, not X-Coins)

Each of the opponent's last five games has "Comprar relatório táctico (35 000)" -> sheet with price and funds `antes -> depois` (off with a reason when funds are short) -> `POST buyTacticsReport` with the bare game id. A bought game shows the chip "Comprado" and a toggle "Ver táticas": a real table, one row per tactic (formation, play style, aggression, offence, defence, pressure, long ball, offside trap, dirty tricks), both teams side by side; numbers are shown as "nível N" (the game does not name the levels), switches as "✓ Sim / – Não" (never colour only), missing values as "sem dados". Summary over the bought games, from the listed team's own side only: "Formação mais usada: 3-4-3 (3 de 4)", "Usa pressão em 3 de 5"... Facts only, no advice on what wins. `LastFiveGame.reports` is read from `lastFive.games[].tacticsReport` (tolerant: purchase answer shape, gameFull shape, or a bare report taken as the listed team's); SkillBadges are not used because no tactic-to-skill mapping is verified.

### 17.6 Avaliar jogador do mercado (19 250 game money)

In the bid sheet: `GET transfer?ptid=` -> when `evaluatableStatus.success` and not `evaluated` and `evaluationCost` is known: button "Avaliar (19 250)" -> sheet (cost, funds before -> after) -> `POST evaluate` with the bare transfer id. Revealed data: confirmed skill, compatibility text with a small half-circle gauge (`compatAngle`, decorative; the text and "Ponteiro a N° de 180°" say the same), confirmed special skills (SkillList), average price against the asking price ("média X, pedido Y (pedido 9% abaixo)"; facts only). Chip "Avaliado"; no second purchase. A failed `transfer` call hides the panel quietly; a game reason for "not evaluatable" is shown verbatim.

### 17.7 Accessibility notes

- Spend and public-send sheets: Cancel first, destructive/primary action last, focus restored by the native dialog; refusals in `role=alert` inside the sheet (a modal sits above the toast layer).
- Option tiles >= 64 x 72 dp, swatches 44 dp circles with a 3 px accent ring when selected (`aria-pressed`); a paid tile's state is in its accessible name, not only the coin glyph; the preview is `role=img` with a label and the options carry the text.
- Tactics table: real `<table>` with `scope`; yes/no carries a glyph and a word.
- Gauge is `aria-hidden`; its numbers are written next to it.
- Reduced motion: nothing animated was added (CSS transitions only under `prefers-reduced-motion: no-preference`).

### 17.8 Open questions [recommendation]

1. Real `compatAngle` scale. [assumed 0..180 dial degrees, negative = -90..90; check one real evaluation on the phone]
2. Do the real tactics fields use the names `formation, playStyle, aggression, offence, defence, pressure, longball, offsideTrap, cheat`? [parser also accepts `longBall`, `offense`, `formationId`; capture one answer and drop the tolerance]
3. Does `GET transfer?ptid=` carry `evaluatedPlayer` once evaluated? [if not, the panel says "Avaliado" and that the data was not returned; the answer of `evaluate` is shown at once]
4. The group names of shield / kit (`Base`, `Pattern`, ...) and the 4 + 4 groups per type. [roles come from the name, then from the order; a wrong guess only changes which preview layer the part drives]
5. Does the game keep line breaks of an article typed with Enter? [sent as typed with `\n`; if lost, convert to `<br />`]
6. Daily cap is also kept by the server (BFF); the client only shows it.
