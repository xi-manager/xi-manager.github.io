# XI Manager whole-app UX review (BRIEF 14, 2026-12-29)

Analysis only: nothing in the code was changed. This review is based on reading `app/web/src` (screens, components, i18n, theme CSS), `docs/ux/AUDIT.md` and the briefs. I could **not** render the app. Any finding that depends on real pixels is marked **[phone]** (check on a 360/390 px phone) or **[tablet]** (check on an iPad at 768/1024 px).
**Evidence format:** file › component/selector/i18n key. Keys and selectors can be searched for exactly. My reader shows no line numbers, so the `~L` numbers are approximate.
Effort: S < ½ day, M 1–3 days, L > 3 days. Priority: critical / high / medium / low.

## Executive summary

1. The foundations are solid: one sheet component, a real radio-group `Segmented`, 44–48 px targets, live regions, reduced motion, "never colour only" in most places, and careful confirmation sheets for X-Coins, bets and team creation.
2. One **critical copy bug**: results are shown as the letters W/D/L in pt. In Portuguese "D" means *Derrota*, so a **draw reads as a loss** (Home, Opponent).
3. Much of the copy is **stale or written for developers**. Several texts say "not verified / not wired / only free" next to features that now work and charge money (Staff, bell, team editor, sponsor). That contradiction erodes trust where trust matters most: paid actions.
4. The app often **says things twice**. Examples: the team list appears 3 times, balance twice on Home, the lineup problem twice, the XI twice on Tactics (strip + pitch), the h1 repeats the tab, and the W/D/L strip sits above the same results list.
5. The **pitch tokens do not fit**. By my arithmetic, a back four wraps 3+1 at 360 px and any 5-man line wraps on every phone. At 1024 px with the detail pane, Squad's pitch column is ~210 px wide. **[phone][tablet]**
6. The r15 "wrap instead of scroll" fix turns Squad's 6-tab strip and the match report's 5-tab bar into **2–3 rows of pills**. The overflow is gone, but up to ~40 % of a phone screen is now taken by controls. **[phone]**
7. **The IA has duplicates.** *Jogos* shows exactly the same two views as *Liga* (whole-league fixtures and table) and not "my games". Pending bids sit below a 30-card list. *Mais* repeats the bottom tabs and puts the internal roadmap up front.
8. The two most used flows are buried. **Setting the lineup:** "Swap with" is at the bottom of a long profile sheet. **Bidding:** the evaluation (a paid action) comes before the amount, and "funds after" is below the fold.
9. Safety gaps: the youth academy investment (a recurring charge) is saved with a plain Save bar and no cost confirmation. Button order on confirmation sheets is not consistent.
10. There are ~25 S-effort quick wins (copy, labels, CSS) that one engineer can do in a day (list below). The 10 fixes below would change how the app feels.

## Top 10 fixes (priority order)

| # | Fix | Ids | Effort | Priority |
|---|---|---|---|---|
| 1 | Show results as V/E/D in pt (W/D/L in en) through i18n everywhere | C1 | S | critical |
| 2 | Rewrite stale and contradictory paid/verification copy (Staff, bell, team editor, sponsor, More) | C2, C3 | S | high |
| 3 | Make the pitch rows fit: tokens shrink to the row (grid), and Squad goes single column when the pane is on | L1, L2 | M | high |
| 4 | Slim Home: a short next-match card, and remove the duplicates (team list, balance ×2, lineup warning ×2, quick actions) | C5, IA3, IA4 | S–M | high |
| 5 | Squad tap opens a short "Mover / Trocar" sheet; the full profile is one tap further | L9 | M | high |
| 6 | Match report: view tabs at the top, one-row control bar; drop "Instant." and the fake "Rever desde o início" | L4, U4, U5 | M | high |
| 7 | *Jogos* = my team's games (next, upcoming, results, cup); whole-league views live only in *Liga* | IA1 | M | high |
| 8 | Youth investment: confirmation sheet with the amount before saving | U1 | S | high |
| 9 | Squad section to ≤ 4 tabs (merge Análise + Melhor onze) so the strip fits one row at 360 px without scrolling | L3 | M | high |
| 10 | Market: bids get a tab; sell rows are one tap; bid sheet reordered (amount → funds after → details) | IA5, L7, L8 | M | high |

## Findings by lens

### 1. Copy (pt-PT and en)

