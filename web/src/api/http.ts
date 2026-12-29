import type {
  HistoryModel,
  PaidSettingsResult,
  CanvasOptions,
  WalletInfo,
  GameLineups,
  ApplyTeamBody,
  CreateLeagueBody,
  BetRoundModel,
  PlaceBetBody,
  PlaceBetResult,
  LeaguesModel,
  LeagueSearchModel,
  SearchLeagueBody,
  BidsRaw,
  CompareTeamsModel,
  MaybeLocked,
  NewGamesModel,
  PlayerLeagueStats,
  PlayerProfile,
  TeamSquadModel,
  EconomyModel,
  FixtureModel,
  XiManagerApi,
  EditTeamInfo,
  GameFull,
  HireStaffBody,
  MarketFilter,
  MarketPage,
  MyLastGames,
  SessionInfo,
  SquadModel,
  StandingsModel,
  StatusInfo,
  TacticsModel,
} from './types';
import { transport } from './transport';

export class ApiError extends Error {
  status: number;
  /** the parsed JSON body of the failed answer (e.g. {error, price, xcoins} of a 428), when there was one */
  data?: unknown;
  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

/**
 * The game itself answers 401 `{"Message":"An error has occurred."}` to calls the account may not make (for example `leagueAdmin` of a
 * league where the owner is not the admin). That is NOT "you are logged out": only the BFF's own 401 (`{error: ...}`) ends the session.
 * (Owner report 2026-12-29: opening the account page logged him out because of `leagueAdmin`.)
 */
export const isGame401 = (json: unknown): boolean => {
  const j = json as { error?: unknown; Message?: unknown } | undefined;
  return typeof j?.Message === 'string' && typeof j?.error !== 'string';
};

/** Listeners are told when the BFF says we are not logged in (HTTP 401). */
const unauthorizedListeners = new Set<() => void>();
export function onUnauthorized(fn: () => void): () => void {
  unauthorizedListeners.add(fn);
  return () => unauthorizedListeners.delete(fn);
}

async function request<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown, extraHeaders?: Record<string, string>): Promise<T> {
  let res: Response;
  try {
    res = await transport(path, {
      method,
      headers: body === undefined && !extraHeaders ? undefined : { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(extraHeaders ?? {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'network');
  }
  const text = await res.text();
  let json: unknown = undefined;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    /* non-JSON body */
  }
  if (res.status === 401 && (json as { locked?: boolean } | undefined)?.locked) {
    window.dispatchEvent(new Event('xi-manager:locked'));
  } else if (res.status === 401 && !path.startsWith('/api/session/login') && !path.startsWith('/api/gate') && !isGame401(json)) {
    unauthorizedListeners.forEach((fn) => fn());
  }
  // The game sometimes answers `{success:true, errorMessage:"Your bid is lower than the minimum bid ..."}` (seen live on placeBid: nothing was done).
  // A non-empty errorMessage is a failure, whatever `success` says.
  if (json && typeof json === 'object' && (json as { success?: unknown }).success === true && typeof (json as { errorMessage?: unknown }).errorMessage === 'string' && (json as { errorMessage: string }).errorMessage.trim() !== '') {
    (json as { success: boolean }).success = false;
  }
  if (!res.ok) {
    const j = json as { error?: string; errorMessage?: string; Message?: string } | undefined;
    throw new ApiError(res.status, j?.error ?? j?.errorMessage ?? j?.Message ?? `HTTP ${res.status}`, json);
  }
  return json as T;
}

const x = (p: string) => `/api/x/${p}`;

export const httpApi: XiManagerApi = {
  session: () => request<SessionInfo>('GET', '/api/session'),
  login: (username, password, remember) => request<SessionInfo>('POST', '/api/session/login', remember === undefined ? { username, password } : { username, password, remember }),
  logout: () => request<SessionInfo>('POST', '/api/session/logout', {}),
  setTeam: (teamId) => request<SessionInfo>('POST', '/api/session/team', { teamId }),
  squad: () => request<SquadModel>('GET', x('squad')),
  updateSquad: (m) => request<StatusInfo>('POST', x('updateSquad'), m),
  tactics: () => request<TacticsModel>('GET', x('tactics')),
  updateTactics: (m) => request<StatusInfo>('POST', x('updateTactics'), m),
  fixture: () => request<FixtureModel>('GET', x('fixture')),
  standings: () => request<StandingsModel>('GET', x('leagueStandings')),
  myLastGames: () => request<MyLastGames>('GET', x('myLastGames')),
  economy: () => request<EconomyModel>('GET', x('economy')),
  gameFull: (id) => request<GameFull>('GET', x(`gameFull?game_id=${encodeURIComponent(String(id))}`)),
  gameLineups: (id) => request<GameLineups>('GET', x(`gameLineups?game_id=${encodeURIComponent(String(id))}`)),
  newGames: () => request<NewGamesModel>('GET', x('newGames')),
  bids: () => request<BidsRaw>('GET', x('bids')),
  transferList: (f: MarketFilter) => request<MarketPage>('POST', x('transferList'), f),
  placeBid: (transferId, amount) => request<StatusInfo>('POST', x('placeBid'), { transferId, amount }),
  sellPlayer: (playerId, sellAmount) => request<StatusInfo>('POST', x('sellPlayer'), { playerId, sellAmount }),
  playerProfile: (id) => request<MaybeLocked<PlayerProfile>>('GET', x(`playerProfile?player_id=${encodeURIComponent(String(id))}`)),
  playerLeagueStats: (id) => request<MaybeLocked<PlayerLeagueStats>>('GET', x(`playerLeagueStats?player_id=${encodeURIComponent(String(id))}`)),
  shirtNumbers: () => request<number[]>('GET', x('shirtNumbers')),
  changeShirtNumber: (profile) => request<StatusInfo>('POST', x('changeShirtNumber'), profile), // the WHOLE edited playerProfile, like the original app
  teamSquad: (id) => request<TeamSquadModel>('GET', x(`teamSquad?team_id=${encodeURIComponent(String(id))}`)),
  compareTeams: (a, b) => request<CompareTeamsModel>('GET', x(`compareTeams?team1_id=${encodeURIComponent(String(a))}&team2_id=${encodeURIComponent(String(b))}`)),
  lastFive: (id) => request<MaybeLocked<unknown>>('GET', x(`lastFive?team_id=${encodeURIComponent(String(id))}`)),
  teamStats: (id) => request<MaybeLocked<unknown>>('GET', x(`teamStats?team_id=${encodeURIComponent(String(id))}`)),
  playerForm: (id) => request<MaybeLocked<unknown>>('GET', x(`playerForm?player_id=${encodeURIComponent(String(id))}`)),
  leagueStats: (type) => request<MaybeLocked<unknown>>('GET', x(`leagueStats?type=${encodeURIComponent(String(type))}`)),
  leaguePlayerStats: (type) => request<MaybeLocked<unknown>>('GET', x(`leaguePlayerStats?type=${encodeURIComponent(String(type))}`)),
  staffList: () => request<unknown>('GET', x('staffList')),
  staffProfile: (id) => request<unknown>('GET', x(`staffProfile?staff_id=${encodeURIComponent(String(id))}`)),
  hireStaff: (body: HireStaffBody) => request<StatusInfo>('POST', x('hireStaff'), body),
  editTeam: () => request<EditTeamInfo>('GET', x('editTeam')),
  substitutions: (gameId) => request<unknown>('GET', x(`substitutions?game_id=${encodeURIComponent(String(gameId))}`)),
  updateSubstitutions: (model) => request<StatusInfo>('POST', x('updateSubstitutions'), model), // the WHOLE model
  cup: () => request<unknown>('GET', x('cup')),
  leagueLog: () => request<unknown>('GET', x('leagueLog')),
  transferHistory: () => request<unknown>('GET', x('transferHistory')),
  youth: () => request<unknown>('GET', x('youth')),
  saveYouthAcademy: (model) => request<StatusInfo>('POST', x('saveYouthAcademy'), model), // the WHOLE youth model
  promoteYouth: (playerId) => request<StatusInfo>('POST', x('promoteYouth'), playerId), // BARE JSON integer
  checkSponsorActivity: () => request<unknown>('GET', x('checkSponsorActivity')),
  sponsorActivity: (model) => request<StatusInfo>('POST', x('sponsorActivity'), model), // VERIFIED: the checkSponsorActivity model as received ({} also works)
  pressList: () => request<unknown>('GET', x('pressList')),
  teamLog: (group) => request<unknown>('GET', x(`teamLog?group=${encodeURIComponent(String(group))}`)),
  teamMenuItems: () => request<unknown>('GET', x('teamMenuItems')),
  readNotifications: (group) => request<StatusInfo>('POST', x('readNotifications'), group), // VERIFIED: bare integer = the group id
  trainPlayer: (playerIds) => request<StatusInfo>('POST', x('trainPlayer'), playerIds), // VERIFIED: a JSON ARRAY of playerIds
  updateTeam: (body) => request<StatusInfo>('POST', x('updateTeam'), body), // VERIFIED: {name, arena, fanclub}
  leagueAdmin: (pageIndex = 0) => request<unknown>('GET', x(`leagueAdmin?page_index=${encodeURIComponent(String(pageIndex))}`)),
  answerTeamNameChange: (application) => request<StatusInfo>('POST', x('answerTeamNameChange'), application), // VERIFIED: the application as received + accepted
  wallet: () => request<WalletInfo>('GET', '/api/wallet'),
  pressWrite: (body) => request<StatusInfo>('POST', x('press'), body), // PUBLIC: {title, content}
  pressComment: (body) => request<StatusInfo>('POST', x('pressComment'), body), // PUBLIC: {pressId, text}
  kudos: (pressId) => request<StatusInfo>('POST', x(`kudos?press_id=${encodeURIComponent(String(pressId))}`), pressId), // PUBLIC: the id in the query AND as the bare JSON body
  buyTacticsReport: (gameId) => request<unknown>('POST', x('buyTacticsReport'), gameId), // bare integer, 35 000 game money
  transfer: (transferId) => request<unknown>('GET', x(`transfer?ptid=${encodeURIComponent(String(transferId))}`)),
  evaluate: (transferId) => request<unknown>('POST', x('evaluate'), transferId), // bare integer, game money
  hireStaffPaid: (body, spend) => request<StatusInfo>('POST', '/api/paid/hireStaff', body, { 'X-Confirm-Spend': String(spend) }),
  changePlayerName: (body, spend) => request<StatusInfo>('POST', '/api/paid/changePlayerName', body, { 'X-Confirm-Spend': String(spend) }),
  canvasOptions: (type) => request<CanvasOptions>('GET', `/api/canvas/options?type=${encodeURIComponent(String(type))}`),
  paidSettings: (body) => request<PaidSettingsResult>('POST', '/api/paid/settings', body),
  history: (teamId, snapshot) => request<HistoryModel>('GET', `/api/history?team_id=${encodeURIComponent(String(teamId))}${snapshot ? '&snapshot=1' : ''}`),
  watchlist: () => request<{ items: unknown[] }>('GET', '/api/watchlist'),
  saveWatchlist: (items) => request<unknown>('PUT', '/api/watchlist', { items }),
  leagues: () => request<LeaguesModel>('GET', x('listLeagues?version=3')), // works without a team
  checkLeagueName: (name) => request<StatusInfo>('POST', x('checkLeagueName'), name), // BARE JSON string
  createLeague: (body: CreateLeagueBody) => request<StatusInfo>('POST', x('createLeague'), body), // {leagueName, name, password?}
  applyTeam: (body: ApplyTeamBody) => request<StatusInfo>('POST', x('applyTeam'), body), // {name, leagueId, leagueType: 2 | 0, password?} or {name, leagueType: 1} (official league, no leagueId)
  searchLeague: (body: SearchLeagueBody) => request<LeagueSearchModel>('POST', x('searchLeague'), body), // read only; exactly one key: {id} or {name}
  betRound: () => request<BetRoundModel>('GET', x('betRound')),
  lastBetRound: () => request<BetRoundModel>('GET', x('lastBetRound')),
  placeBet: (body: PlaceBetBody, stake) => request<PlaceBetResult>('POST', '/api/bet/place', body, { 'X-Confirm-Bet': String(stake) }), // the exact stake (maxBet), in game money
  canvasSave: (body, spend) => request<StatusInfo>('POST', '/api/canvas/save', body, spend !== undefined && spend > 0 ? { 'X-Confirm-Spend': String(spend) } : undefined),
};
