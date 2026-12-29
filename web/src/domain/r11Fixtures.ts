// Test helpers of round 7 (analyser, best XI, dashboard, trends): small hand-made squads, no real data.
import type { Player } from '../api/types';

const POS_NAME: Record<number, string> = { 1: 'GK', 2: 'D', 3: 'MF', 4: 'F', 5: 'R', 10: 'O' };

export interface MkOpts {
  slot?: number;
  skill?: number;
  form?: number;
  age?: number;
  status?: number;
  skills?: number[];
  onTransfer?: boolean;
}

/** One player; `pos` is the preferred position (1 GK, 2 D, 3 MF, 4 F), `opts.slot` the lineup slot (default: reserve 5). */
export function mkPlayer(id: number, pos: number, opts: MkOpts = {}): Player {
  const slot = opts.slot ?? 5;
  return {
    playerId: id,
    name: { fullName: `Player ${id}` },
    age: opts.age ?? 25,
    skill: opts.skill ?? 5,
    form: opts.form ?? 5,
    shirtNumber: id,
    lineupPosition: { id: slot, shortName: POS_NAME[slot] },
    prefPlayPosition: { id: pos, shortName: POS_NAME[pos] },
    status: { type: opts.status ?? 10, text: opts.status && opts.status !== 10 ? 'Injured' : 'Fit' },
    specialSkills: opts.skills ?? [],
    isOnTransfer: opts.onTransfer ?? false,
  };
}

/**
 * A 16-player squad: 2 GK, 5 D, 5 MF, 4 F with a 4-4-2 XI (players 1, 3-6, 8-11, 13-14), the rest reserves.
 * Skills are chosen so that the midfield is clearly the strongest line and the forwards the weakest.
 */
export function mkSquad(): Player[] {
  return [
    mkPlayer(1, 1, { slot: 1, skill: 6, form: 6, age: 28 }),
    mkPlayer(2, 1, { slot: 5, skill: 3, form: 4, age: 33 }),
    mkPlayer(3, 2, { slot: 2, skill: 6, form: 6, age: 26 }),
    mkPlayer(4, 2, { slot: 2, skill: 6, form: 5, age: 27 }),
    mkPlayer(5, 2, { slot: 2, skill: 5, form: 5, age: 24 }),
    mkPlayer(6, 2, { slot: 2, skill: 5, form: 7, age: 23 }),
    mkPlayer(7, 2, { slot: 5, skill: 2, form: 3, age: 34 }),
    mkPlayer(8, 3, { slot: 3, skill: 8, form: 8, age: 29, skills: [3, 5] }),
    mkPlayer(9, 3, { slot: 3, skill: 8, form: 7, age: 30, skills: [5] }),
    mkPlayer(10, 3, { slot: 3, skill: 7, form: 6, age: 21 }),
    mkPlayer(11, 3, { slot: 3, skill: 7, form: 6, age: 20 }),
    mkPlayer(12, 3, { slot: 5, skill: 4, form: 5, age: 32 }),
    mkPlayer(13, 4, { slot: 4, skill: 4, form: 5, age: 25 }),
    mkPlayer(14, 4, { slot: 4, skill: 4, form: 4, age: 26 }),
    mkPlayer(15, 4, { slot: 5, skill: 3, form: 4, age: 31 }),
    mkPlayer(16, 4, { slot: 5, skill: 2, form: 3, age: 22 }),
  ];
}
