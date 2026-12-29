// In-memory mock of the BFF, serving sanitised fixtures (see fixtures/README.md). Enabled with VITE_MOCK=1.
// Behaviour copied from confirmed upstream facts: write results are {success, errorMessage?}; selling below
// 13 players returns the real upstream message; bids are reserved from the balance immediately.
import squadFx from '../../fixtures/squad.json';
import tacticsFx from '../../fixtures/tactics.json';
import economyFx from '../../fixtures/economy.json';
import standingsFx from '../../fixtures/standings.json';
import lastGamesFx from '../../fixtures/myLastGames.json';
import gameFullFx from '../../fixtures/gameFull.json';
import marketFx from '../../fixtures/market.json';
import lineupsFx from '../../fixtures/gameLineups.json';
import profileFx from '../../fixtures/playerProfile.json';
import playerLeagueStatsFx from '../../fixtures/playerLeagueStats.json';
import teamSquadFx from '../../fixtures/teamSquad.json';
import compareFx from '../../fixtures/compareTeams.json';
import teamStatsFx from '../../fixtures/teamStats.json';
import lastFiveFx from '../../fixtures/lastFive.json';
import playerFormFx from '../../fixtures/playerForm.json';
import leagueStatsFx from '../../fixtures/leagueStats.json';
import staffFx from '../../fixtures/staff.json';
import substitutionsFx from '../../fixtures/substitutions.json';
import youthFx from '../../fixtures/youth.json';
import sponsorFx from '../../fixtures/sponsor.json';
import cupFx from '../../fixtures/cup.json';
import leagueLogFx from '../../fixtures/leagueLog.json';
import transferHistoryFx from '../../fixtures/transferHistory.json';
import pressFx from '../../fixtures/pressList.json';
import teamLogFx from '../../fixtures/teamLog.json';
import teamMenuFx from '../../fixtures/teamMenuItems.json';
import { ApiError } from './http';
import { MIN_SQUAD } from '../domain/lineup';
import type {
  BetGame,
  BetRoundModel,
  PlaceBetResult,
  Score,
  CompareTeamsModel,
  MaybeLocked,
  PlayerLeagueStats,
  PlayerProfile,
  TeamSquadModel,
  EconomyModel,
  FixtureModel,
  XiManagerApi,
  Game,
  GameFull,
  GameLineups,
  HistoryPointRaw,
  LeagueInfo,
  LeagueSearchModel,
  LeaguesModel,
  MarketFilter,
  MarketPage,
  MarketPlayer,
  MyLastGames,
  SessionInfo,
  SessionTeam,
  SquadModel,
  StandingsModel,
  StatusInfo,
  TacticsModel,
  TeamRef,
} from './types';

const clone = <T>(x: T): T => structuredClone(x);

/** What the game would reveal after evaluating a market player (mock: derived from the listed player). */
function mockEvaluation(p: { skill: number; price: number; specialSkills: number[] }) {
  return { evaluatedPlayer: { confirmedSkill: p.skill, avgPrice: Math.round(p.price * 1.1), maxBidPrice: Math.round(p.price * 1.5), compatText: 'Works best with a 4-4-2 and a playmaker.', compatAngle: 120, specialSkills: p.specialSkills.slice(0, 2) } };
}

