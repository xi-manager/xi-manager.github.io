import type { TacticsModel } from '../api/types';

/** Value ranges are partly UNVERIFIED (see docs/ux/SPEC.md §8): the UI keeps any unknown current value selectable. */
export const PLAY_STYLES = [1, 2, 3, 4, 5, 6, 7];
export const LEVELS = [0, 1, 2]; // aggression, offence, defence
export const FORMATIONS = [0, 442, 433, 451, 352, 343, 532, 541, 4231];

export const TOGGLE_KEYS = ['pressure', 'longball', 'offsideTrap', 'injurySubs', 'assistantSubs'] as const;
/** `cheat` (dirty tricks) has its own card with a hint, so it is not part of TOGGLE_KEYS. */
export type ToggleKey = (typeof TOGGLE_KEYS)[number] | 'cheat';
export type NumericKey = 'playStyle' | 'aggression' | 'offence' | 'defence' | 'formationPreperation' | 'markedPlayerId';

/** Options for a numeric setting, always including the current value (so nothing is silently rewritten). */
export function optionsWith(base: number[], current: number): number[] {
  return base.includes(current) ? base : [...base, current].sort((a, b) => a - b);
}

export function setNumber(model: TacticsModel, key: NumericKey, value: number): TacticsModel {
  return { ...model, [key]: value };
}

export function setToggle(model: TacticsModel, key: ToggleKey, value: boolean): TacticsModel {
  return { ...model, [key]: value };
}

/** Whole model to POST: a deep clone of the loaded model (including read-only extras) with the edits applied. */
export function toPayload(edited: TacticsModel): TacticsModel {
  return structuredClone(edited);
}

export interface WinMoneyLevel {
  id: number;
  amount: number;
}

/**
 * `winMoney` is assumed to hold the `id` of an entry of `winMoneyLevels` ({id, amount}; level 0 = no bonus).
 * If the current value matches no id but matches an amount, the server evidently uses amounts and we keep that
 * convention when writing. The ambiguity can only be settled on a real round trip (see the report).
 */
export function winMoneyMode(levels: WinMoneyLevel[] | undefined, current: number): 'id' | 'amount' {
  const ls = levels ?? [];
  if (ls.some((l) => l.id === current)) return 'id';
  if (current !== 0 && ls.some((l) => l.amount === current)) return 'amount';
  return 'id';
}

/** The level that is currently selected (undefined when the value is unknown to the list). */
export function currentWinLevel(levels: WinMoneyLevel[] | undefined, current: number): WinMoneyLevel | undefined {
  const ls = levels ?? [];
  return winMoneyMode(ls, current) === 'amount' ? ls.find((l) => l.amount === current) : ls.find((l) => l.id === current);
}

export function setWinMoney(model: TacticsModel, levelId: number): TacticsModel {
  const levels = model.winMoneyLevels ?? [];
  const level = levels.find((l) => l.id === levelId);
  if (!level) return model;
  return { ...model, winMoney: winMoneyMode(levels, model.winMoney) === 'amount' ? level.amount : level.id };
}

export function sameTactics(a: TacticsModel, b: TacticsModel): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
