// Shapes of the upstream JSON the app relies on (see docs/API_NOTES.md and a captured sample).
// Only fields used by the UI are typed; whole models are always POSTed back unchanged apart from edits,
// so unknown upstream fields survive (we clone with structuredClone, never rebuild objects).

export interface PositionRef {
  id: number;
  fullName?: string;
  shortName?: string;
}

export interface Player {
  playerId: number;
  name: { fullName: string; firstName?: string; lastName?: string };
  age: number;
  skill: number;
  form: number;
  avgForm?: number;
  formTrend?: number;
  shirtNumber: number;
  lineupPosition: PositionRef;
  prefPlayPosition: PositionRef;
  roles?: { captain: boolean; freeKicker: boolean; penaltyTaker: boolean; playMaker: boolean };
  status: { text?: string; type: number; dates?: unknown[] };
  specialSkills: number[];
  isOnTransfer?: boolean;
}

/** Player of another team (opponent in tactics, teamSquad): `skill` can be missing (hidden by the game). */
export interface RosterPlayer {
  playerId: number;
  name: { fullName: string; firstName?: string; lastName?: string };
  age: number;
  skill?: number;
  shirtNumber?: number;
  lineupPosition?: PositionRef;
  prefPlayPosition: PositionRef;
  specialSkills: number[];
  status?: { text?: string; type: number };
}

export interface TeamRef {
  id: number;
  name: string;
  leagueId?: number;
  ai?: boolean;
  arena?: string;
}

export interface Score {
  FulltimeScore: number;
  HalftimeScore: number;
  FulltimeChance: number;
  HalftimeChance: number;
  FulltimePossession: number;
  HalftimePossession: number;
}

export interface Game {
  gameId: number;
  date: string;
  played: boolean;
  round?: number;
  homeTeam: TeamRef;
  awayTeam: TeamRef;
  homeTeamScore?: Score;
  awayTeamScore?: Score;
  leagueName?: string;
  result?: number; // in myLastGames: 1 win, 2 draw?, 3 ... (UNVERIFIED, not used; we derive W/D/L from scores)
  home?: boolean;
}

export interface SquadModel {
  playerList: Player[];
  team: TeamRef;
  game?: Game;
  positions: PositionRef[];
  roles?: Record<string, string>;
  /** game money per player for the training camp (25 000 in the real game) */
  trainingCost?: number;
  /** how long the training takes, as given by the game (20; the unit is not given: probably hours) */
  trainingDuration?: number;
}

export interface TacticsModel {
  teamId: number;
  playStyle: number;
  aggression: number;
  offence: number;
  defence: number;
  pressure: boolean;
  longball: boolean;
  offsideTrap: boolean;
  formationPreperation: number; // sic (upstream spelling)
  markedPlayerId: number;
  injurySubs: boolean;
  assistantSubs: boolean;
  cheat: boolean; // "dirty tricks"
  winMoney: number; // win bonus: assumed to be the `id` of one of winMoneyLevels (see domain/tactics.ts)
  winMoneyLevels?: { id: number; amount: number }[];
  defaultTactics?: boolean;
  game?: Game;
  opponentPlayers?: RosterPlayer[];
}

/** Staff-gated endpoints answer { requiredStaff } instead of data (not an error). */
export interface RequiredStaff {
  id?: number;
  name?: string;
  type?: number;
  title?: string;
  info?: string;
  hired?: boolean;
}
export interface LockedResponse {
  requiredStaff: RequiredStaff;
}
export type MaybeLocked<T> = T | LockedResponse;