| Id | Screen | Problem | Evidence | Fix | Effort | Prio |
|---|---|---|---|---|---|---|
| C1 | Home, Opponent | `outcomeFor` returns 'W'/'D'/'L' and the UI prints it as is: in pt "D" reads as *Derrota* (loss) for a draw, and "W" is not Portuguese | domain/format.ts › outcomeFor; Home.tsx last results ~L330–355; Opponent.tsx › h2h last5, LastFiveCard; app.css `.wdl.W/.D/.L` | Keep W/D/L as class names only; visible letter = `t('wdlW'/'wdlD'/'wdlL')` (pt V/E/D, en W/D/L) | S | critical |
| C2 | Escritório › Pessoal | The intro says XI Manager "só contrata a opção gratuita… as pagas aparecem só como informação". The paid lines say "indisponível no XI Manager". Both sit next to "Comprar N dias por X X-Coins" buttons | r5.ts `staffIntro`, `staffPaid`, `staffPaidUnknown`, `staffFreeOnly`; Staff.tsx › StaffCard paid list | New copy (Quick wins). Show the paid list once, as the buy buttons, when paid features are on | S | high |
| C3 | Bell, Conta, Patrocínio, Imprensa, Mais | Stale "not verified yet" texts for features that work now: `bellSoon` (mark-as-read exists), `teNoShield` (Identity exists), `spNoAds` ("seria"), `prReadOnlyNote`/`prComposeNote`, `teamNameVerifying`, `descBetting` "Não planeado" | r5/r6/r9 keys listed; BellPanel.tsx bottom Notice | Delete or rewrite (Quick wins). Grep for unused keys | S | high |
| C4 | Many | Developer voice in the UI. "Os valores são enviados tal como os recebes do servidor…" (`tacticsHelp`), "provavelmente em horas" (`trDuration`), `XIM_PAID_ACTIONS=1` (`x_wlForced`), "Ferramenta de revisão da arte" (`facesIntro`), "sem lhe inventar um nome" (`leagueBoardNote`, `scorersNote`), "Grupo 1400", raw codes in `nfOther` | i18n pt.ts, r5, r6, r8, r9, r10 | One rule: the UI states facts for the manager. Caveats go to one "Sobre os dados" page under Definições | M | high |
| C5 | Home › Próximo jogo | The card carries 3 fixed paragraphs (`serverPlays`, `checkingResults`, `notifNote`) plus a seconds countdown and a zone chip. This is the owner's "texts too long" | Home.tsx next-match section ~L193–256 | Keep teams, date, countdown (no seconds above 1 h) and the warnings. `serverPlays` lives in "Como jogar" already (`howtoServer`). Drop `checkingResults`. The notify button gets a short label + 1 line | S | high |
| C6 | Whole app | Inconsistent terms. *Nível* vs *Qualidade* (`skill` vs `y_trSkill`, `y_csvSkill`, `y_bxIntro`). *Especialidades* vs *Habilidades* (`skillsHeading` vs `specialSkills`, `x_evSkills`). *Mercado* vs *Transferências* (tab vs page title vs More group). *Saldo* vs *Fundos* (Finance shows both, with different numbers). *táctico* (`x_tqBuy`) vs *tático*. en: Line-up / lineup / Starting eleven / XI, Matches / games | pt.ts, r5, r10, r11; Office.tsx Finance header | Glossary (below), applied in one pass | M | high |
| C7 | Squad | Formal "Toque num jogador" in a "tu" app | pt.ts `tapPlayerHelp` | "Toca num jogador para o mover ou trocar." | S | medium |
| C8 | Home, Conta | The visible label "OK" switches team | Home.tsx your-teams card ~L299; Settings.tsx › Account | "Mudar" / "Switch" (the aria-label stays) | S | medium |
| C9 | Market, Training, Staff, Bell | The busy label is "A guardar…" for bid, sell, paying for training, hiring and mark-all | Market.tsx › BidSheet/SellSheet; Training.tsx sheet; Staff.tsx › HireSheet; BellPanel markAll | Action-specific busy labels (Quick wins) | S | medium |
| C10 | News, bell, finance, market | Game texts arrive in English (news log, alerts, `transText`, `windowStatus`, `status.text`, sell refusal). The notes only say "em inglês" | r6 `newsNote`, `nfIntro`; Office.tsx finrow; Market.tsx windowStatus | Translate known templates (see D2), fall back to the original | M | medium |
| C11 | Subs, Match, Mais | The same words appear twice in a row: h2 "Substituições automáticas" + switch with the same label; h2 "Jogadores e notas" + summary with the same label; More groups with one item repeat the title (Taça/Taça, Jovens/Jovens…) | Subs.tsx `sa-h`; MatchReport.tsx `pl-h`; More.tsx HUB | New switch/summary labels (Quick wins); flatten single-item groups (IA6) | S | medium |
| C12 | Match report | "Instant." (pt abbreviation) is a speed that equals the Skip button | pt.ts `instantShort`; MatchReport.tsx replaybar | Remove the option (U5) | S | low |
| C13 | Painel da época | The funds chart x labels are ISO "12-29" | Season.tsx `labels={funds.map((f) => f.day.slice(5))}` | Use `fmtDate` (pt "29/dez") | S | low |
| C14 | en | Missing possessives: "the opponent last five games", "Each team chances", "the game own", "the teams requests", "the owner approval" | en5 `descOpponent`, `unlockSpy`; en6 `mpShotsDesc`, `newsNote`, `nfIntro`, `spNotWired`; en9 `adIntro` | Fix the grammar (Quick wins) | S | low |
| C15 | Offline | `errorNetwork` "Sem ligação ao servidor local. Verifica se a aplicação está a correr." means nothing to a phone user | pt.ts `errorNetwork` | "Sem ligação ao XI Manager. Verifica a internet e tenta outra vez." | S | medium |

