// Youth academy (GET youth): {level, investmentId, talentTypeId, talentTypes[], investmentLevels[{id, amount, amountText}], lastestTalentText [sic], youths[{player{...}, deadline}]}
// Writes (both VERIFIED 2026-12-29):
//   POST saveYouthAcademy = the WHOLE youth model with `investmentId` / `talentTypeId` changed;
//   POST promoteYouth     = the BARE JSON integer, the youth player's `playerId` (costs 30 000 econ, squad +1).
import type { PositionRef } from '../api/types';

/** Cost of promoting a youth player, as the game's own text says (in-game money). */
export const PROMOTE_COST = 30000;
/** No squad limit is known: promotion is only refused when a limit is set here. */
export const SQUAD_LIMIT: number | null = null;

export interface YouthPlayer {
  playerId: number;
  name: { fullName: string; firstName?: string; lastName?: string };
  age: number;
  skill?: number;
  specialSkills: number[];
  prefPlayPosition: PositionRef;
}
export interface YouthEntry {
  player: YouthPlayer;
  /** ISO date: the player must be promoted before it */
  deadline: string;
}
export interface InvestmentLevel {
  id: number;
  amount: number;
  amountText: string;
}
export interface TalentType {
  id: number;
  fullName: string;
  shortName: string;
}
export interface YouthData {
  level: number;
  investmentId: number;
  talentTypeId: number;
  talentTypes: TalentType[];
  investmentLevels: InvestmentLevel[];
  latestTalentText: string;
  youths: YouthEntry[];
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

export function parseYouth(raw: unknown): YouthData | null {
  if (!isObj(raw) || !Array.isArray(raw.investmentLevels)) return null;
  const levels: InvestmentLevel[] = [];
  for (const l of raw.investmentLevels) {
    if (!isObj(l)) continue;
    const id = num(l.id);
    if (id === undefined) continue;
    levels.push({ id, amount: num(l.amount) ?? 0, amountText: typeof l.amountText === 'string' ? l.amountText : '' });
  }
  const types: TalentType[] = [];
  for (const tt of Array.isArray(raw.talentTypes) ? raw.talentTypes : []) {
    if (!isObj(tt)) continue;
    const id = num(tt.id);
    if (id === undefined) continue;
    types.push({ id, fullName: typeof tt.fullName === 'string' ? tt.fullName : String(id), shortName: typeof tt.shortName === 'string' ? tt.shortName : '' });
  }
  const youths: YouthEntry[] = [];
  for (const y of Array.isArray(raw.youths) ? raw.youths : []) {
    if (!isObj(y) || !isObj(y.player)) continue;
    const p = y.player;
    const id = num(p.playerId);
    if (id === undefined || !isObj(p.name) || typeof p.name.fullName !== 'string') continue;
    const pos = isObj(p.prefPlayPosition) ? p.prefPlayPosition : {};
    youths.push({
      player: {
        playerId: id,
        name: { fullName: p.name.fullName, firstName: typeof p.name.firstName === 'string' ? p.name.firstName : undefined, lastName: typeof p.name.lastName === 'string' ? p.name.lastName : undefined },
        age: num(p.age) ?? 0,
        skill: num(p.skill),
        specialSkills: Array.isArray(p.specialSkills) ? p.specialSkills.filter((s): s is number => typeof s === 'number') : [],
        prefPlayPosition: { id: num(pos.id) ?? 0, shortName: typeof pos.shortName === 'string' ? pos.shortName : undefined },
      },
      deadline: typeof y.deadline === 'string' ? y.deadline : '',
    });
  }
  return {
    level: num(raw.level) ?? 0,
    investmentId: num(raw.investmentId) ?? 0,
    talentTypeId: num(raw.talentTypeId) ?? 0,
    talentTypes: types,
    investmentLevels: levels,
    latestTalentText: typeof raw.lastestTalentText === 'string' ? raw.lastestTalentText : '',
    youths,
  };
}

/** Exact body of POST saveYouthAcademy: the raw model cloned, only the two ids changed (every other field travels back untouched). */
export function saveYouthBody(raw: unknown, investmentId: number, talentTypeId: number): Record<string, unknown> | null {
  if (!isObj(raw)) return null;
  const body = structuredClone(raw) as Record<string, unknown>;
  body.investmentId = investmentId;
  body.talentTypeId = talentTypeId;
  return body;
}

/** Exact body of POST promoteYouth: the bare integer (JSON number). */
export const promoteBody = (playerId: number): number => playerId;

export type PromoteBlock = 'funds' | 'limit' | null;

/** Why promotion is refused: not enough funds, or a known squad limit would be exceeded. */
export function promoteBlock(squadCount: number | null, balance: number | null, limit: number | null = SQUAD_LIMIT, cost: number = PROMOTE_COST): PromoteBlock {
  if (balance !== null && balance < cost) return 'funds';
  if (limit !== null && squadCount !== null && squadCount + 1 > limit) return 'limit';
  return null;
}