/** GET playerProfile?player_id= (own players). The whole model is POSTed back to changeShirtNumber. */
export interface PlayerProfile {
  playerId: number;
  name: { fullName: string; firstName?: string; lastName?: string };
  age: number;
  skill: number;
  form: number;
  avgForm?: number;
  formTrend?: number;
  shirtNumber: number;
  favoriteNumber?: number;
  specialSkills: number[];
  status?: { text?: string; type: number };
  value?: number;
  buyPrice?: number;
  minSellPrice?: number;
  maxSellPrice?: number;
  worksBestName?: string;
  worksWorstName?: string;
  compatText?: string;
  seasons?: unknown; // a number (count) in the real response
  roles?: { captain: boolean; freeKicker: boolean; penaltyTaker: boolean; playMaker: boolean };
  lineupPosition?: PositionRef;
  prefPlayPosition?: PositionRef;
  transferStatus?: StatusInfo;
  kickableStatus?: StatusInfo;
  isOnTransfer?: boolean;
  lastPerformance?: number; // rating of the last game
  bestPerformance?: number; // best rating ever
  totalGamesPlayed?: number;
  /** The profile says a name change exists (`nameChange`, `nameChangeCost` 5, probably X-Coins). No endpoint is known: nothing is offered. */
  nameChange?: boolean;
  nameChangeCost?: number;
}

export interface LeagueSeasonStats {
  season: number;
  divisionName?: string;
  goals: number;
  assists: number;
  yellows: number;
  reds: number;
  gamesPlayed: number;
  cleanSheets?: number;
  points?: number;
}

/** GET playerLeagueStats?player_id= */
export interface PlayerLeagueStats {
  seasons?: LeagueSeasonStats[];
}

/** GET teamSquad?team_id= (any team of the league). */
export interface TeamSquadModel {
  playerList: RosterPlayer[];
  team: TeamRef;
}

export interface TeamSummary {
  id: number;
  name: string;
  ai?: boolean;
  averageForm?: number;
  averageSkill?: number;
  averageAge?: number;
  squadValue?: number;
  econ?: number;
  managerRating?: number;
  manager?: { name?: { fullName?: string }; rank?: number; ai?: boolean };
}

/** GET compareTeams?team1_id=&team2_id= (pastMeetings newest first; the real one holds ~170 games, fixtures keep 12). */
export interface CompareTeamsModel {
  team1: TeamSummary;
  team2: TeamSummary;
  team1Wins: number;
  draws: number;
  team2Wins: number;
  team1Score?: Score;
  team2Score?: Score;
  pastMeetings: Game[];
}

export interface Round {
  name: string;
  games: Game[];
  played?: boolean;
  order?: number;
}

export interface FixtureModel {
  rounds: Round[];
}

export interface StandingEntry {
  position: number;
  teamName: string;
  teamId: number;
  gamesPlayed: number;
  gamesWon: number;
  gamesDrawn: number;
  gamesLost: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
  goalsDiff: number;
  ai?: boolean;
}

export interface StandingsModel {
  season?: number;
  round?: Round[];
  standings: { entries: StandingEntry[] };
  division?: { leagueName?: string; seasonStart?: string; seasonEnd?: string; teamCount?: number };
}

export interface MyLastGames {
  team: TeamRef;
  games: Game[];
}

export interface EconomyModel {
  funds: number;
  balance: number;
  bids: number;
  events: { transTypeId: number; income: number; outcome: number; transDate: string; transText: string }[];
}

export interface MatchEvent {
  type: number;
  minute: number;
  teamId: number;
  teamName?: string;
  playerId?: number;
  scorerId?: number;
  assistId?: number;
  offenderId?: number;
  injuredId?: number;
  chanceType?: number;
  playerName?: string;
  assistName?: string;
  scorerName?: string;
  offenderName?: string;
  injuredName?: string;
  playerOutName?: string;
  playerInName?: string;
  chanceText?: string;
  chanceResultText?: string;
  resultType?: number;
  goalText?: string;
  cardText?: string;
  injuredText?: string;
  subText?: string;
  noGoalText?: string;
  red?: boolean;
}

export interface MatchMinute {
  minute: number;
  period: number;
  events: MatchEvent[];
  homeTeamPossession?: boolean;
}

/** Player entry of a played game. Minute fields (0 = never) come from GET gameLineups (and partly gameFull). */
export interface LineupPlayer {
  playerId: number;
  name: { fullName: string };
  lineupPosition: PositionRef;
  prefPlayPosition?: PositionRef;
  skill?: number;
  shirtNumber?: number;
  performance?: number;
  playerInMinute?: number;
  playerOutMinute?: number;
  yellowCardMinute?: number;
  redCardMinute?: number;
  injuryMinute?: number;
  injurySevereMinute?: number;
  goalMinutes?: number[];
  assistMinutes?: number[];
}