**Glossary proposal (pt / en):** Plantel / Squad (all players) · Onze / XI (the 11 starters; tab label "Onze", long form "Onze inicial" / "Starting XI") · Suplentes / Reserves · Nível / Skill (never "Qualidade") · Forma / Form · Especialidades / Special skills (never "Habilidades") · Fundos / Funds (game money; "Saldo" only inside Finanças, if the game really has two different numbers) · Mercado / Market (section and tab; "Transferências" only for the history) · Jogo / Match (en: always "match") · Liga / League · Tático / Tactical (AO90).

### 2. Layout (360, 390, 430, 768, 1024, 1280 px)

| Id | Screen | Problem | Evidence | Fix | Effort | Prio |
|---|---|---|---|---|---|---|
| L1 | Squad, Tactics, Opponent XI | `.token` is a fixed 76 px. At 360 px the pitch inner width is ~308 px and four tokens need 4×76+3×4 = 316 px, so the back four wraps 3+1. Five-man lines (3-5-2, 5-3-2) wrap at 390 and 430 too, and the formation shape is lost. AUDIT.md claims "four per row", which my numbers contradict | app.css `.token { width: 76px }`, `.pitch-row { flex-wrap: wrap; gap: var(--s-1) }`, `.pitchboard` padding | `.pitch-row` becomes a grid with `repeat(var(--n), minmax(0, 76px))`. Tokens shrink to ~56 px. Below 64 px, hide the icons row and truncate the name | M | high [phone] |
| L2 | Squad at 768/1024 | `.two` splits pitch and list at ≥ 720 px even when the detail pane is on. At 1024 px, main ≈ 470 px, so the pitch column ≈ 210 px (2 tokens per row). At 768 portrait it is ≈ 360 px | app.css `.two` @720; `.app.has-pane .content` grid | `.app.has-pane .two { grid-template-columns: 1fr }`, or a container query on `.main` ≥ 900 px | S | high [tablet] |
| L3 | Squad, Market, Liga, Escritório, Stats | r15 made `.seg` and `.sectiontabs` wrap. Squad's 6 tabs (Onze, Táticas, Substituições, Treino, Análise, Melhor onze) become 2–3 rows at 360 px, ~100–150 px of chrome above every Squad page. In wrapped tabs it is hard to see which row holds the selected tab | r15.css "menus: nothing runs off the side"; nav.ts SECTIONS squad | ≤ 4 tabs per section. Squad: Onze · Táticas · Subs. · Treino; Análise + Melhor onze become one "Análise" tab with Best XI inside. Short labels must fit 360 px in one row | M | high [phone] |
| L4 | Match report | The sticky bar has transport, scrubber, and 5 view tabs that now wrap (r15 `.seg` wrap + r6 `.replaybar .seg-btn` nowrap). That is ≈ 4 rows ≈ 200 px + 60 px tab bar, ~40 % of a 640 px screen | MatchReport.tsx replaybar; r6.css `.replaybar .seg`; r15.css `.seg` | View tabs (Relato, 2D, Resultado, Equipas, Estatísticas) go at the top under the scoreboard. The bar is one row: play, scrub, minute, speed (1×/4×) | M | high [phone] |
| L5 | Liga › Classificação, Jogos | The table has `min-width: 420px` with 9 columns, so it scrolls sideways at 360/390 px and **Pts is the last, hidden column** | app.css `table.league { min-width: 420px }`; Matches.tsx › Table | Below 480 px show # · Equipa · J · DG · Pts (hide V/E/D and GM-GS). Above that, all columns; Pts right after the name is also fine | S | high |
| L6 | All charts | The SVG viewBox is 300 wide at `width:100%`, so text scales with the card. At 1040 px the tick labels are ~30 px and charts ~500 px tall. At 360 px they are ~10 px. Money ticks (e.g. "12 345 678") need far more than the 30-unit left margin and spill out | charts.tsx LineChart `W=300, L=30`; app.css `.chart-svg`, `.chart-tick` 10.5px | Measure the width (ResizeObserver) and draw in px with a fixed height of 160–200. Use compact numbers ("12,3 M"). `max-inline-size: 720px` | M | medium [phone][tablet] |
| L7 | Mercado › Os meus jogadores | Each row stacks two buttons (Ficha + Pôr à venda), so rows are ~110 px tall and the name is squeezed at 360 px | Market.tsx › Sell `end-actions` | The card opens the sheet; keep one "Vender" button | S | medium |
| L8 | Bid sheet | Taller than the screen: stats, paid Evaluate, watch, price, deadline, amount, 4 quick buttons, funds, 2 notices. "Fundos depois" and the reserve warning are below the fold | Market.tsx › BidSheet order | Order: amount + quick amounts, then funds before → after (in the footer above the button), then the warning. Price/deadline in one line under the title. Evaluate and watch at the bottom | M | high [phone] |
| L9 | Squad player sheet | "Mover para" sits near the top, but "Trocar com" (all ~24 players) sits **after** the profile, season table, charts and trend. The core lineup task needs a full scroll every time | Squad.tsx PlayerSheet `actions` / `children`; PlayerSheet.tsx order | Squad tap opens a compact sheet: current slot, 6 slot buttons, swap list (XI first), "Ver ficha completa". The full profile opens from there or from the list | M | high |
| L10 | Pitch | The absolutely positioned "Atacas ↑" chip (right, vertical centre) overlaps the right-most midfield token | app.css `.attack-chip` | Merge it into the top goal label: "Baliza do adversário ↑" | S | low [phone] |
| L11 | Rail ≥ 840 | Order is Início, Plantel, Jogos, Mercado, **Mais**, Adversário, Liga, Estatísticas, Escritório: the hub sits in the middle | Layout.tsx `PRIMARY_TABS` + `RAIL_EXTRA` | Rail: the 4 primaries, the 4 extras, Mais last | S | low |
| L12 | Landscape phone | Top bar + h1 + sticky market filters take ~150 of ~360 px | app.css `.topbar`, `.sticky-filters` | `@media (max-height: 520px)`: hide `.pagebar`, filters not sticky | S | low [phone] |
| L13 | Começar a jogar | The name, password and search inputs have no `.input` class: native height (< 44 px) and a different look from every other form | Start.tsx › NameField, PasswordField, FriendSearch | Add `className="input"` | S | medium |

