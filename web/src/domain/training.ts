// Training camp (round 6d, VERIFIED on the real game 2026-12-29, docs/API_NOTES.md 2i):
//   POST trainPlayer, body = a JSON ARRAY of playerIds, e.g. [16762508]; cost = squad.trainingCost (25 000) PER player in game money;
//   answer {success:true, resultObjects:{boostDate:"2026-12-30T11:00:00+01:00"}}: the form boost lands at boostDate.
//   squad.trainingDuration (20) is kept as information only: the game does not say the unit.
// Only players of the active team can be sent (the list comes from GET squad).
import type { StatusInfo } from '../api/types';

/** At most 18 players per order (the whole squad of the real game). */
export const TRAIN_MAX = 18;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** How many players the funds allow (never more than TRAIN_MAX); null when the cost or the funds are unknown. */
export function maxAffordable(funds: number | null, cost: number | null): number | null {
  if (funds === null || cost === null || cost <= 0) return null;
  return Math.max(0, Math.min(TRAIN_MAX, Math.floor(funds / cost)));
}

export const totalCost = (count: number, cost: number): number => count * cost;

export type TrainBlock = 'noCost' | 'max' | 'funds';

/** Why ONE MORE player cannot be selected now (null = he can). The screen disables the checkbox with this reason. */
export function selectBlock(selected: number, cost: number | null, funds: number | null): TrainBlock | null {
  if (cost === null || cost <= 0) return 'noCost';
  if (selected + 1 > TRAIN_MAX) return 'max';
  if (funds !== null && (selected + 1) * cost > funds) return 'funds';
  return null;
}

/** Body of POST trainPlayer: a plain array of integers (no object around it). Throws for an empty / too long / foreign / duplicated list. */
export function trainBody(ids: number[], own: number[]): number[] {
  if (ids.length < 1 || ids.length > TRAIN_MAX) throw new Error(`Train 1 to ${TRAIN_MAX} players (got ${ids.length}).`);
  const mine = new Set(own);
  const seen = new Set<number>();
  for (const id of ids) {
    if (!Number.isInteger(id)) throw new Error(`Invalid player id: ${id}`);
    if (!mine.has(id)) throw new Error(`Player ${id} is not in your squad.`);
    if (seen.has(id)) throw new Error(`Player ${id} is listed twice.`);
    seen.add(id);
  }
  return [...ids];
}

/** `resultObjects.boostDate` of the answer (ISO string as sent by the game), or null. */
export function boostDateOf(res: StatusInfo): string | null {
  const ro = res.resultObjects;
  if (!isObj(ro) || typeof ro.boostDate !== 'string') return null;
  return Number.isNaN(new Date(ro.boostDate).getTime()) ? null : ro.boostDate;
}

/* ------------------------------ "Treino encomendado" chip ------------------------------ */

const KEY = (teamId: number) => `xi-manager.training.${teamId}`;

export interface TrainingOrder {
  /** boostDate as sent by the game */
  until: string;
  players: number;
}

export function saveOrder(teamId: number, order: TrainingOrder): void {
  try {
    localStorage.setItem(KEY(teamId), JSON.stringify(order));
  } catch {
    /* storage unavailable */
  }
}

/** The last order of this team while its boost date is still in the future; otherwise null (and the entry is dropped). */
export function activeOrder(teamId: number, now: number = Date.now()): TrainingOrder | null {
  try {
    const raw = localStorage.getItem(KEY(teamId));
    if (!raw) return null;
    const v: unknown = JSON.parse(raw);
    if (isObj(v) && typeof v.until === 'string' && typeof v.players === 'number' && new Date(v.until).getTime() > now) return { until: v.until, players: v.players };
    localStorage.removeItem(KEY(teamId));
  } catch {
    /* unreadable: no chip */
  }
  return null;
}
