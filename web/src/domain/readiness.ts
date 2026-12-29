// "Ready for the match?": four yes/no facts about the next game, each with the screen where it is fixed. Pure, no network.
export type ReadyId = 'lineup' | 'tactics' | 'subs' | 'opponent';
export interface ReadyItem {
  id: ReadyId;
  /** true = fine, false = needs attention, null = not known (yet) */
  ok: boolean | null;
}
export interface ReadyInput {
  /** problems found by validateLineup on the current XI */
  lineupIssues: number;
  /** the game says the team still has the default tactics; null = unknown */
  tacticsDefault: boolean | null;
  /** number of planned substitutions for the next game; null = not loaded */
  subsPlanned: number | null;
  /** the opponent's page was opened for this game */
  opponentSeen: boolean;
}

export function readiness(i: ReadyInput): ReadyItem[] {
  return [
    { id: 'lineup', ok: i.lineupIssues === 0 },
    { id: 'tactics', ok: i.tacticsDefault === null ? null : !i.tacticsDefault },
    { id: 'subs', ok: i.subsPlanned === null ? null : i.subsPlanned > 0 },
    { id: 'opponent', ok: i.opponentSeen },
  ];
}
export const missing = (items: ReadyItem[]): number => items.filter((x) => x.ok === false).length;
export const unknown = (items: ReadyItem[]): number => items.filter((x) => x.ok === null).length;
export const allReady = (items: ReadyItem[]): boolean => items.every((x) => x.ok === true);

export const ROUTE: Record<Exclude<ReadyId, 'opponent'>, string> = { lineup: '/squad', tactics: '/squad/tactics', subs: '/squad/subs' };