### 3. Information architecture

| Id | Screen | Problem | Evidence | Fix | Effort | Prio |
|---|---|---|---|---|---|---|
| IA1 | Jogos vs Liga | `/games` renders Calendário + Classificação, the same components as `/league` and `/league/fixtures`. A primary tab is spent on a duplicate, and "my games" exists nowhere | Matches.tsx › Matches, LeagueFixtures, LeagueTable; routes.tsx | *Jogos*: next match (link to Opponent), my upcoming fixtures, my results (→ report), cup games. *Liga* keeps the whole league | M | high |
| IA2 | Section pages | The h1 repeats the bottom tab and the strip: "Plantel" above "Onze…". On Market, bottom "Mercado" + h1 "Transferências" + tab "Mercado" (three names for one place) | Layout.tsx `.pagebar h1`; nav.ts `transfersTitle` | Section title "Mercado". On section pages either drop the h1 (keep it visually hidden for SR) or show "Plantel › Táticas" | S | medium |
| IA3 | Home, top bar, Conta | The team list is in 3 places; the Home funds card repeats the league name from the top bar | Home.tsx "As tuas equipas" ~L282–305, funds card ~L326; Layout.tsx team switcher; Settings.tsx › Account | Remove the Home card (the top bar switches). Keep the list in Conta | S | medium |
| IA4 | Home | Duplicates: balance (Hoje chip + Fundos card); lineup problem (next-match notice + Hoje task); quick actions that equal the bottom tabs (Plantel, Mercado); "Melhores jogadores › Plantel"; W/D/L strip above the same list | Home.tsx; HomeToday.tsx | Order: unseen-result banner → next match (compact, D1 checklist) → Hoje → last results (list only) → best players. Quick actions become things not in the tab bar (Táticas, Substituições, Adversário) or go away | S–M | high |
| IA5 | Mercado | Pending bids sit under the 30-card list + "Carregar mais" (reachable only via `/market#bids`). The section strip (Mercado/Vigiados/Histórico) plus the inner Comprar/Os meus jogadores segmented = two stacked tab rows | Market.tsx `#bids` section, inner Segmented | Market tabs: Comprar · Vender · Licitações · Vigiados. Histórico is linked from Vender/Licitações | M | high |
| IA6 | Mais | 12 cards. Several groups hold one item that repeats the title. Plantel and Transferências duplicate bottom tabs. "Fora do âmbito" and "O que falta" (internal roadmap) take prime space | More.tsx; nav.ts HUB, UNAVAILABLE | Three groups. Competição: Liga, Taça, Adversário, Apostas. Clube: Painel da época, Escritório, Jovens, Imprensa, Estatísticas. App: Definições, Conta, Adicionar equipa. Roadmap goes under Definições › Sobre | M | medium |
| IA7 | Definições | A developer tool (Galeria de caras, "ferramenta de revisão") sits next to language and theme | Settings.tsx faces block; r8 `facesIntro` | Keep the route; link it from "Sobre" only | S | low |
| IA8 | Táticas vs Substituições | "Substituir lesionados" + "Substituições do adjunto" (Tactics toggles) next to "Substituições automáticas" + "Substituir jogadores ligeiramente lesionados" (Subs). If these are the same game settings, two places can disagree | domain/tactics.ts `TOGGLE_KEYS`; Subs.tsx `automaticSubs`, `subSlighltyInjured` | Engineer to check the API fields. If they are the same, keep them only in Substituições | S | medium |
| IA9 | Estatísticas, Liga | "Estatísticas › Liga" next to the "Liga" section. Scorers are under Liga › Marcadores but described under Stats. Boards are named "Quadro 1/2/3" and "Marcadores 1/2/3" | r5 `statsLeagueTab`, `leagueBoard`, `descStatsLeague`; r6 `scorersBoard` | Name the boards (owner question 3) or hide the unnamed ones. Rename the tab to "Quadros da liga" | M | medium |