export interface TeamColor {
  r: number;
  g: number;
  b: number;
}

/** GET gameLineups?game_id=: { homeLineup: { team, players[] }, awayLineup: { team, players[] } } (confirmed on a real report). */
export interface GameLineups {
  homeLineup: { players: LineupPlayer[] };
  awayLineup: { players: LineupPlayer[] };
}

export interface GameFull {
  homeTeam: { id: number; name: string; players?: LineupPlayer[]; color?: TeamColor };
  awayTeam: { id: number; name: string; players?: LineupPlayer[]; color?: TeamColor };
  minutes: MatchMinute[];
  game: Game & { homeTeamScore: Score; awayTeamScore: Score };
}

export interface MarketPlayer {
  transferId: number;
  playerId: number; // 0 on the market (hidden)
  name: { fullName: string };
  age: number;
  skill: number;
  price: number;
  bidLimit?: number;
  numberOfBids?: number;
  deadline: string;
  specialSkills: number[];
  prefPlayPosition: PositionRef;
}

export interface MarketFilter {
  noSpecialSkills: boolean;
  minAge: number;
  maxAge: number;
  minSkill: number;
  maxSkill: number;
  minPrice: number;
  maxPrice: number;
  orderBy: number;
  orderByDescending: boolean;
  specialSkills: number[];
  pageIndex: number;
  position: { id: number };
}

export interface MarketPage {
  playerList: MarketPlayer[];
  count: number;
  pageSize: number;
  pageIndex: number;
  hasMore: boolean;
  open: boolean;
  status?: string;
}

export interface NewGamesModel {
  gameList: Game[];
}

/** GET bids: { bidsList[], evaluatedPlayerList, directBidsList, directOffersList, playersForSaleList }. Kept raw, parsed tolerantly in domain/bids.ts. */
export type BidsRaw = unknown;

export interface StatusInfo {
  success: boolean;
  errorMessage?: string;
  infoMessage?: string;
  resultObjects?: unknown;
}

export interface SessionTeam {
  id: number;
  name: string;
  leagueId: number;
  leagueName?: string;
  logoBaseUrl?: string;
}

export interface SessionInfo {
  authenticated: boolean;
  username?: string;
  teams: SessionTeam[];
  activeTeamId?: number;
  /** Set by the server when the game did not answer properly: an empty team list then does NOT mean "no teams". */
  upstreamError?: string;
}

