// Cup (GET cup): {season, leagueId, noRounds, noTeams, startDate, endDate, round{games[], type, played, order}, nextRound{...}, twoLegs, neutralOneLegs, cupDraw, randomFromRound, isAdmin}
// Real answer today (no cup in the league): everything 0, empty games, dates "0001-01-01".
import type { Game } from '../api/types';

export interface CupRound {
  games: Game[];
  type: number;
  played: boolean;
  order: number;
}
export interface CupData {
  season: number;
  noRounds: number;
  noTeams: number;
  startDate: string; // '' when the game sends the year-1 placeholder
  endDate: string;
  twoLegs: boolean;
  round: CupRound;
  nextRound: CupRound;
  /** true when the model carries no cup at all */
  empty: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

const realDate = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const t = new Date(v).getTime();
  return Number.isNaN(t) || new Date(t).getFullYear() < 2000 ? '' : v;
};

function round(v: unknown): CupRound {
  const o = isObj(v) ? v : {};
  const games = (Array.isArray(o.games) ? o.games : []).filter((g): g is Game => isObj(g) && isObj(g.homeTeam) && isObj(g.awayTeam) && typeof g.gameId === 'number');
  return { games, type: num(o.type), played: o.played === true, order: num(o.order) };
}

export function parseCup(raw: unknown): CupData | null {
  if (!isObj(raw)) return null;
  const r = round(raw.round);
  const next = round(raw.nextRound);
  const data: CupData = {
    season: num(raw.season),
    noRounds: num(raw.noRounds),
    noTeams: num(raw.noTeams),
    startDate: realDate(raw.startDate),
    endDate: realDate(raw.endDate),
    twoLegs: raw.twoLegs === true,
    round: r,
    nextRound: next,
    empty: false,
  };
  data.empty = data.noRounds === 0 && data.noTeams === 0 && r.games.length === 0 && next.games.length === 0;
  return data;
}