First run (/start) is good: one decision per step, live validation, an honest confirmation ("cria uma equipa REAL"). The returning owner sees the unseen-result banner first, which is right; after it, Home should put the next match and today's tasks ahead of decoration (IA4).

### 4. Visual design

| Id | Screen | Problem | Evidence | Fix | Effort | Prio |
|---|---|---|---|---|---|---|
| V1 | Charts, H2H, form | Green / amber / red carry meaning (win/draw/loss, chart-1 vs chart-4, MF vs F). The `.h2hbar` and W/D/L `stackbar` segments are colour only on screen, which is hard for deuteranopes | tokens.css `--win/--draw/--loss`, `--chart-1..4`, `--pos-*`; app.css `.h2hbar` | Chart palette: blue / orange / grey / purple (keep green for "ok/mine"). Write the count inside or beside each bar segment | M | medium |
| V2 | Identidade | The selected tab uses `var(--on-accent, #0b1410)`, but `--on-accent` does not exist. In light theme that puts dark ink on `#0b7a43` (≈ 3:1, fails AA) | r10.css `.x-tabs [aria-selected='true']` | `color: var(--accent-ink)` | S | high |
| V3 | Match icons, legend | Hard-coded colours outside tokens: `#e5322d`, `#f7d117`, `#ff5a5a`, `#35d07f`, `#04140b`, `#fff` | MatchReport.tsx › KindIcon, MarkerLegend, `.legend i` inline style | Add tokens `--card-yellow`, `--card-red`, `--injury`; legend dots use `--home-dot`/`--away-dot` | S | low |
| V4 | Most cards | Help-text overload: Training card 5 muted lines, Sponsor 4, Opponent ~6, Tactics 3 notices above the first control. Hierarchy flattens and real warnings drown | Training.tsx `tr-h`; Office.tsx › Sponsor; Tactics.tsx top | At most one helper line per card; the rest behind a "Como funciona" `<details>` | M | medium |
| V5 | Home, Patrocínio | Countdowns tick every second (a moving element on the home screen; the label is rewritten each second) | Home.tsx `kickoffIn`; Office.tsx `spCountdown` | Show seconds only in the last hour; `useNow(60_000)` otherwise | S | low |
| V6 | 2D pitch (dark) | `--home-dot #35d07f` is green on a green pitch (`#14402b`), so the home side's identity blends in. The 2D view uses kit colours, but the StatRow bar and event borders use `--home-dot` | tokens.css; app.css `.statbar i`, `.ev.home` | Home dot = light (`#eaf3ee`) in dark theme, or the team kit colour everywhere | S | low [phone] |
| V7 | Dates | A time-zone chip ("WET") appears next to almost every date and adds noise | Home.tsx, Bets.tsx › When, Staff.tsx | Show the zone only when the device zone differs from the game's zone | S | low |

### 5. Usability and safety