/** The single interface implemented by the HTTP client and the mock. */
export interface XiManagerApi {
  session(): Promise<SessionInfo>;
  login(username: string, password: string, remember?: boolean): Promise<SessionInfo>;
  logout(): Promise<SessionInfo>;
  setTeam(teamId: number): Promise<SessionInfo>;
  squad(): Promise<SquadModel>;
  updateSquad(model: SquadModel): Promise<StatusInfo>;
  tactics(): Promise<TacticsModel>;
  updateTactics(model: TacticsModel): Promise<StatusInfo>;
  fixture(): Promise<FixtureModel>;
  standings(): Promise<StandingsModel>;
  myLastGames(): Promise<MyLastGames>;
  economy(): Promise<EconomyModel>;
  gameFull(gameId: number): Promise<GameFull>;
  gameLineups(gameId: number): Promise<GameLineups>;
  newGames(): Promise<NewGamesModel>;
  bids(): Promise<BidsRaw>;
  transferList(filter: MarketFilter): Promise<MarketPage>;
  placeBid(transferId: number, amount: number): Promise<StatusInfo>;
  sellPlayer(playerId: number, sellAmount: number): Promise<StatusInfo>;
  playerProfile(playerId: number): Promise<MaybeLocked<PlayerProfile>>;
  playerLeagueStats(playerId: number): Promise<MaybeLocked<PlayerLeagueStats>>;
  shirtNumbers(): Promise<number[]>;
  changeShirtNumber(profile: PlayerProfile): Promise<StatusInfo>;
  teamSquad(teamId: number): Promise<TeamSquadModel>;
  compareTeams(team1Id: number, team2Id: number): Promise<CompareTeamsModel>;
  lastFive(teamId: number): Promise<MaybeLocked<unknown>>;
  teamStats(teamId: number): Promise<MaybeLocked<unknown>>;
  /** GET playerForm?player_id= -> {formList (OLDEST first), averageForm, trainingSessions}; parsed in domain/insights.ts */
  playerForm(playerId: number): Promise<MaybeLocked<unknown>>;
  /** GET leagueStats?type=1|2|3 -> {teams:[{team, managerName, value}]} (the game does not say what each type measures) */
  leagueStats(type: number): Promise<MaybeLocked<unknown>>;
  /** GET leaguePlayerStats?type=1|2|3 -> {entries[], winAmount} */
  leaguePlayerStats(type: number): Promise<MaybeLocked<unknown>>;
  /** GET staffList -> {staff:[{id,name,type,title,validDate,hired,prices}], level} */
  staffList(): Promise<unknown>;
  /** GET staffProfile?staff_id= (shape not captured: parsed tolerantly in domain/staff.ts) */
  staffProfile(staffId: number): Promise<unknown>;
  /** POST hireStaff {id, name, period}: the BFF only accepts the option with cost 0 (403 otherwise). */
  hireStaff(body: HireStaffBody): Promise<StatusInfo>;
  /** GET editTeam (read only): the name of the team and whether the game lets it change. The save (updateTeam) is NOT wired. */
  editTeam(): Promise<EditTeamInfo>;

  /* ---- round 6 (shapes parsed in domain/*.ts; answers kept raw so unknown fields survive) ---- */
  /** GET substitutions?game_id= -> {gameId, squad, automaticSubs, subSlighltyInjured, subs[]} */
  substitutions(gameId: number): Promise<unknown>;
  /** POST updateSubstitutions with the WHOLE model (VERIFIED: add / clear a sub persisted; type 0 = always). */
  updateSubstitutions(model: unknown): Promise<StatusInfo>;
  /** GET cup -> {season, round, nextRound, noRounds, noTeams, ...} (empty model when the league has no cup) */
  cup(): Promise<unknown>;
  /** GET leagueLog -> {entries[]} */
  leagueLog(): Promise<unknown>;
  /** GET transferHistory -> {gonePlayerList, boughtPlayerList} */
  transferHistory(): Promise<unknown>;
  /** GET youth */
  youth(): Promise<unknown>;
  /** POST saveYouthAcademy with the WHOLE youth model, investmentId / talentTypeId changed (VERIFIED). */
  saveYouthAcademy(model: Record<string, unknown>): Promise<StatusInfo>;
  /** POST promoteYouth with the BARE integer = the youth player's playerId (VERIFIED; costs 30 000 econ). */
  promoteYouth(playerId: number): Promise<StatusInfo>;
  /** GET checkSponsorActivity -> {econ, accountSize, nextDate, type, gotStaff, maxEcon, token, success} */
  checkSponsorActivity(): Promise<unknown>;
  /** POST sponsorActivity (NOT verified: only called when SPONSOR_WRITE_VERIFIED is true). */
  sponsorActivity(model: Record<string, unknown>): Promise<StatusInfo>;
  /** GET pressList -> {press[], bonusStatus} (read only) */
  pressList(): Promise<unknown>;
  /** GET teamLog?group= -> {entries[], team} */
  teamLog(group: number): Promise<unknown>;
  /** GET teamMenuItems -> {notifications:{entries:{group:count}}, nextGame, ...} */
  teamMenuItems(): Promise<unknown>;
  /** POST readNotifications with the bare group id (NOT verified: only called when READ_NOTIFICATIONS_VERIFIED is true). */
  readNotifications(group: number): Promise<StatusInfo>;

