// Evaluating a market player (POST evaluate, bare transferId, 19 250 game money seen; verified 2026-12-29).
// GET transfer?ptid=ID says whether it can be evaluated (`evaluatableStatus.success`), whether it already was (`evaluated`) and the price
// (`evaluationCost`). The answer of `evaluate` is {evaluatedPlayer:{confirmedSkill, avgPrice, maxBidPrice, compatText, compatAngle, specialSkills}}.
// Tolerant parsing: unknown or missing fields give null.

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim().length > 0 ? v : null);

export interface EvaluatedPlayer {
  confirmedSkill: number | null;
  avgPrice: number | null;
  maxBidPrice: number | null;
  compatText: string | null;
  compatAngle: number | null;
  /** the special skills the game CONFIRMED for this player (ids) */
  specialSkills: number[];
}

export function parseEvaluation(raw: unknown): EvaluatedPlayer | null {
  const src = isObj(raw) ? (isObj(raw.evaluatedPlayer) ? raw.evaluatedPlayer : isObj(raw.evaluation) ? raw.evaluation : null) : null;
  if (!src) return null;
  const skills: number[] = [];
  for (const s of Array.isArray(src.specialSkills) ? src.specialSkills : []) {
    const id = typeof s === 'number' ? s : isObj(s) ? (num(s.id) ?? num(s.specialSkillId) ?? num(s.skillId)) : null;
    if (id !== null && id > 0 && !skills.includes(id)) skills.push(id);
  }
  const out: EvaluatedPlayer = {
    confirmedSkill: num(src.confirmedSkill),
    avgPrice: num(src.avgPrice),
    maxBidPrice: num(src.maxBidPrice),
    compatText: str(src.compatText),
    compatAngle: num(src.compatAngle),
    specialSkills: skills,
  };
  const any = out.confirmedSkill !== null || out.avgPrice !== null || out.maxBidPrice !== null || out.compatText !== null || out.compatAngle !== null || skills.length > 0;
  return any ? out : null;
}

export interface TransferInfo {
  /** `evaluatableStatus.success` */
  evaluatable: boolean;
  /** the game's reason when it is not (verbatim), if it gave one */
  reason: string | null;
  evaluated: boolean;
  cost: number | null;
  /** the revealed data when the game already carries it in this answer */
  result: EvaluatedPlayer | null;
}

/** null when the answer has none of the evaluation fields. */
export function parseTransfer(raw: unknown): TransferInfo | null {
  if (!isObj(raw)) return null;
  const st = isObj(raw.evaluatableStatus) ? raw.evaluatableStatus : null;
  if (!st && typeof raw.evaluated !== 'boolean' && raw.evaluationCost === undefined) return null;
  return {
    evaluatable: st?.success === true,
    reason: st ? (str(st.errorMessage) ?? str(st.infoMessage)) : null,
    evaluated: raw.evaluated === true,
    cost: num(raw.evaluationCost),
    result: parseEvaluation(raw),
  };
}

/** The button "Avaliar (<cost>)" exists only when the game says it can be evaluated and it was not yet. Needs a known cost. */
export function canOfferEvaluate(info: TransferInfo | null): info is TransferInfo & { cost: number } {
  return !!info && info.evaluatable && !info.evaluated && info.cost !== null && info.cost > 0;
}

/**
 * Needle angle of the compatibility gauge in degrees on a half circle: 0 = far left, 90 = up, 180 = far right.
 * ASSUMPTION (unverified): `compatAngle` is a dial angle in 0..180; a negative value is read as -90..90 (0 = up). Out of range is clamped.
 */
export function gaugeAngle(raw: number | null): number | null {
  if (raw === null) return null;
  const a = raw < 0 ? raw + 90 : raw;
  return Math.min(180, Math.max(0, a));
}

export interface PriceCompare {
  /** how far the asking price is from the game's average price, in whole percent (always >= 0) */
  pct: number;
  dir: 'above' | 'below' | 'same';
}
/** Asking price against the average price of the evaluation: facts, not advice. */
export function priceCompare(price: number, avg: number | null): PriceCompare | null {
  if (avg === null || avg <= 0 || !Number.isFinite(price)) return null;
  const pct = Math.round((Math.abs(price - avg) / avg) * 100);
  return { pct, dir: pct === 0 ? 'same' : price > avg ? 'above' : 'below' };
}