/** Shield (1) and kit (2) canvases of the mock: free options, paid ones (cost 8, locked) and 22 colours per part, like the real game. */
interface MockCanvas {
  items: { type: number; id: number; colorId: number | null; rgb: number[] | null }[];
  groups: { type: number; name: string; colorIds: number[]; items: { id: number; cost: number; unlocked: boolean }[] }[];
  colors: { id: number; r: number; g: number; b: number }[];
}
function newCanvas(type: number): MockCanvas {
  const colors = Array.from({ length: 30 }, (_, i) => {
    const h = (i * 12) % 360;
    const f = (n: number) => {
      const k = (n + h / 30) % 12;
      return Math.round(255 * (0.5 - 0.35 * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return { id: i + 1, r: f(0), g: f(8), b: f(4) };
  });
  const opts = (first: number, n: number, paid: number[]) => Array.from({ length: n }, (_, i) => ({ id: first + i, cost: paid.includes(i) ? 8 : 0, unlocked: !paid.includes(i) }));
  const names = type === 1 ? ['Base', 'Pattern', 'Symbol', 'Ribbon'] : ['Shirt', 'Shirt pattern', 'Shorts', 'Shorts pattern'];
  const counts = type === 1 ? [8, 7, 15, 9] : [8, 8, 6, 8];
  const groups = names.map((name, gi) => ({ type: (type === 1 ? 100 : 200) + gi + 1, name, colorIds: colors.slice(gi, gi + 22).map((c) => c.id), items: opts((type === 1 ? 80 : 120) + gi * 20, counts[gi], gi === 0 ? [7] : gi === 2 ? [13, 14] : []) }));
  const items = groups.map((g) => ({ type: g.type, id: g.items[0].id, colorId: g.colorIds[0], rgb: [colors[g.colorIds[0] - 1].r, colors[g.colorIds[0] - 1].g, colors[g.colorIds[0] - 1].b] as number[] | null }));
  return { items, groups, colors };
}
const asModel = <T>(x: unknown): T => clone(x) as T;

const TEAMS: SessionTeam[] = [
  { id: 1000001, name: 'Rovers United', leagueId: 300001, leagueName: 'Zupra League 71' },
  { id: 1000002, name: 'Rovers FC', leagueId: 1000005, leagueName: 'Rovers Test League' },
];

/** Next 20:00 local time (today if still in the future). */
export function nextKickoff(now: Date = new Date()): Date {
  const d = new Date(now);
  d.setHours(20, 0, 0, 0);
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
  return d;
}

const teamName = (id: number): string => (standingsFx.standings.entries as { teamId: number; teamName: string }[]).find((e) => e.teamId === id)?.teamName ?? `Team #${id}`;

const locked = (title: string, type: number) => ({ requiredStaff: { id: type, name: 'Staff', type, title, hired: false, info: 'Mock: staff-gated data (not available in XI Manager)' } });

function leagueTeams(): TeamRef[] {
  return (standingsFx.standings.entries as { teamId: number; teamName: string; ai: boolean }[]).map((e) => ({ id: e.teamId, name: e.teamName, ai: e.ai, leagueId: 300001 }));
}

/** Double round robin (circle method), one round per day at 20:00, starting at the next kickoff. */
export function buildFixture(now: Date = new Date()): FixtureModel {
  const teams = leagueTeams();
  const n = teams.length;
  const start = nextKickoff(now);
  const rounds: FixtureModel['rounds'] = [];
  let gameId = 24348500;
  const ids = teams.map((_, i) => i);
  for (let leg = 0; leg < 2; leg++) {
    const arr = [...ids];
    for (let r = 0; r < n - 1; r++) {
      const when = new Date(start);
      when.setDate(start.getDate() + leg * (n - 1) + r);
      const games: Game[] = [];
      for (let i = 0; i < n / 2; i++) {
        let h = arr[i];
        let a = arr[n - 1 - i];
        if ((leg + r + i) % 2 === 1) [h, a] = [a, h];
        if (leg === 1) [h, a] = [a, h];
        games.push({ gameId: gameId++, date: when.toISOString(), played: false, homeTeam: teams[h], awayTeam: teams[a], round: leg * (n - 1) + r + 1 });
      }
      rounds.push({ name: String(leg * (n - 1) + r + 1), games, played: false });
      arr.splice(1, 0, arr.pop() as number);
    }
  }
  return { rounds };
}

/** Public leagues of the mock "Play now" list (shape of listLeagues?version=3). The password of the protected one is MOCK_LEAGUE_PASSWORD; the paid one is never usable. */
export const MOCK_LEAGUE_PASSWORD = 'pass1234';
const mockLeagues = (): LeaguesModel => ({
  leagueGroups: [
    {
      description: { type: 2, available: true, titleMessage: 'international', infoMessage: 'Play with people around the world. 3 matches / week', actionMessage: 'Play now' },
      leagues: [
        { leagueId: 300001, name: 'Zupra League 71', totalNumberOfTeams: 10, numberOfActiveTeams: 10, aiTeams: 6, seasonStart: '2026-12-29T20:00:00+01:00', seasonEnd: '2027-01-15T20:00:00+01:00', isPasswordProtected: false, xcoins: 0 },
        { leagueId: 366542, name: 'Zupra League 72', totalNumberOfTeams: 10, numberOfActiveTeams: 8, aiTeams: 4, seasonStart: '2026-12-30T20:00:00+01:00', seasonEnd: '2027-01-16T20:00:00+01:00', isPasswordProtected: true, xcoins: 0 },
        { leagueId: 366543, name: 'Gold Cup League', totalNumberOfTeams: 10, numberOfActiveTeams: 10, aiTeams: 5, seasonStart: '2026-12-29T20:00:00+01:00', seasonEnd: '2027-01-15T20:00:00+01:00', isPasswordProtected: false, xcoins: 20 },
      ],
      statusCode: 0,
    },
    { description: { type: 0, available: false, titleMessage: 'friends', infoMessage: 'Connect with Facebook and play with friends', actionMessage: 'Join/Create' }, statusCode: 2 },
    { description: { type: 1, available: true, titleMessage: 'official', infoMessage: 'Compete in an official league. 1 match / week', actionMessage: 'Request a team' }, statusCode: 0 },
  ],
  defaultLeagueType: 0,
});

/** Private leagues a friend could have made (found with searchLeague): one open, one with MOCK_LEAGUE_PASSWORD, one that costs X-Coins (never usable). */
const MOCK_FRIEND_LEAGUES: LeagueInfo[] = [
  { leagueId: 463501, name: 'Amigos do Rovers', owner: 'rovers', totalNumberOfTeams: 10, numberOfActiveTeams: 3, aiTeams: 0, seasonStart: '2027-01-05T20:00:00+01:00', seasonEnd: '2027-02-05T20:00:00+01:00', isPasswordProtected: false, xcoins: 0 },
  { leagueId: 463502, name: 'Liga dos Cunhados', owner: 'cunhado', totalNumberOfTeams: 10, numberOfActiveTeams: 5, aiTeams: 0, seasonStart: '2027-01-05T20:00:00+01:00', seasonEnd: '2027-02-05T20:00:00+01:00', isPasswordProtected: true, xcoins: 0 },
  { leagueId: 463503, name: 'Amigos Premium', owner: 'vip', totalNumberOfTeams: 10, numberOfActiveTeams: 2, aiTeams: 0, isPasswordProtected: false, xcoins: 10 },
];

interface MockOptions {
  latency?: number;
  authenticated?: boolean;
  /** start with an account that has no team at all (the "get a team" flow) */
  noTeams?: boolean;
}

export function createMockApi(opts: MockOptions = {}): XiManagerApi & { _state: () => unknown } {
  const latency = opts.latency ?? 200;
  const wait = () => (latency > 0 ? new Promise<void>((r) => setTimeout(r, latency)) : Promise.resolve());
  const persist = typeof localStorage !== 'undefined' && opts.authenticated === undefined;
  let authed = opts.authenticated ?? (persist && localStorage.getItem('xi-manager.mock.auth') === '1');
  let activeTeamId = opts.noTeams ? 0 : TEAMS[0].id;
  // Round 7c: teams made by applyTeam / createLeague live per mock instance (the module-level TEAMS stay untouched).
  const extraTeams: SessionTeam[] = [];
  const allTeams = (): SessionTeam[] => [...(opts.noTeams ? [] : TEAMS), ...extraTeams];
  const leagueNames = new Set<string>(['rovers test league', 'zupra league 71']);
  const writeCounts = { applyTeam: 0, createLeague: 0, checkLeagueName: 0, searchLeague: 0 };
  const MAX_TEAMS = 3;

  const squads = new Map<number, SquadModel>();
  const tactics = new Map<number, TacticsModel>();
  const economies = new Map<number, EconomyModel>();
  const now = new Date();
  const fixture = buildFixture(now);

  function squadFor(id: number): SquadModel {
    let s = squads.get(id);
    if (!s) {
      s = asModel<SquadModel>(squadFx);
      const t = allTeams().find((x) => x.id === id) ?? TEAMS[0];
      s.team = { ...s.team, id: t.id, name: t.name, leagueId: t.leagueId };
      if (id === TEAMS[0].id) {
        const g = fixture.rounds[0].games.find((x) => x.homeTeam.id === id || x.awayTeam.id === id);
        if (g) s.game = clone(g);
      } else {
        delete s.game;
      }
      squads.set(id, s);
    }
    return s;
  }
  function tacticsFor(id: number): TacticsModel {
    let t = tactics.get(id);
    if (!t) {
      t = asModel<TacticsModel>(tacticsFx);
      t.teamId = id;
      tactics.set(id, t);
    }
    return t;
  }
  function economyFor(id: number): EconomyModel {
    let e = economies.get(id);
    if (!e) {
      e = asModel<EconomyModel>(economyFx);
      economies.set(id, e);
    }
    return e;
  }

  function sessionInfo(): SessionInfo {
    const teams = allTeams();
    if (teams.length > 0 && !teams.some((t) => t.id === activeTeamId)) activeTeamId = teams[0].id; // like the BFF: first team when none is active
    return authed ? { authenticated: true, username: 'demo', teams: clone(teams), ...(teams.length > 0 ? { activeTeamId } : {}) } : { authenticated: false, teams: [] };
  }
  function requireAuth() {
    if (!authed) throw new ApiError(401, 'not logged in');
  }

  // Staff: the three trials start hired (like the real account); hiring only works for a period of the cost-0 option.
  type MockStaff = { id: number; name: string; type: number; title: string; validDate: string; hired: boolean; prices: unknown[] };
  const staff: MockStaff[] = asModel<{ staff: MockStaff[] }>(staffFx.hired).staff;

  const staffHired = (type: number): boolean => staff.some((s) => s.type === type && s.hired);
  const sold = new Set<number>();

  // Round 6: planned substitutions, youth academy, notification counts (per mock session; resets on reload like the other state).
  let subsModel: Record<string, unknown> | null = null;
  const youth = clone(youthFx) as Record<string, unknown> & { youths: { player: { playerId: number } & Record<string, unknown>; deadline: string }[] };
  const promoted: Record<string, unknown>[] = [];
  const notif: Record<string, number> = { ...(teamMenuFx.notifications.entries as Record<string, number>) };
  // GET bids in the real (confirmed) shape; items carry transferId, name, price, bidLimit, deadline, skill, age, prefPlayPosition.
  type BidItem = { transferId: number; name: { fullName: string }; price: number; bidLimit: number; deadline: string; skill: number; age: number; prefPlayPosition: unknown };
  const bidList: BidItem[] = [];
  const forSaleList: BidItem[] = [];
  // Round 6d: sponsor pot, team editor (arena / fan club / name requests) and admin inbox, per mock session.
  const sponsor = { pot: (sponsorFx as { econ: number }).econ, next: new Date(now.getTime() + 20 * 3600 * 1000).toISOString(), collected: false };
  const teamEdit = new Map<number, { arena: string; fanclub: string; pending: boolean }>();
  const editFor = (id: number) => {
    let e = teamEdit.get(id);
    if (!e) {
      e = { arena: `${allTeams().find((t) => t.id === id)?.name ?? 'Team'} Arena`, fanclub: 'The Supporters', pending: false };
      teamEdit.set(id, e);
    }
    return e;
  };
  type MockApplication = { id: number; teamId: number; teamName: string; oldTeamName: string; newTeamName: string; accepted: boolean };
  const applications: MockApplication[] = [];
  const ADMIN_TEAM = TEAMS[1].id; // the private league the account created: its owner is the admin there
  // Round 6e: paid-actions switch, wallet, bought tactics reports, evaluated players, press written here, shield / kit canvases.
  const paid = { enabled: false, cap: 20, spent: 0, xcoins: 300 };
  const purchasedReports = new Map<number, unknown>();
  const evaluatedIds = new Set<number>();
  const mockPress: Record<string, unknown>[] = [];
  const canvases = new Map<number, MockCanvas>();
  const canvasOf = (type: number): MockCanvas => {
    let c = canvases.get(type);
    if (!c) {
      c = newCanvas(type);
      canvases.set(type, c);
    }
    return c;
  };
  /** the three guards of a paid call, copied from the BFF: switch on, exact price in the header, daily cap */
  function paidGuard(price: number, spend: number | undefined): void {
    if (!paid.enabled) throw new ApiError(403, 'paid actions are disabled on this server');
    if (spend !== price) throw new ApiError(428, 'confirmation required', { error: 'confirmation required', price, xcoins: paid.xcoins });
    if (paid.spent + price > paid.cap) throw new ApiError(429, `daily X-Coin cap reached (${paid.spent}/${paid.cap})`);
  }
  const charge = (price: number) => {
    paid.xcoins -= price;
    paid.spent += price;
  };
  const pressCounts = { press: 0, comments: 0, kudos: 0 };
  // Round 7: history snapshots (per team, only the first one exists until the owner asks for more) and the watchlist.
  const historyByTeam = new Map<number, HistoryPointRaw[]>();
  let watchItems: unknown[] = [];
  const snapshotNow = (teamId: number): HistoryPointRaw => {
    const e = economyFor(teamId);
    const at = new Date();
    const p: HistoryPointRaw = {
      at: at.toISOString(),
      day: `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`,
      funds: e.funds,
      bids: e.bids,
      players: squadFor(teamId)
        .playerList.filter((x) => !sold.has(x.playerId))
        .map((x) => ({ id: x.playerId, n: x.name.fullName, age: x.age, skill: x.skill, form: x.form, slot: x.lineupPosition.id, pos: x.prefPlayPosition.id })),
    };
    const list = historyByTeam.get(teamId) ?? [];
    list.push(p);
    historyByTeam.set(teamId, list);
    return p;
  };

  // Round 7e: betting. One open round per team (5 games, deadline at the next kickoff, stake 100 000 game money) and a finished "last round" with winners.
  const betRounds = new Map<number, BetRoundModel>();
  const fullScore = (n: number): Score => ({ FulltimeScore: n, HalftimeScore: 0, FulltimeChance: 0, HalftimeChance: 0, FulltimePossession: 50, HalftimePossession: 50 });
  function betRoundFor(teamId: number): BetRoundModel {
    let r = betRounds.get(teamId);
    if (!r) {
      const teams = leagueTeams();
      const date = nextKickoff(now).toISOString();
      const games: BetGame[] = Array.from({ length: 5 }, (_, i) => ({ gameId: 24_360_000 + i, yourBet: 0, db: 0, homeTeam: teams[(i * 2) % teams.length], awayTeam: teams[(i * 2 + 1) % teams.length], totalBets: { Home: 0, Draw: 0, Away: 0 }, date, played: false }));
      r = { betRoundID: 20_900, league: { leagueId: 300001, name: 'Zupra League 71' }, betStop: date, round: 2, betable: true, roundPlayed: false, pot: 0, maxWin: 400_000, maxBet: 100_000, betCount: 0, games };
      betRounds.set(teamId, r);
    }
    return r;
  }
  function lastBetRoundFor(teamId: number): BetRoundModel {
    const teams = leagueTeams();
    const me = allTeams().find((t) => t.id === teamId) ?? TEAMS[0];
    const date = new Date(nextKickoff(now).getTime() - 24 * 3600 * 1000).toISOString();
    const scores: [number, number][] = [[2, 1], [0, 0], [1, 3], [3, 0], [1, 1]];
    const mine = [1, 1, 3, 2, 2]; // 3 of 5 right
    const games: BetGame[] = scores.map(([h, a], i) => ({ gameId: 24_350_000 + i, yourBet: mine[i], db: 0, homeTeam: teams[(i * 2) % teams.length], awayTeam: teams[(i * 2 + 1) % teams.length], totalBets: { Home: 4, Draw: 2, Away: 3 }, date, played: true, homeTeamScore: fullScore(h), awayTeamScore: fullScore(a) }));
    return {
      betRoundID: 20_899,
      league: { leagueId: 300001, name: 'Zupra League 71' },
      betStop: date,
      round: 1,
      betable: false,
      roundPlayed: true,
      pot: 900_000,
      maxWin: 0,
      maxBet: 100_000,
      betCount: 9,
      games,
      winners: [
        { place: 1, rights: 1, amount: 600_000, team: { id: teams[3].id, name: teams[3].name } },
        { place: 2, rights: 1, amount: 300_000, team: { id: me.id, name: me.name } },
      ],
    };
  }

  return {
    _state: () => ({ authed, activeTeamId, sold: [...sold] }),
    async session() {
      await wait();
      return sessionInfo();
    },
    async login(username, password) {
      await wait();
      if (!username.trim() || !password) throw new ApiError(401, 'invalid credentials');
      authed = true;
      if (persist) localStorage.setItem('xi-manager.mock.auth', '1');
      return sessionInfo();
    },
    async logout() {
      await wait();
      authed = false;
      if (persist) localStorage.removeItem('xi-manager.mock.auth');
      return sessionInfo();
    },
    async setTeam(teamId) {
      await wait();
      requireAuth();
      if (!allTeams().some((t) => t.id === teamId)) throw new ApiError(400, 'unknown team');
      activeTeamId = teamId;
      return sessionInfo();
    },
    async squad() {
      await wait();
      requireAuth();
      const s = clone(squadFor(activeTeamId));
      s.playerList = s.playerList.filter((p) => !sold.has(p.playerId));
      s.trainingCost = s.trainingCost ?? 25000; // real game: 25 000 per player
      s.trainingDuration = s.trainingDuration ?? 20;
      return s;
    },
    async updateSquad(model) {
      await wait();
      requireAuth();
      squads.set(activeTeamId, clone(model));
      return { success: true };
    },
    async tactics() {
      await wait();
      requireAuth();
      return clone(tacticsFor(activeTeamId));
    },
    async updateTactics(model) {
      await wait();
      requireAuth();
      tactics.set(activeTeamId, { ...clone(model), defaultTactics: false });
      return { success: true };
    },
    async fixture() {
      await wait();
      requireAuth();
      return activeTeamId === TEAMS[0].id ? clone(fixture) : { rounds: [] };
    },
    async standings() {
      await wait();
      requireAuth();
      if (activeTeamId !== TEAMS[0].id) {
        const mine = (allTeams().find((t) => t.id === activeTeamId) ?? TEAMS[0]) as SessionTeam;
        return {
          standings: { entries: [{ position: 1, teamName: mine.name, teamId: mine.id, gamesPlayed: 0, gamesWon: 0, gamesDrawn: 0, gamesLost: 0, points: 0, goalsFor: 0, goalsAgainst: 0, goalsDiff: 0, ai: false }] },
          division: { leagueName: mine.leagueName, teamCount: 1 },
        } as StandingsModel;
      }
      return asModel<StandingsModel>(standingsFx);
    },
    async myLastGames() {
      await wait();
      requireAuth();
      if (activeTeamId !== TEAMS[0].id) return { team: { id: activeTeamId, name: 'Rovers FC' }, games: [] } as MyLastGames;
      return asModel<MyLastGames>(lastGamesFx);
    },
    async economy() {
      await wait();
      requireAuth();
      return clone(economyFor(activeTeamId));
    },
    async gameFull(gameId) {
      await wait();
      requireAuth();
      if (gameId !== gameFullFx.game.gameId) throw new ApiError(404, 'Report not available in the mock (only game 20000001 has a fixture)');
      return asModel<GameFull>(gameFullFx);
    },
    async gameLineups(gameId) {
      await wait();
      requireAuth();
      if (gameId !== gameFullFx.game.gameId) throw new ApiError(404, 'Lineups not available in the mock (only game 20000001 has a fixture)');
      return asModel<GameLineups>(lineupsFx);
    },
    async newGames() {
      await wait();
      requireAuth();
      // Demo: the latest played game is "new" until the app marks it as seen.
      const g = (lastGamesFx.games as unknown as Game[])[0];
      return { gameList: activeTeamId === TEAMS[0].id ? [clone(g)] : [] };
    },
    async bids() {
      await wait();
      requireAuth();
      return { bidsList: clone(bidList), evaluatedPlayerList: [], directBidsList: [], directOffersList: [], playersForSaleList: clone(forSaleList) };
    },
    async transferList(f: MarketFilter) {
      await wait();
      requireAuth();
      const base = asModel<MarketPage>(marketFx);
      const deadline = new Date(now.getTime() + 6 * 3600 * 1000).toISOString();
      let list: MarketPlayer[] = base.playerList.map((p) => ({ ...p, deadline }));
      if (f.position?.id) list = list.filter((p) => p.prefPlayPosition.id === f.position.id);
      list = list.filter((p) => p.age >= f.minAge && p.age <= f.maxAge && p.skill >= f.minSkill && p.skill <= f.maxSkill && p.price >= f.minPrice && p.price <= f.maxPrice);
      if (f.noSpecialSkills) list = list.filter((p) => p.specialSkills.length === 0);
      const key = f.orderBy === 2 ? 'skill' : f.orderBy === 3 ? 'price' : 'deadline';
      list.sort((a, b) => {
        const av = key === 'deadline' ? a.transferId : a[key];
        const bv = key === 'deadline' ? b.transferId : b[key];
        return f.orderByDescending ? bv - av : av - bv;
      });
      return { ...base, playerList: list, count: list.length, hasMore: false, pageIndex: f.pageIndex };
    },
    async placeBid(transferId, amount): Promise<StatusInfo> {
      await wait();
      requireAuth();
      const e = economyFor(activeTeamId);
      if (!marketFx.playerList.some((p) => p.transferId === transferId)) return { success: false, errorMessage: 'Mock: unknown transfer' };
      if (amount > e.balance) return { success: false, errorMessage: 'Mock: not enough funds' };
      e.balance -= amount;
      e.bids += amount;
      const item = marketFx.playerList.find((p) => p.transferId === transferId);
      bidList.push({ transferId, name: { fullName: item?.name.fullName ?? '?' }, price: amount, bidLimit: amount, deadline: new Date(now.getTime() + 6 * 3600 * 1000).toISOString(), skill: item?.skill ?? 0, age: item?.age ?? 0, prefPlayPosition: item?.prefPlayPosition });
      return { success: true };
    },
    async sellPlayer(playerId, sellAmount): Promise<StatusInfo> {
      await wait();
      requireAuth();
      const s = squadFor(activeTeamId);
      const count = s.playerList.filter((p) => !sold.has(p.playerId)).length;
      if (count <= MIN_SQUAD) return { success: false, errorMessage: 'You are not allowed to have less than 13 players in your squad!' };
      if (!(sellAmount > 0)) return { success: false, errorMessage: 'Mock: invalid amount' };
      const p = s.playerList.find((x) => x.playerId === playerId);
      if (!p) return { success: false, errorMessage: 'Mock: unknown player' };
      p.isOnTransfer = true;
      forSaleList.push({ transferId: 9_000_000 + playerId, name: { fullName: p.name.fullName }, price: sellAmount, bidLimit: 0, deadline: new Date(Date.now() + 24 * 3600 * 1000).toISOString(), skill: p.skill, age: p.age, prefPlayPosition: p.prefPlayPosition });
      return { success: true };
    },
    async playerProfile(playerId): Promise<MaybeLocked<PlayerProfile>> {
      await wait();
      requireAuth();
      const p = squadFor(activeTeamId).playerList.find((x) => x.playerId === playerId && !sold.has(x.playerId));
      if (!p) throw new ApiError(404, 'Mock: unknown player');
      const prof = asModel<PlayerProfile>(profileFx);
      return {
        ...prof,
        playerId: p.playerId,
        name: p.name,
        age: p.age,
        skill: p.skill,
        form: p.form,
        avgForm: p.avgForm,
        formTrend: p.formTrend,
        shirtNumber: p.shirtNumber,
        specialSkills: p.specialSkills,
        roles: p.roles,
        lineupPosition: p.lineupPosition,
        prefPlayPosition: p.prefPlayPosition,
        status: p.status,
        isOnTransfer: p.isOnTransfer,
        transferStatus: p.isOnTransfer ? { success: false, infoMessage: 'Mock: the player is already listed for sale.', resultObjects: {}, errorCode: 0 } : prof.transferStatus,
      } as PlayerProfile;
    },
    async playerLeagueStats(playerId): Promise<MaybeLocked<PlayerLeagueStats>> {
      await wait();
      requireAuth();
      void playerId;
      return asModel<PlayerLeagueStats>(playerLeagueStatsFx);
    },
    async shirtNumbers() {
      await wait();
      requireAuth();
      const used = new Set(squadFor(activeTeamId).playerList.filter((p) => !sold.has(p.playerId)).map((p) => p.shirtNumber).filter((n) => n > 0));
      return Array.from({ length: 97 }, (_, i) => i + 3).filter((n) => !used.has(n)); // 3..99 still free, like the real list
    },
    async changeShirtNumber(profile): Promise<StatusInfo> {
      await wait();
      requireAuth();
      const s = squadFor(activeTeamId);
      const p = s.playerList.find((x) => x.playerId === profile.playerId);
      if (!p) return { success: false, errorMessage: 'Mock: unknown player' };
      if (profile.shirtNumber > 0 && s.playerList.some((x) => x.playerId !== p.playerId && x.shirtNumber === profile.shirtNumber)) return { success: false, errorMessage: 'Mock: that shirt number is taken' };
      p.shirtNumber = profile.shirtNumber;
      return { success: true };
    },
    async teamSquad(teamId): Promise<TeamSquadModel> {
      await wait();
      requireAuth();
      const s = asModel<TeamSquadModel>(teamSquadFx);
      if (teamId !== s.team.id) s.team = { ...s.team, id: teamId, name: teamName(teamId) };
      return s;
    },
    async compareTeams(team1Id, team2Id): Promise<CompareTeamsModel> {
      await wait();
      requireAuth();
      const c = asModel<CompareTeamsModel>(compareFx);
      if (team2Id !== c.team2.id) {
        // the fixture is "my team vs Sentinel Sounders"; other opponents get the same numbers without history
        c.team2 = { ...c.team2, id: team2Id, name: teamName(team2Id) };
        c.pastMeetings = [];
        c.team1Wins = 0;
        c.draws = 0;
        c.team2Wins = 0;
        delete c.team1Score;
        delete c.team2Score;
      }
      if (team1Id !== c.team1.id) c.team1 = { ...c.team1, id: team1Id, name: teamName(team1Id) };
      return c;
    },
    async lastFive(teamId) {
      await wait();
      requireAuth();
      if (!staffHired(3)) return locked('Team spy', 3);
      const m = asModel<{ team: { id: number; name: string }; games: { homeTeam: { id: number }; awayTeam: { id: number } }[] }>(lastFiveFx);
      if (teamId !== m.team.id) {
        // same five games, seen from another team (mock only): swap the team of the list
        m.team = { id: teamId, name: teamName(teamId) };
      }
      for (const g of m.games as unknown as { gameId: number; tacticsReport?: unknown }[]) {
        const bought = purchasedReports.get(g.gameId);
        if (bought) g.tacticsReport = clone(bought); // round 6e: bought reports ride along in the list, like the real answer
      }
      return m;
    },
    async teamStats() {
      await wait();
      requireAuth();
      if (!staffHired(2)) return locked('Analyst', 2);
      return asModel<unknown>(teamStatsFx);
    },
    async playerForm() {
      await wait();
      requireAuth();
      if (!staffHired(1)) return locked('Economist', 1);
      return asModel<unknown>(playerFormFx);
    },
    async leagueStats(type) {
      await wait();
      requireAuth();
      if (!staffHired(2)) return locked('Analyst', 2);
      const m = (leagueStatsFx as unknown as Record<string, unknown>)[String(type)];
      if (!m) throw new ApiError(404, 'Mock: unknown leagueStats type');
      return asModel<unknown>(m);
    },
    async leaguePlayerStats() {
      await wait();
      requireAuth();
      return { entries: [], winAmount: 0 };
    },
    async staffList() {
      await wait();
      requireAuth();
      return { staff: clone(staff), level: 0 };
    },
    async staffProfile(staffId) {
      await wait();
      requireAuth();
      const s = staff.find((x) => x.id === staffId);
      if (!s) throw new ApiError(404, 'Mock: unknown staff');
      return { ...asModel<Record<string, unknown>>(staffFx.profile), id: s.id, name: s.name || 'Mock Staff', type: s.type, title: s.title };
    },
    async editTeam() {
      await wait();
      requireAuth();
      const mine = allTeams().find((t) => t.id === activeTeamId) ?? TEAMS[0];
      const e = editFor(mine.id);
      return { id: mine.id, name: mine.name, arena: e.arena, fanclub: e.fanclub, nameChangeAllowed: !e.pending, nameChangeReason: e.pending ? 'There is already a name request waiting for the league admin.' : '' };
    },
    async updateTeam(body): Promise<StatusInfo> {
      await wait();
      requireAuth();
      const mine = allTeams().find((t) => t.id === activeTeamId) ?? TEAMS[0];
      const e = editFor(mine.id);
      if (!body || typeof body.name !== 'string' || typeof body.arena !== 'string' || typeof body.fanclub !== 'string') return { success: false, errorMessage: 'Mock: malformed team info' };
      e.arena = body.arena;
      e.fanclub = body.fanclub;
      if (body.name !== mine.name) {
        if (e.pending) return { success: false, errorMessage: 'Mock: a name request is already waiting' };
        e.pending = true;
        applications.push({ id: applications.length + 1, teamId: mine.id, teamName: mine.name, oldTeamName: mine.name, newTeamName: body.name, accepted: false });
        return { success: true, infoMessage: 'The request is now sent to the league admin for approval.' };
      }
      return { success: true };
    },
    async leagueAdmin() {
      await wait();
      requireAuth();
      if (activeTeamId !== ADMIN_TEAM) return { isAdmin: false }; // a public league: no application list for me
      return { isAdmin: true, teamNameApplications: clone(applications.filter((a) => !a.accepted)) };
    },
    async answerTeamNameChange(application): Promise<StatusInfo> {
      await wait();
      requireAuth();
      const app = applications.find((a) => a.id === application.id);
      if (!app) return { success: false, errorMessage: 'Mock: unknown application' };
      const team = TEAMS.find((t) => t.id === app.teamId);
      if (application.accepted === true && team) team.name = app.newTeamName;
      editFor(app.teamId).pending = false;
      applications.splice(applications.indexOf(app), 1);
      return { success: true };
    },
    async trainPlayer(playerIds): Promise<StatusInfo> {
      await wait();
      requireAuth();
      const s = squadFor(activeTeamId);
      if (!Array.isArray(playerIds) || playerIds.length < 1 || playerIds.length > 18 || playerIds.some((id) => !s.playerList.some((p) => p.playerId === id))) return { success: false, errorMessage: 'Mock: invalid players' };
      const cost = 25000 * playerIds.length;
      const e = economyFor(activeTeamId);
      if (e.balance < cost) return { success: false, errorMessage: 'Mock: not enough funds' };
      e.balance -= cost;
      e.funds -= cost;
      return { success: true, resultObjects: { boostDate: new Date(Date.now() + 21 * 3600 * 1000).toISOString() } };
    },
    async substitutions(gameId) {
      await wait();
      requireAuth();
      const next = squadFor(activeTeamId).game;
      if (!next || next.gameId !== gameId) throw new ApiError(404, 'Mock: no upcoming game for this team');
      if (!subsModel) {
        subsModel = asModel<Record<string, unknown>>(substitutionsFx);
        subsModel.gameId = gameId;
      }
      return clone(subsModel);
    },
    async updateSubstitutions(model): Promise<StatusInfo> {
      await wait();
      requireAuth();
      const m = model as { gameId?: number; squad?: SquadModel; subs?: { playerInId: number; playerOutId: number; minute: number; type: number }[] };
      if (!m || !Array.isArray(m.subs) || !m.squad) return { success: false, errorMessage: 'Mock: malformed model' };
      const list = m.squad.playerList;
      for (const s of m.subs) {
        const out = list.find((p) => p.playerId === s.playerOutId);
        const inn = list.find((p) => p.playerId === s.playerInId);
        if (!out || out.lineupPosition.id < 1 || out.lineupPosition.id > 4) return { success: false, errorMessage: 'Mock: the player going out must be in the starting eleven.' };
        if (!inn || inn.lineupPosition.id !== 5) return { success: false, errorMessage: 'Mock: the player coming in must be on the bench.' };
      }
      subsModel = clone(model as Record<string, unknown>);
      return { success: true };
    },
    async cup() {
      await wait();
      requireAuth();
      return asModel<unknown>(cupFx);
    },
    async leagueLog() {
      await wait();
      requireAuth();
      return asModel<unknown>(leagueLogFx);
    },
    async transferHistory() {
      await wait();
      requireAuth();
      return asModel<unknown>(transferHistoryFx);
    },
    async youth() {
      await wait();
      requireAuth();
      return clone(youth);
    },
    async saveYouthAcademy(model): Promise<StatusInfo> {
      await wait();
      requireAuth();
      if (typeof model.investmentId !== 'number' || typeof model.talentTypeId !== 'number') return { success: false, errorMessage: 'Mock: malformed model' };
      youth.investmentId = model.investmentId;
      youth.talentTypeId = model.talentTypeId;
      return { success: true };
    },
    async promoteYouth(playerId): Promise<StatusInfo> {
      await wait();
      requireAuth();
      const i = youth.youths.findIndex((y) => y.player.playerId === playerId);
      if (i < 0) return { success: false, errorMessage: 'Mock: unknown youth player' };
      const e = economyFor(activeTeamId);
      if (e.balance < 30000) return { success: false, errorMessage: 'Mock: not enough funds' };
      e.balance -= 30000;
      e.funds -= 30000;
      const [y] = youth.youths.splice(i, 1);
      const s = squadFor(activeTeamId);
      s.playerList.push({
        ...(y.player as unknown as SquadModel['playerList'][number]),
        form: 10,
        avgForm: 10,
        formTrend: 3,
        shirtNumber: 0,
        lineupPosition: { id: 10, fullName: 'Not in lineup', shortName: 'O' },
        status: { text: 'The player is fit to play', type: 10, dates: [] },
        roles: { captain: false, freeKicker: false, penaltyTaker: false, playMaker: false },
      });
      promoted.push(y.player);
      return { success: true };
    },
    async checkSponsorActivity() {
      await wait();
      requireAuth();
      return { ...asModel<Record<string, unknown>>(sponsorFx), econ: sponsor.pot, nextDate: sponsor.next };
    },
    async sponsorActivity(): Promise<StatusInfo> {
      await wait();
      requireAuth();
      if (sponsor.collected || sponsor.pot <= 0) return { success: false, infoMessage: 'Next activity [DATE]', resultObjects: { DATE: sponsor.next } };
      const e = economyFor(activeTeamId);
      e.balance += sponsor.pot;
      e.funds += sponsor.pot;
      sponsor.pot = 0;
      sponsor.collected = true;
      sponsor.next = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      return { success: true };
    },
    async pressList() {
      await wait();
      requireAuth();
      const base = asModel<{ press: unknown[] }>(pressFx);
      return { ...base, press: [...clone(mockPress), ...base.press] };
    },
    async teamLog(group) {
      await wait();
      requireAuth();
      const e = (teamLogFx as unknown as Record<string, unknown>)[String(group)];
      return e ? asModel<unknown>(e) : { entries: [] };
    },
    async teamMenuItems() {
      await wait();
      requireAuth();
      return { ...asModel<Record<string, unknown>>(teamMenuFx), notifications: { entries: clone(notif) } };
    },
    async readNotifications(group): Promise<StatusInfo> {
      await wait();
      requireAuth();
      notif[String(group)] = 0;
      return { success: true };
    },
    async wallet() {
      await wait();
      requireAuth();
      return { xcoins: paid.xcoins, econ: economyFor(activeTeamId).funds, paidActions: paid.enabled, paidForcedByServer: false, paidDailyCap: paid.cap, spentToday: paid.spent };
    },
    async paidSettings(body) {
      await wait();
      requireAuth();
      if (body.enabled) {
        if (body.acknowledge !== 'X-COINS-CAN-HAVE-REAL-MONEY-VALUE') throw new ApiError(428, 'acknowledgement required', { error: 'acknowledgement required' });
        if (body.dailyCap !== undefined) {
          if (!Number.isInteger(body.dailyCap) || body.dailyCap < 1 || body.dailyCap > 200) throw new ApiError(400, 'dailyCap must be 1..200');
          paid.cap = body.dailyCap;
        }
      }
      paid.enabled = body.enabled;
      return { paidActions: paid.enabled, paidForcedByServer: false, paidDailyCap: paid.cap };
    },
    async pressWrite(body): Promise<StatusInfo> {
      await wait();
      requireAuth();
      if (pressCounts.press >= 1) throw new ApiError(429, 'daily limit reached for press (this client posts at most 1 per day)');
      if (!body.title || body.title.length > 120 || !body.content || body.content.length > 4000) throw new ApiError(400, 'bad body for press');
      pressCounts.press++;
      mockPress.unshift({ newsId: 90_000_000 + mockPress.length, newsDate: new Date().toISOString(), team: { id: activeTeamId, name: (allTeams().find((t) => t.id === activeTeamId) ?? TEAMS[0]).name }, title: body.title, content: body.content, numberOfComments: 0, comments: [], kudosCount: 0, kudosAvailable: false, official: false });
      const bonus = body.content.trim().length >= 250;
      if (bonus) {
        const e = economyFor(activeTeamId);
        e.balance += 200000;
        e.funds += 200000;
      }
      return { success: true, resultObjects: bonus ? { econ: 200000 } : {} };
    },
    async pressComment(body): Promise<StatusInfo> {
      await wait();
      requireAuth();
      if (pressCounts.comments >= 10) throw new ApiError(429, 'daily limit reached for pressComment (this client posts at most 10 per day)');
      if (!body.text || body.text.length > 500) throw new ApiError(400, 'bad body for pressComment');
      pressCounts.comments++;
      return { success: true };
    },
    async kudos(pressId): Promise<StatusInfo> {
      await wait();
      requireAuth();
      if (pressCounts.kudos >= 20) throw new ApiError(429, 'daily limit reached for kudos (this client posts at most 20 per day)');
      void pressId;
      pressCounts.kudos++;
      return { success: true };
    },
    async buyTacticsReport(gameId) {
      await wait();
      requireAuth();
      const e = economyFor(activeTeamId);
      if (!Number.isInteger(gameId) || gameId <= 0) throw new ApiError(400, 'buyTacticsReport expects a game id (integer)');
      const game = (lastFiveFx.games as { gameId: number }[]).find((g) => g.gameId === gameId);
      if (!game) return { success: false, errorMessage: 'Mock: not a played game of the opponent' };
      if (e.balance < 35000) return { success: false, errorMessage: 'Mock: not enough funds' };
      if (!purchasedReports.has(gameId)) {
        e.balance -= 35000;
        e.funds -= 35000;
        const side = (formation: number, pressure: boolean, longball: boolean, cheat: boolean) => ({ formation, playStyle: 4, aggression: 1, offence: 1, defence: 1, pressure, longball, offsideTrap: false, cheat });
        purchasedReports.set(gameId, { homeTacticsReport: side(343, gameId % 2 === 0, false, false), awayTacticsReport: side(442, false, gameId % 3 === 0, gameId % 5 === 0) });
      }
      return clone(purchasedReports.get(gameId));
    },
    async transfer(transferId) {
      await wait();
      requireAuth();
      const p = marketFx.playerList.find((x) => x.transferId === transferId);
      if (!p) throw new ApiError(404, 'Mock: unknown transfer');
      return { transferId, evaluatableStatus: { success: true }, evaluated: evaluatedIds.has(transferId), evaluationCost: 19250, ...(evaluatedIds.has(transferId) ? mockEvaluation(p) : {}) };
    },
    async evaluate(transferId) {
      await wait();
      requireAuth();
      const p = marketFx.playerList.find((x) => x.transferId === transferId);
      if (!p) return { success: false, errorMessage: 'Mock: unknown transfer' };
      const e = economyFor(activeTeamId);
      if (e.balance < 19250) return { success: false, errorMessage: 'Mock: not enough funds' };
      if (!evaluatedIds.has(transferId)) {
        e.balance -= 19250;
        e.funds -= 19250;
        evaluatedIds.add(transferId);
      }
      return mockEvaluation(p);
    },
    async changePlayerName(body, spend): Promise<StatusInfo> {
      await wait();
      requireAuth();
      const p = squadFor(activeTeamId).playerList.find((x) => x.playerId === body.playerId);
      if (!p) throw new ApiError(403, 'only players of the active team can be renamed');
      paidGuard(5, spend);
      charge(5);
      p.name = { ...p.name, fullName: body.name };
      return { success: true, resultObjects: { xcoins: paid.xcoins } };
    },
    async hireStaffPaid(body, spend): Promise<StatusInfo> {
      await wait();
      requireAuth();
      const s = staff.find((x) => x.id === body.id);
      const opt = (staffFx.profile.prices as { period: number; cost: number }[]).find((p) => p.period === body.period && p.cost > 0);
      if (!s || !opt) throw new ApiError(409, 'this option is not a paid one (or it does not exist)');
      paidGuard(opt.cost, spend);
      charge(opt.cost);
      const from = s.hired && s.validDate ? Math.max(Date.now(), new Date(s.validDate).getTime()) : Date.now(); // the days add up (verified live)
      s.hired = true;
      s.validDate = new Date(from + body.period * 86_400_000).toISOString();
      return { success: true, resultObjects: { xcoins: paid.xcoins, days: body.period } };
    },
    async canvasOptions(type) {
      await wait();
      requireAuth();
      if (![1, 2, 3].includes(type)) throw new ApiError(400, 'bad type (1 shield, 2 or 3 kit)');
      const c = canvasOf(type === 3 ? 2 : type);
      return { type, items: clone(c.items), groups: clone(c.groups), colors: clone(c.colors) };
    },
    async canvasSave(body, spend): Promise<StatusInfo> {
      await wait();
      requireAuth();
      const c = canvasOf(body.type === 3 ? 2 : body.type);
      let price = 0;
      for (const ch of body.items) {
        const g = c.groups.find((x) => x.type === ch.type);
        const opt = g?.items.find((i) => i.id === ch.id);
        if (!g || !opt) throw new ApiError(400, `unknown option ${ch.type}/${ch.id}`);
        if (ch.colorId !== undefined && !g.colorIds.includes(ch.colorId)) throw new ApiError(400, `colour ${ch.colorId} is not allowed for this part`);
        const wears = c.items.find((i) => i.type === ch.type)?.id === ch.id;
        if (opt.cost > 0 && !opt.unlocked && !wears) price += opt.cost;
      }
      if (price > 0) paidGuard(price, spend);
      for (const ch of body.items) {
        const g = c.groups.find((x) => x.type === ch.type);
        const opt = g?.items.find((i) => i.id === ch.id);
        if (opt) opt.unlocked = true;
        const cur = c.items.find((i) => i.type === ch.type);
        if (cur) {
          cur.id = ch.id;
          if (ch.colorId !== undefined) {
            cur.colorId = ch.colorId;
            const col = c.colors.find((x) => x.id === ch.colorId);
            cur.rgb = col ? [col.r, col.g, col.b] : null;
          }
        }
      }
      if (price > 0) charge(price);
      return { success: true };
    },
    async history(teamId, snapshot) {
      await wait();
      requireAuth();
      if (!allTeams().some((t) => t.id === teamId)) throw new ApiError(403, 'not one of your teams');
      if (snapshot) snapshotNow(teamId);
      return { teamId, series: clone(historyByTeam.get(teamId) ?? []) };
    },
    async watchlist() {
      await wait();
      requireAuth();
      return { items: clone(watchItems) };
    },
    async saveWatchlist(items) {
      await wait();
      requireAuth();
      if (!Array.isArray(items) || items.length > 200 || JSON.stringify(items).length > 40 * 1024) throw new ApiError(400, 'bad watchlist (max 200 items, 40 KB)');
      watchItems = clone(items);
      return { ok: true, count: watchItems.length };
    },
    async leagues() {
      await wait();
      requireAuth(); // works without a team, like the real call
      return mockLeagues();
    },
    async checkLeagueName(name): Promise<StatusInfo> {
      await wait();
      requireAuth();
      if (++writeCounts.checkLeagueName > 30) throw new ApiError(429, 'daily limit reached for checkLeagueName (this client posts at most 30 per day)');
      if (typeof name !== 'string' || name.trim().length < 3 || name.length > 40) throw new ApiError(400, 'bad body for checkLeagueName');
      if (leagueNames.has(name.trim().toLowerCase())) return { success: false, errorMessage: 'A league with that name already exists.' };
      return { success: true };
    },
    async applyTeam(body): Promise<StatusInfo> {
      await wait();
      requireAuth();
      const okName = typeof body?.name === 'string' && body.name.trim().length >= 3 && body.name.length <= 40;
      const official = body?.leagueType === 1;
      if (!okName || ![0, 1, 2].includes(body.leagueType) || (official ? body.leagueId !== undefined || body.password !== undefined : !Number.isInteger(body.leagueId)) || Object.keys(body).some((k) => !['name', 'leagueId', 'leagueType', 'password'].includes(k))) throw new ApiError(400, 'bad body for applyTeam');
      if (++writeCounts.applyTeam > 10) throw new ApiError(429, 'daily limit reached for applyTeam (this client posts at most 10 per day)');
      if (allTeams().length >= MAX_TEAMS) return { success: false, errorMessage: 'You already have the maximum number of teams (3).' };
      if (official) {
        const oid = 2_000_000 + extraTeams.length + 1;
        extraTeams.push({ id: oid, name: body.name.trim(), leagueId: 1079, leagueName: 'Final League' });
        return { success: true, resultObjects: { teamId: String(oid) } };
      }
      const pool = body.leagueType === 0 ? MOCK_FRIEND_LEAGUES : mockLeagues().leagueGroups.flatMap((g) => g.leagues ?? []); // type 2 = public list, type 0 = a friend's league
      const league = pool.find((l) => l.leagueId === (body as { leagueId?: number }).leagueId);
      if (!league) return { success: false, errorMessage: 'League not found.' };
      if ((league.xcoins ?? 0) > 0) return { success: false, errorMessage: 'This league costs X-Coins.' };
      if (league.isPasswordProtected && body.password !== MOCK_LEAGUE_PASSWORD) return { success: false, errorMessage: 'Wrong league password.' };
      const id = 2_000_000 + extraTeams.length + 1;
      extraTeams.push({ id, name: body.name.trim(), leagueId: league.leagueId, leagueName: league.name });
      return { success: true, resultObjects: { teamId: String(id) } }; // the real game answers the id as a string
    },
    async searchLeague(body): Promise<LeagueSearchModel> {
      await wait();
      requireAuth(); // read only, works without a team
      const keys = body && typeof body === 'object' ? Object.keys(body) : [];
      if (keys.length !== 1 || !['id', 'name'].includes(keys[0])) throw new ApiError(400, 'bad body for searchLeague');
      if (++writeCounts.searchLeague > 60) throw new ApiError(429, 'daily limit reached for searchLeague (this client posts at most 60 per day)');
      let found: LeagueInfo[];
      if ('id' in body) {
        if (!Number.isInteger(body.id) || body.id <= 0) throw new ApiError(400, 'bad body for searchLeague');
        found = MOCK_FRIEND_LEAGUES.filter((l) => l.leagueId === body.id);
      } else {
        if (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.length > 40) throw new ApiError(400, 'bad body for searchLeague');
        const q = body.name.trim().toLowerCase();
        found = MOCK_FRIEND_LEAGUES.filter((l) => l.name.toLowerCase().includes(q));
      }
      return { leagues: clone(found), count: found.length };
    },
    async betRound() {
      await wait();
      requireAuth();
      return clone(betRoundFor(activeTeamId));
    },
    async lastBetRound() {
      await wait();
      requireAuth();
      return clone(lastBetRoundFor(activeTeamId));
    },
    async placeBet(body, stake): Promise<PlaceBetResult> {
      await wait();
      requireAuth();
      const r = betRoundFor(activeTeamId);
      const ids = r.games.map((g) => g.gameId);
      const ch = body?.choices as Record<string, number> | undefined;
      const bad = !body || !Number.isInteger(body.roundId) || !ch || typeof ch !== 'object' || Array.isArray(ch) || Object.keys(ch).some((k) => !ids.includes(Number(k)) || ![1, 2, 3].includes(ch[k])) || ids.some((id) => !(String(id) in ch));
      if (bad) throw new ApiError(400, 'bad body for bet/place (every match needs a pick: 1, 2 or 3)');
      if (body.roundId !== r.betRoundID) throw new ApiError(409, 'the round changed, reload');
      if (r.games.some((g) => g.yourBet > 0)) throw new ApiError(409, 'you already bet in this round');
      if (!r.betable || new Date(r.betStop).getTime() <= Date.now()) throw new ApiError(409, 'betting is not open now');
      if (stake !== r.maxBet) throw new ApiError(428, 'confirmation required', { error: 'confirmation required', price: r.maxBet });
      const e = economyFor(activeTeamId);
      if (e.balance < r.maxBet) return { success: false, errorMessage: 'Mock: not enough funds' };
      e.balance -= r.maxBet;
      e.funds -= r.maxBet;
      for (const g of r.games) {
        const pick = (ch as Record<string, number>)[String(g.gameId)];
        g.yourBet = pick;
        const t = g.totalBets ?? (g.totalBets = { Home: 0, Draw: 0, Away: 0 });
        if (pick === 1) t.Home = (t.Home ?? 0) + 1;
        else if (pick === 2) t.Draw = (t.Draw ?? 0) + 1;
        else t.Away = (t.Away ?? 0) + 1;
      }
      r.betable = false;
      r.pot += r.maxBet;
      r.betCount += 1;
      return { success: true, resultObjects: { betRound: clone(r) } };
    },
    async createLeague(body): Promise<StatusInfo> {
      await wait();
      requireAuth();
      const okName = (v: unknown) => typeof v === 'string' && v.trim().length >= 3 && v.length <= 40;
      if (!okName(body?.leagueName) || !okName(body?.name) || Object.keys(body).some((k) => !['leagueName', 'name', 'password'].includes(k))) throw new ApiError(400, 'bad body for createLeague');
      if (++writeCounts.createLeague > 2) throw new ApiError(429, 'daily limit reached for createLeague (this client posts at most 2 per day)');
      if (allTeams().length >= MAX_TEAMS) return { success: false, errorMessage: 'You already have the maximum number of teams (3).' };
      if (leagueNames.has(body.leagueName.trim().toLowerCase())) return { success: false, errorMessage: 'A league with that name already exists.' };
      leagueNames.add(body.leagueName.trim().toLowerCase());
      const id = 2_000_000 + extraTeams.length + 1;
      const leagueId = 3_000_000 + extraTeams.length + 1;
      extraTeams.push({ id, name: body.name.trim(), leagueId, leagueName: body.leagueName.trim() });
      return { success: true, resultObjects: { teamId: String(id), leagueId } };
    },
    async hireStaff(body): Promise<StatusInfo> {
      await wait();
      requireAuth();
      const s = staff.find((x) => x.id === body.id);
      const free = (staffFx.profile.prices as { period: number; cost: number }[]).find((p) => p.cost === 0);
      if (!s || !free || body.period !== free.period) throw new ApiError(403, 'Mock: only the free option can be hired');
      s.hired = true;
      s.name = body.name;
      s.validDate = new Date(Date.now() + body.period * 86_400_000).toISOString();
      return { success: true };
    },
  };
}

export const mockApi = createMockApi();