  /* ---- round 6d (verified 2026-12-29, docs/API_NOTES.md 2i) ---- */
  /** POST trainPlayer with a JSON ARRAY of playerIds (1..18 own players); answer {success, resultObjects:{boostDate}}. */
  trainPlayer(playerIds: number[]): Promise<StatusInfo>;
  /** POST updateTeam {name, arena, fanclub} (all three always). Arena / fanclub apply at once; a new name becomes an application to the league admin. */
  updateTeam(body: UpdateTeamBody): Promise<StatusInfo>;
  /** GET leagueAdmin?page_index= -> {..., teamNameApplications[]} when the owner is admin of the league */
  leagueAdmin(pageIndex?: number): Promise<unknown>;
  /** POST answerTeamNameChange with the application object exactly as received, `accepted` set to true / false. */
  answerTeamNameChange(application: Record<string, unknown>): Promise<StatusInfo>;

  /* ---- round 6e (verified 2026-12-29, docs/API_NOTES.md 2j / 2k) ---- */
  /** GET /api/wallet (BFF, read only): X-Coins, game money, whether paid actions are on, daily cap and what was spent today. */
  wallet(): Promise<WalletInfo>;
  /** POST press {title <= 120, content <= 4000}: PUBLIC. Answer resultObjects.econ = the credited bonus (e.g. 200 000). */
  pressWrite(body: PressWriteBody): Promise<StatusInfo>;
  /** POST pressComment {pressId, text <= 500}: PUBLIC. */
  pressComment(body: PressCommentBody): Promise<StatusInfo>;
  /** POST kudos?press_id=ID with the id as the (bare integer) JSON body: PUBLIC. */
  kudos(pressId: number): Promise<StatusInfo>;
  /** POST buyTacticsReport with the bare game id (35 000 game money). Answer {homeTacticsReport, awayTacticsReport}. */
  buyTacticsReport(gameId: number): Promise<unknown>;
  /** GET transfer?ptid= (market player details: evaluatableStatus, evaluated, evaluationCost, evaluatedPlayer...). Kept raw. */
  transfer(transferId: number): Promise<unknown>;
  /** POST evaluate with the bare transferId (19 250 game money). Answer {evaluatedPlayer:{...}}. */
  evaluate(transferId: number): Promise<unknown>;
  /** POST /api/paid/changePlayerName {playerId, name} with the header X-Confirm-Spend = the exact price (X-Coins). Opt-in on the server. */
  changePlayerName(body: ChangePlayerNameBody, spend: number): Promise<StatusInfo>;
  /** POST /api/paid/hireStaff {id, period} with X-Confirm-Spend = the exact price (X-Coins). Opt-in on the server; verified live: the days ADD to the ones already left. */
  hireStaffPaid(body: { id: number; period: number }, spend: number): Promise<StatusInfo>;
  /** GET /api/canvas/options?type=1 (shield) | 2 (kit; 3 = away kit, same groups today). */
  canvasOptions(type: number): Promise<CanvasOptions>;
  /** POST /api/canvas/save {type, items}; `spend` (sum of newly unlocked paid items, > 0) goes in X-Confirm-Spend, 0 / undefined sends no header. */
  canvasSave(body: CanvasSaveBody, spend?: number): Promise<StatusInfo>;
  /** POST /api/paid/settings {enabled, acknowledge?, dailyCap?}: turning ON without the acknowledge string answers 428. Persists on the server. */
  paidSettings(body: PaidSettingsBody): Promise<PaidSettingsResult>;

  /* ---- round 7 (BFF only, no game call) ---- */
  /** GET /api/history?team_id=ID[&snapshot=1]: snapshots the BFF keeps while it runs (>= 6 h apart); `snapshot` forces one now. */
  history(teamId: number, snapshot?: boolean): Promise<HistoryModel>;
  /** GET /api/watchlist -> {items:[...]} (the item shape is ours: domain/watchlist.ts) */
  watchlist(): Promise<{ items: unknown[] }>;
  /** PUT /api/watchlist {items} (max 200 items, 40 KB) */
  saveWatchlist(items: unknown[]): Promise<unknown>;