| Id | Screen | Problem | Evidence | Fix | Effort | Prio |
|---|---|---|---|---|---|---|
| U1 | Jovens | The investment level is a recurring cost ("Cobrado pelo jogo mais tarde; período desconhecido"), but it is saved with the generic Save bar and no amount confirmation. Every other spend has a sheet | Youth.tsx SaveBar → `saveYouthAcademy` | Save opens "Confirmar investimento: {n} por período (cobrado pelo jogo)" · button "Guardar e investir {n}" | S | high |
| U2 | Bid sheet | One tap on a pre-filled amount reserves funds. That is acceptable (the sheet is the confirmation), but "funds after" is below the fold (L8) | Market.tsx › BidSheet | Show "Fundos depois: X" in the footer above "Licitar · X" | S | medium |
| U3 | All confirm sheets | Order and default differ. SpendSheet: Cancel first + autofocus (good). Hire, Subs, Refresh, Youth: primary first. Bid, Train, Bets: no Cancel in the footer | SpendSheet.tsx; Staff.tsx › HireSheet; Layout.tsx refresh sheet; Training.tsx | One rule: footer = primary that states the price ("Pagar 12 000") + "Cancelar"; focus on Cancelar for any spend or irreversible write | S | medium |
| U4 | Match report | "Rever desde o início" is plain text next to "Já visto". It reads as an action but is not one | MatchReport.tsx `.scoremeta` `rewatch` | Remove it (the play button restarts) or make it a real button | S | medium |
| U5 | Several | Redundant controls: "Instant." speed = Skip; two Close buttons (head + footer) in PlayerSheet and the Opponent player sheet; marked player both in a select and in per-row "Marcar"; Subs "Guardar na lista" and then Save bar "Guardar"; "Atualizar" on bids and "Atualizar preços" on the watchlist while pull-to-refresh exists; Tactics "Adversário: X" + separate "Ver adversário" button | MatchReport.tsx; PlayerSheet.tsx footer; Opponent.tsx Sheet footer; Tactics.tsx `mk` + opprow; Subs.tsx `subsApply`; Market.tsx bids card | Remove the duplicates. "Adicionar à lista" / "Atualizar"; the opponent name is the link; keep the select OR the buttons (buttons are better on a phone) | S | medium |
| U6 | Shell (mouse, keyboard) | The refresh button was removed. Pull-to-refresh is touch only, so desktop and iPad-with-keyboard users can only reload the page and lose state | Layout.tsx (no refresh control; `BuildFooter` is text only) | Make the footer line a button: "Atualizado às 18:04 · Atualizar". This is where the owner already looks for freshness | S | medium |
| U7 | Footer | "v2026-12-29.5 · carregado às 18:02:11 · Atualizado às 18:04": build id and "carregado" are noise | ui.tsx › BuildFooter | Footer: "Atualizado às 18:04" (+ button, U6); version under Definições › Sobre | S | low |
| U8 | Imprensa | A "gosto" (kudos) needs a confirmation sheet; that friction is fine for public text, heavy for a like | Press.tsx Confirm kind `kudos` | Owner decision (Q4). My recommendation: one tap + toast for kudos; keep the sheet for article and comment | S | low |
| U9 | Player sheet | Mixed save models in one sheet: shirt number, face and rename write immediately; roles wait for the Save bar | PlayerSheet.tsx › RolesBlock `roleSaveNote`, ShirtPicker `shirtImmediate` | A small "Grava já no jogo" section header over shirt, face, rename; roles stay with "Guardar" | M | medium |
| U10 | Market filters | No min > max check; big prices are typed without separators | Market.tsx › FilterSheet `field()` | Inline message "O mínimo é maior que o máximo"; format on blur | S | low |
| U11 | Training | The whole player card does not toggle selection, only the checkbox at the end. The running total is in the top card, not in the sticky bar where the thumb is | Training.tsx `trainlist`, `trainbar` | The card is the toggle (role=checkbox). The bar shows "3 de 18 · 45 000" + "Encomendar" | S | medium |

### 6. Consistency

