# XI Manager feature map (owner goal: every feature of the original app, plus more; our own design, not a copy)

Principles: own visual identity, icons, texts and code (no asset, image, font, string or layout copied from the original); everything via the real API; in-game money only, never X-Coins; destructive actions need a confirmation and are off by default.

Status: DONE = verified on the owner's phone or by tests+real data; R4 = in progress (round 4); NEXT = planned; GATED = needs staff / X-Coins / owner decision.

## A. What the original app has (as listed by the original app) and where we stand

| Original section | Screens / data | Our status (after round 7e, build 2026-12-29.18) | Notes |
|---|---|---|---|
| Home menu | Team card, next match clock, notifications, league status, section buttons | DONE | Plus the season dashboard card ("Hoje") |
| Squad > Line-up | XI on pitch, list, shirt numbers, special-skill icons, roles, training camp | DONE | Best-XI suggestion (also proposes the roles) is ours |
| Squad > Tactics | play style, aggression, offence, defence, pressure, long ball, offside trap, marked player, subs | DONE | tactics reports (paid in-game money) available |
| Squad > Substitutions | planned subs (8 conditions, minutes 45-90) | DONE | |
| Office | log, economy overview, sponsor, staff list, team identity | DONE | Sponsor collects once a day; staff: only free trials |
| Economy | balance, movements, charts | DONE | Trends from our own snapshots |
| League | table, fixtures, news, scorers | DONE | |
| Cup | rounds | DONE | Empty when the league has no cup |
| Transfers | market, bids, history, sell, evaluate | DONE | Direct offers: the game answers "not active" (GATED); `acceptBid`: unverified |
| Youth academy | invest, talent, promote | DONE | |
| Press | read, write, comments, kudos | DONE | Daily caps in the server |
| Betting | bet rounds | DONE (round 7e) | Liga > Apostas (`/league/bets`). In-game money, never X-Coins; **stakes are fixed by the game** (`maxBet`, 100 000 seen), taken from the team funds when you bet, once per round, on EVERY match |
| Stats (team / league) | tables and charts | DONE | Staff-gated parts need the free Analyst trial (hired until 2027-01-10) |
| Match | report, lineups, ratings, stats, man of the match, 3 viewing modes + 2D | DONE | |
| Opponent | compare teams, squad, last five | DONE | last five needs the Team spy trial (hired until 2027-01-10) |
| Player | profile, form chart, season records, compatibility, evaluate, rename (paid, opt-in) | DONE | |
| Team editor | name, arena, fan club, shield, kit, player faces | DONE | Paid items are opt-in with a price confirmation |
| Teams / leagues | create or join league, play now, switch team | DONE (round 7c) | `/start` (4 paths, incl. official league: `applyTeam {name, leagueType: 1}` without leagueId, verified live 2026-12-29) |
| Settings | language, app preferences | PARTIAL | The game's own push toggles are not exposed (no verified `updateSettings` write) |
| Chat | league chat (im.xperteleven.com) | UNKNOWN protocol | |
| Invite friends / Facebook / X-Coin shop / ads | - | NOT planned | |