  /* ---- round 7c: "get a team" (verified 2026-12-29, docs/API_NOTES.md 2b / 2c; all work WITHOUT a team) ---- */
  /** GET listLeagues?version=3 -> {leagueGroups:[{description:{type,...}, leagues?}], defaultLeagueType}. type 2 = international (public, with AI teams). */
  leagues(): Promise<LeaguesModel>;
  /** POST checkLeagueName with the BARE JSON string: validation only, creates nothing. {success:false, errorMessage} when the name is taken. */
  checkLeagueName(name: string): Promise<StatusInfo>;
  /** POST createLeague {leagueName, name, password?}: creates a PRIVATE league AND the owner's team (no AI teams, needs 6 teams to start). resultObjects {teamId, leagueId}. */
  createLeague(body: CreateLeagueBody): Promise<StatusInfo>;
  /** POST applyTeam {name, leagueId, leagueType: 2 | 0, password?}: type 2 = the game hands over a free AI team of that public league, renamed to `name`; type 0 = joins a friend's (private) league. resultObjects {teamId}. */
  applyTeam(body: ApplyTeamBody): Promise<StatusInfo>;
  /** POST searchLeague with exactly ONE key: {id} or {name} (name 2-40 chars). Read only, works without a team. Answer {leagues:[...], count}. */
  searchLeague(body: SearchLeagueBody): Promise<LeagueSearchModel>;

  /* ---- round 7e: betting (verified 2026-12-29, docs/API_NOTES.md 2m). Uses IN-GAME money, never X-Coins. ---- */
  /** GET betRound (team scoped): the open round of the league with my picks (yourBet 0 = none), the pot and, once played, `winners`. */
  betRound(): Promise<BetRoundModel>;
  /** GET lastBetRound: same shape for the previous round (`betRoundID: 0` and no games when there is none). */
  lastBetRound(): Promise<BetRoundModel>;
  /** POST /api/bet/place {roundId, choices:{"<gameId>": 1|2|3 for EVERY game}} with the header X-Confirm-Bet = the exact stake (maxBet). 428 carries the real price; the new round is in resultObjects.betRound. */
  placeBet(body: PlaceBetBody, stake: number): Promise<PlaceBetResult>;
}

/** 1 = home win, 2 = draw (X), 3 = away win (the game's own codes). */
export type BetChoice = 1 | 2 | 3;
export interface PlaceBetBody {
  roundId: number;
  choices: Record<string, BetChoice>;
}
export interface BetTotals {
  Home?: number;
  Draw?: number;
  Away?: number;
}
/** A game of a bet round. The scores appear once it is played (same Score object as elsewhere; read tolerantly in domain/bets.ts). */
export interface BetGame {
  gameId: number;
  /** 0 = no bet, 1 = home, 2 = draw, 3 = away */
  yourBet: number;
  db?: number;
  homeTeam: TeamRef;
  awayTeam: TeamRef;
  totalBets?: BetTotals;
  date: string;
  played?: boolean;
  homeTeamScore?: Score | number;
  awayTeamScore?: Score | number;
}
export interface BetWinner {
  place: number;
  rights?: number;
  amount: number;
  team: { id?: number; name?: string } | string | number | null;
}
export interface BetRoundModel {
  betRoundID: number;
  league?: { leagueId?: number; name?: string };
  /** deadline: the game stops taking bets at this moment */
  betStop: string;
  round: number;
  betable: boolean;
  roundPlayed: boolean;
  pot: number;
  maxWin: number;
  /** the stake, fixed by the game */
  maxBet: number;
  betCount: number;
  games: BetGame[];
  winners?: BetWinner[];
}
/** Answer of POST /api/bet/place: the game's own StatusInfo, the refreshed round inside resultObjects.betRound. */
export interface PlaceBetResult {
  success: boolean;
  errorMessage?: string;
  infoMessage?: string;
  resultObjects?: { betRound?: BetRoundModel } & Record<string, unknown>;
}

export type SearchLeagueBody = { id: number } | { name: string };
export interface LeagueSearchModel {
  leagues: LeagueInfo[];
  count?: number;
}

