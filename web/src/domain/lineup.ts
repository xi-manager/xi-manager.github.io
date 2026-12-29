import type { Player, PositionRef, SquadModel } from '../api/types';

/** lineupPosition.id values (confirmed): 1 GK, 2 D, 3 MF, 4 F, 5 Reserve, 10 Not in lineup. */
export const SLOT = { GK: 1, D: 2, MF: 3, F: 4, RESERVE: 5, OUT: 10 } as const;
export const XI_SLOTS: number[] = [SLOT.GK, SLOT.D, SLOT.MF, SLOT.F];
export const ALL_SLOTS: number[] = [SLOT.GK, SLOT.D, SLOT.MF, SLOT.F, SLOT.RESERVE, SLOT.OUT];
export const MIN_SQUAD = 13;
export const XI_SIZE = 11;

const DEFAULT_REFS: Record<number, PositionRef> = {
  1: { id: 1, fullName: 'Goalkeeper', shortName: 'GK' },
  2: { id: 2, fullName: 'Defender', shortName: 'D' },
  3: { id: 3, fullName: 'Midfielder', shortName: 'MF' },
  4: { id: 4, fullName: 'Forward', shortName: 'F' },
  5: { id: 5, fullName: 'Reserve', shortName: 'R' },
  10: { id: 10, fullName: 'Not in lineup', shortName: 'O' },
};

export function posRef(positions: PositionRef[] | undefined, id: number): PositionRef {
  return positions?.find((p) => p.id === id) ?? DEFAULT_REFS[id] ?? { id };
}

export const isInXI = (p: Player): boolean => XI_SLOTS.includes(p.lineupPosition.id);

export type LineupIssue = { code: 'xi_count'; count: number } | { code: 'no_gk' };

/** Rules: exactly 11 players in the XI (ids 1-4) and at least one goalkeeper. */
export function validateLineup(players: Player[]): LineupIssue[] {
  const issues: LineupIssue[] = [];
  const xi = players.filter(isInXI);
  if (xi.length !== XI_SIZE) issues.push({ code: 'xi_count', count: xi.length });
  if (!xi.some((p) => p.lineupPosition.id === SLOT.GK)) issues.push({ code: 'no_gk' });
  return issues;
}

/** "4-3-3" from the XI (defenders-midfielders-forwards); null when the XI is incomplete. */
export function formationLabel(players: Player[]): string | null {
  const xi = players.filter(isInXI);
  if (xi.length !== XI_SIZE) return null;
  const n = (id: number) => xi.filter((p) => p.lineupPosition.id === id).length;
  return `${n(SLOT.D)}-${n(SLOT.MF)}-${n(SLOT.F)}`;
}

/** Returns a new player list where `playerId` sits in slot `slotId` (positions come from the model). */
export function setSlot(players: Player[], positions: PositionRef[] | undefined, playerId: number, slotId: number): Player[] {
  const ref = posRef(positions, slotId);
  return players.map((p) => (p.playerId === playerId ? { ...p, lineupPosition: { ...ref } } : p));
}

/** Tap-to-swap: the two players exchange their lineup slots. */
export function swapPlayers(players: Player[], aId: number, bId: number): Player[] {
  const a = players.find((p) => p.playerId === aId);
  const b = players.find((p) => p.playerId === bId);
  if (!a || !b || a === b) return players;
  return players.map((p) => {
    if (p.playerId === aId) return { ...p, lineupPosition: { ...b.lineupPosition } };
    if (p.playerId === bId) return { ...p, lineupPosition: { ...a.lineupPosition } };
    return p;
  });
}

/** The whole model to POST: the loaded model with the edited playerList (everything else untouched). */
export function withPlayers(model: SquadModel, players: Player[]): SquadModel {
  return { ...structuredClone(model), playerList: structuredClone(players) };
}

export function sameLineup(a: Player[], b: Player[]): boolean {
  if (a.length !== b.length) return false;
  const m = new Map(b.map((p) => [p.playerId, p.lineupPosition.id]));
  return a.every((p) => m.get(p.playerId) === p.lineupPosition.id);
}

export type Group = 'xi' | 'reserve' | 'out';
export function groupOf(p: Player): Group {
  if (isInXI(p)) return 'xi';
  return p.lineupPosition.id === SLOT.RESERVE ? 'reserve' : 'out';
}