| Id | Topic | Problem | Evidence | Fix | Effort | Prio |
|---|---|---|---|---|---|---|
| K1 | "The object is the link" | Done on the Home crest. Missing on Season next fixtures (plain name), the Tactics opponent (text + button), bid rows (not tappable), sell rows (two buttons), Opponent last five (chip and score both links) | Season.tsx `se-next`; Tactics.tsx; Market.tsx BidRow | Rule: tapping a team opens Opponent, tapping a player opens their sheet, tapping a match opens the report. Separate buttons only for actions | S–M | medium |
| K2 | Game-money spends | Five different sheets (Evaluate, Tactics report, Training, Youth promote, Bets) with different layouts for the same facts | EvaluatePanel.tsx, TacticsReports.tsx, Training.tsx, Youth.tsx, Bets.tsx | A `GameMoneySheet` mirroring SpendSheet: what, Preço, Fundos antes → depois, warning, "Verbo {preço}" + Cancelar | M | medium |
| K3 | Segmented | Used for tabs, filters, settings and bare number scales (Tactics 1–7 and 0–2 with no meaning except play style) | Tactics.tsx `levelOptions` | Number scales: end labels for every scale (Baixa…Alta), as already done for play style | S | low |
| K4 | Refresh wording | "Atualizar", "Atualizar preços", "Atualizar a ronda", "Recarregar" | pt.ts `refresh`, `reload`; r11 `y_wlRefresh`; r14 `bt_reloadRound` | One verb, "Atualizar"; only where pull-to-refresh is not enough (U5, U6) | S | low |

### 7. Delight and value (5 ideas, no scope creep)

| Id | Idea | Why it beats the original | Effort | Risk |
|---|---|---|---|---|
| D1 | **"Pronto para o jogo?" checklist** on the next-match card: Onze válido ✓, Táticas definidas ✓, Substituições planeadas (n) ✓, Adversário visto ✓. Each line links to its fix. Uses only data Home already loads (+ the subs count HomeSeason fetches) | Turns 4 screens into one glance before the 20:00 deadline, the real job of the app | M | low (read only) |
| D2 | **Translate the game's English templates** (league news, bell alerts, finance texts, sell refusals) with a table like `commentary.pt.ts`; unknown templates fall back to the original | The original is English only; pt-PT feeds are a clear win for the owner | M | medium (template drift; the fallback limits it) |
| D3 | **Result moment**: the unseen-result banner shows the score, man of the match and "Ver o golo da vitória" deep-linking the 2D view to that minute | Makes the match the emotional peak instead of a list item | S–M | low |
| D4 | **"Reforçar esta linha"** from Análise and Melhor onze: the weakest line opens the market pre-filtered (the `marketHref` link already exists on Opponent) | Closes the loop analysis → action in one tap | S | low |
| D5 | **Weekly digest card** (Monday): results, position change, funds change, best and worst form, from the server snapshots that already exist | Gives a reason to open the app between matches; shows progress the original never shows | M | low (snapshots may be sparse; hide when < 2) |

## Quick wins (all S, about one engineer-day)

Copy changes give exact text (pt-PT / en). Keys are in `app/web/src/i18n`.

1. **C1 results letters.** New keys `wdlW` 'V' / 'W', `wdlD` 'E' / 'D', `wdlL` 'D' / 'L'; render `t(...)` in Home.tsx and Opponent.tsx (keep the `.wdl.W/.D/.L` classes).
2. **C5 next-match card.** Remove `serverPlays` and `checkingResults` from the card. `kickoffIn` → pt "Começa dentro de {d} d {h} h {m} min" / en "Kick-off in {d} d {h} h {m} min" (seconds only in the last hour: new key `kickoffInSoon` pt "Começa dentro de {m} min {s} s" / en "Kick-off in {m} min {s} s"). `notifEnable` → pt "Avisar quando acabar" / en "Notify me when it ends". `notifNote` → pt "Só funciona com a app aberta." / en "Only while the app is open."
3. **C2 Staff.**
   - `staffIntro` → pt "O pessoal desbloqueia dados do jogo. O período de teste é grátis; mais dias custam X-Coins e pedem sempre confirmação." / en "Staff unlock game data. The trial is free; extra days cost X-Coins and always ask you to confirm."
   - `staffPaid` → pt "{n} dias: {cost} X-Coins" / en "{n} days: {cost} X-Coins".
   - `staffPaidUnknown` → pt "{n} dias: o jogo não indica o preço" / en "{n} days: the game gives no price".
   - `staffFreeOnly` → pt "Não custa nada. Quando acabar, podes comprar mais dias com X-Coins." / en "It costs nothing. When it ends, you can buy more days with X-Coins."
4. **C3 stale texts.**
   - `bellSoon` → pt "Os avisos vêm do jogo, em inglês." / en "Alerts come from the game, in English."
   - `teNoShield` → pt "O escudo e o equipamento editam-se em Escritório › Identidade." / en "Edit the shield and kit in Office › Identity." (make it a link).
   - `spNoAds` → pt "O XI Manager nunca mostra anúncios: recolhes o montante normal." / en "XI Manager never shows ads: you collect the normal amount."
   - Delete `prReadOnlyNote`, `prComposeNote`, `teamNameVerifying`, `navBetting`, `descBetting` if unused (grep).