- **Decided out of scope (owner 2026-12-29): player renaming (costs real money on the game's website), anything paid with X-Coins or money.**

## B. "And more" (our additions, all deterministic, no AI)

Status after round 7 (build 2026-12-29.13): items 1, 2 (funds, squad skill and form, per-player sparklines), 3, 4, 6 (watchlist and deadline reminders), 7 (result card; match notifications existed), 8 and 9 are DONE. Details and what is still missing are under "R7" in section C and in the app's "O que falta" page.

1. **Season dashboard** (DONE, `/season` + a "Hoje" card on Home): position and points, next 3 fixtures, funds trend, form of the XI and up to three things to do today (invalid XI, unfit starters, bids ending in 3 h, watched auctions ending in 1 h, sponsor ready, youth waiting). Home adds no API call: the card uses what Home already loads plus the local watchlist mirror.
2. **Charts (ours)**: player form line chart; team balance over time; league position per round; goals scored/conceded per round; squad age/skill distribution; skill by position vs league average.
3. **Squad analyser** (DONE, `/squad/analyser`): weakest line, age profile, contracts-free (no contracts in this game), depth per position, special-skill coverage (who is Leader/Cool/Intelligent/Freekick).
4. **Best-XI suggestion** (DONE, `/squad/best-xi`; deterministic: highest skill per position within slot counts, form as tiebreak) with explanation; never auto-applied.
5. **Opponent report**: head-to-head, line-by-line comparison, players to watch (R4).
6. **Market tools** (watchlist DONE: star on cards and in the bid sheet, `/market/watchlist`, stored through `/api/watchlist` with a localStorage mirror; the rest NEXT): watchlist (local), price/skill value ranking, "needs by position" shortcut, deadline reminders, bid history, auction-lag notice.
7. **Match notifications** (while the app is open), replay modes (text / 2D / result), shareable result card (image).
8. **History we keep locally** (DONE, `/stats/trends`, GET `/api/history`): snapshots of squad skill/form and funds to draw trends, one every >= 6 h while the server runs plus "take a snapshot now". Stored in the BFF data folder, per team.
9. **Export** (DONE): squad (analyser), transfer history (Mercado > Histórico) and the history series (Tendências) as CSV, client side, UTF-8 with BOM, `squad-YYYY-MM-DD.csv`.
10. Multi-team switcher with a league overview for each team.

## C. Rounds
- R4 (running): player details/skills/roles/shirts, tactics cheat+win bonus+helper, goals on pitch, opponent screen, safe selling.
- R5 (UX overhaul + faces + navigation shell, docs/ux/BRIEF5.md): after R4.
- R5b: substitutions, match panels (lineups+ratings, stats), economy+charts, league feed/scoring, player form chart + records, notifications, settings.
- R6: youth, press, sponsor, office, cup, transfer history + direct offers, training camp (each write body verified against the real API with owner approval before release).
- R7 (DONE, build 2026-12-29.13, docs/ux/BRIEF11.md): season dashboard, squad analyser, best-XI suggestion, watchlist with reminders, local history snapshots + trends, CSV export, result share card (SVG -> PNG), notification centre polish (grouped by day, unread filter, mark all read), accessibility and performance pass on the touched screens. Still open: push alerts with the app closed, best XI that also picks captain / set pieces.
- **R8 (owner approved 2026-12-29): open-source release, see docs/OPEN_SOURCE_PLAN.md** (name, MIT licence, security hardening, CI, Docker, docs, community files, legal pack, beta, publish).
- Later / gated: staff hiring and staff-gated stats (X-Coins), team editor, chat. (Betting: DONE in round 7e.)

- Round 7g-A (build 2026-12-29.21, docs/ux/BRIEF15.md, UX review part A, docs/ux/REVIEW.md): **Jogos = my team's games** (`/games`: next match with the opponent as a link, my other upcoming fixtures, my results that open the report, my cup games; the whole table and calendar live only under Liga). **At most 4 tabs per strip**: Plantel = Onze · Táticas (+ Substituições, switch at the top, `/squad/subs` still works) · Treino · Análise (+ Melhor onze, `/squad/best-xi` still works); Liga = Classificação (+ Marcadores, `/league/scorers`) · Calendário · Notícias · Apostas; the tab stays highlighted for the deep links. Results show V/E/D in Portuguese (W/D/L in English). Pitch tokens shrink to fit the row (the formation keeps its shape at 360 px), the floating "You attack" chip is gone (the top goal label says "Baliza do adversário ↑"), the Squad pitch is single column when the detail pane is on, the league table keeps # · Equipa · J · DG · Pts below 480 px. Match report: the five views sit under the scoreboard and the bottom bar is one row (play, scrubber, minute, 1×/4×); "Instant." and "Rever desde o início" are gone. Youth: a new paid investment level asks for confirmation (amount) before it is saved. Press: a "gosto" is one tap (toast + a line inside the article sheet); articles and comments keep their confirmation. Statistics: scorer boards are Golos / Assistências / X11; league tables with every value at 0 are hidden. Home: no team list, no second balance or lineup line, quick actions are Táticas / Substituições / Adversário, countdowns tick every second only in the last hour. Skipped on purpose: refresh button and footer rewrite (owner), the "Pronto para o jogo?" checklist (part B).

- Round 7e (build .18, docs/ux/BRIEF13.md): **"Apostas da ronda" (`/league/bets`, last tab of Liga, also in Mais and as a task on Home's "Hoje" card)**. Header with round, deadline countdown (owner's time zone), pot, stake and max win; one card per match with three big targets 1 / X / 2 (tick + heavy border, not colour alone) and the community percentages when the game gives counts; "3 de 5 jogos escolhidos" bar, the "Apostar" button stays off until every match has a pick, then a confirmation sheet lists every pick, the stake, the balance before -> after and says it cannot be changed. The only write is `POST /api/bet/place {roundId, choices}` with `X-Confirm-Bet: <maxBet>` (a 428 shows the real price and never re-sends by itself; 409 / game text stay in the sheet). After betting, or when the round is closed or played, a read-only view shows my picks, the results per match and the winners table (my team highlighted); "Ronda anterior" comes from `lastBetRound`. **The stake is fixed by the game** (the client cannot choose it) and is in-game money, not X-Coins. Home adds no API call: the task reads a light localStorage hint (`xi-manager.bets.hint`) that the bets screen leaves.

- Round 7c (build .15, docs/ux/BRIEF12.md): **"Começar a jogar" (`/start`)**, so an account without a team can start a game from the client: (1) *Jogar já*: public international leagues (`listLeagues`), team name, `applyTeam` type 2; (2) *Criar liga privada* (`checkLeagueName` + `createLeague`; shows league name + ID to share; needs 6 teams, no AI teams); (3) *Entrar na liga de um amigo* (`searchLeague` by name or numeric ID, `applyTeam` type 0, password when the league is protected). Leagues that cost X-Coins are listed but disabled and never called. Every path asks for confirmation in plain words (a REAL team, cannot be undone from here, max 3 teams per account) before any write; the team limit replaces the flow with an explanation. Entry points: Home with no team, Conta ("Adicionar equipa (N/3)"), Mais. A team-less account makes no team-scoped call (the game answers 401): Home, the alert counts and the match watcher stay quiet, and team screens show "primeiro precisas de uma equipa". (4) *Liga oficial*: only the team name, `applyTeam {name, leagueType: 1}` with NO `leagueId`; the game picks the league and division and hands over a real team at once (free, counts toward the 3-team limit, 1 match a week).
- Round 7b (build .14): the best-XI suggestion also proposes captain, free kicks, penalties and playmaker from the new eleven (specialty first, current holder kept when still valid); server guards for applyTeam / createLeague / checkLeagueName (strict bodies, daily caps).