export interface LeagueDescription {
  type: number; // 2 international, 1 official, 0 friends (Facebook)
  available?: boolean;
  titleMessage?: string;
  infoMessage?: string;
  actionMessage?: string;
}
export interface LeagueInfo {
  leagueId: number;
  name: string;
  totalNumberOfTeams?: number;
  numberOfActiveTeams?: number;
  aiTeams?: number;
  seasonStart?: string;
  seasonEnd?: string;
  isPasswordProtected?: boolean;
  /** X-Coins the league costs (0 = free) */
  xcoins?: number;
  /** name of the manager who owns the league (searchLeague) */
  owner?: string;
  season?: number;
}
export interface LeagueGroup {
  description: LeagueDescription;
  leagues?: LeagueInfo[];
  statusCode?: number;
}
export interface LeaguesModel {
  leagueGroups: LeagueGroup[];
  defaultLeagueType?: number;
}
/** Body of applyTeam: nothing else is ever sent (the BFF refuses unknown fields). leagueType 2 = public international league, 0 = a friend's league found with searchLeague. */
export type ApplyTeamBody =
  | { name: string; leagueId: number; leagueType: 0 | 2; password?: string }
  /** official league (verified 2026-12-29): NO leagueId, the game picks the league and hands over a team at once */
  | { name: string; leagueType: 1; leagueId?: undefined; password?: undefined };
export interface CreateLeagueBody {
  leagueName: string;
  name: string;
  password?: string;
}

/** One player of a history snapshot: id, name, age, skill, form, lineup slot, preferred position (short keys, like the BFF stores them). */
export interface HistoryPlayer {
  id: number;
  n: string;
  age: number;
  skill: number;
  form: number;
  slot: number;
  pos: number;
}
export interface HistoryPointRaw {
  at: string;
  day: string;
  funds: number;
  bids: number;
  players: HistoryPlayer[];
}
export interface HistoryModel {
  teamId: number;
  series: HistoryPointRaw[];
}

export const PAID_ACK = 'X-COINS-CAN-HAVE-REAL-MONEY-VALUE';
export interface PaidSettingsBody {
  enabled: boolean;
  acknowledge?: string;
  dailyCap?: number;
}
export interface PaidSettingsResult {
  paidActions: boolean;
  paidForcedByServer: boolean;
  paidDailyCap: number;
}

/** GET /api/wallet. `xcoins` / `econ` are null when the game did not send the header. */
export interface WalletInfo {
  xcoins: number | null;
  econ: number | null;
  paidActions: boolean;
  /** true when the server environment forces paid actions ON: the switch in Conta is then read only */
  paidForcedByServer?: boolean;
  paidDailyCap: number;
  spentToday: number;
}
export interface PressWriteBody {
  title: string;
  content: string;
}
export interface PressCommentBody {
  pressId: number;
  text: string;
}
export interface ChangePlayerNameBody {
  playerId: number;
  name: string;
}
export interface CanvasOptionItem {
  id: number;
  cost: number;
  unlocked: boolean;
}
export interface CanvasGroup {
  type: number;
  name: string;
  /** the ONLY colours the game accepts for this part */
  colorIds: number[];
  items: CanvasOptionItem[];
}
export interface CanvasOptions {
  type: number;
  items: { type: number; id: number; colorId: number | null; rgb: number[] | null }[];
  groups: CanvasGroup[];
  colors: { id: number; r: number; g: number; b: number }[];
}
export interface CanvasSaveBody {
  type: number;
  items: { type: number; id: number; colorId?: number }[];
}

export interface EditTeamInfo {
  id: number;
  name: string;
  arena?: string;
  fanclub?: string;
  nameChangeAllowed: boolean;
  nameChangeReason: string;
}

/** Body of POST updateTeam (EditTeamInfo of the original app): all three fields are always sent. */
export interface UpdateTeamBody {
  name: string;
  arena: string;
  fanclub: string;
}

export interface HireStaffBody {
  id: number;
  name: string;
  period: number;
}