5. **C4 developer voice.**
   - `tacticsHelp` → pt "Os níveis são os números do próprio jogo." / en "Levels are the game's own numbers."
   - `trDuration` → pt "Duração indicada pelo jogo: {n}." / en "Duration given by the game: {n}."
   - `x_wlForced` → pt "Neste servidor as funções pagas estão sempre ligadas." / en "On this server paid features are always on."
   - `leagueBoardNote` / `scorersNote` → pt "O jogo não diz o que cada quadro mede." / en "The game does not say what each table measures."
6. **C8** new key `switchShort` pt "Mudar" / en "Switch", replacing the visible "OK" (Home, Conta).
7. **C9 busy labels.**
   - Bid: pt "A licitar…" / en "Bidding…".
   - Sell: pt "A pôr à venda…" / en "Listing…".
   - Training: pt "A pagar…" / en "Paying…".
   - Hire: pt "A contratar…" / en "Hiring…".
   - Mark all: pt "A marcar…" / en "Marking…".
8. **C7** `tapPlayerHelp` → pt "Toca num jogador para o mover ou trocar." (en unchanged).
9. **C6 spelling.** `x_tqBuy` and `x_tqConfirmTitle` → pt "Comprar relatório tático".
10. **C15** `errorNetwork` → pt "Sem ligação ao XI Manager. Verifica a internet e tenta outra vez." / en "Can't reach XI Manager. Check your connection and try again."
11. **C11 duplicate labels.**
    - Subs switch: new key `subsAutoSwitch` pt "Deixar o adjunto fazer trocas" / en "Let the assistant make changes" (the h2 keeps `subsAuto`).
    - Match players summary: new key `showRatings` pt "Mostrar notas" / en "Show ratings".
12. **U5** `subsApply` → pt "Adicionar à lista" (new) / "Atualizar a troca" (edit); en "Add to the list" / "Update the change".
13. **C14 en possessives.**
    - `descOpponent`: "…expected XI and the opponent's last five games."
    - `unlockSpy`: "Unlocks the opponent's last five games."
    - `mpShotsDesc`: "Each team's chances and how they ended: saved, off target, goal."
    - `newsNote`: "The texts are the game's own (in English), with the names filled in. Teams open their page."
    - `nfIntro`: "The game's alerts in plain language. The texts are the game's own (in English)."
    - `adIntro`: "…Approve or reject the teams' requests for a new name."
14. **U4** remove the `rewatch` span; **C12** remove the "Instant." speed option.
15. **C13** Season funds chart labels: `fmtDate(f.day, lang)`.
16. **V2** r10.css `.x-tabs [aria-selected='true'] { color: var(--accent-ink) }`.
17. **L13** Start inputs: `className="input"`.
18. **L5** CSS: under 480 px hide the V, E, D and GM-GS columns of `table.league` (add classes to those `th`/`td`); drop `min-width: 420px`.
19. **L2** `.app.has-pane .two { grid-template-columns: 1fr }`.
20. **L11** rail order: `RAIL_EXTRA` before "Mais" (render More last on wide screens).
21. **IA3** delete the Home "As tuas equipas" card and the stray `leagueName` line in the Funds card.
22. **U6/U7** footer: pt "Atualizado às {time} · Atualizar" (button) / en "Updated at {time} · Refresh"; move version and "carregado" to Definições.
23. **U5** delete the footer "Fechar" in PlayerSheet and in the Opponent player sheet (the head already has it).
24. **V5** countdowns: `useNow(60_000)` unless under 1 h.
25. **L10** drop `.attack-chip`; set `goalOpp` → pt "Baliza do adversário ↑" / en "Opponent's goal ↑" (Squad, Tactics).

## Open questions for the owner

1. **Jogos tab:** may I turn it into "my team's games" (next, upcoming, results, cup) and leave the whole-league table and fixtures only under Liga? (IA1)
2. **Tab strips:** wrapping now costs 2–3 rows on Squad. Do you prefer fewer tabs (merge Análise + Melhor onze, my recommendation) or one row that scrolls sideways with the selected tab kept in view? (L3)
3. **Unnamed game data:** in the original app, what are alert group **1400** and the three league/scorer boards (type 1, 2, 3)? With names we can label them; without names I would hide them. (C4, IA9)
4. **Kudos:** keep the public-action confirmation for a "gosto", or one tap? (U8)
5. **Home:** may "Melhores jogadores" and the quick actions give way to the "Pronto para o jogo?" checklist (D1), with the next match and today's tasks first? (IA4)

Needs checking on real devices: L1, L3, L4, L6, L10, L12 and V6 on a 360/390 px phone (portrait and landscape); L2 and L6 on an iPad at 768 and 1024 px, including split view; light-theme contrast of chips and V2 in a browser.
