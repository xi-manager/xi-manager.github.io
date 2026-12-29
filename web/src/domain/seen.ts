// Remembers which match reports were already watched. Stores only numeric game ids, per team, in localStorage.
const key = (teamId: number) => `xi-manager.seen.${teamId}`;

export function loadSeen(teamId: number): Set<number> | null {
  try {
    const raw = localStorage.getItem(key(teamId));
    if (raw === null) return null; // never initialised
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.filter((n) => typeof n === 'number') : []);
  } catch {
    return null;
  }
}

export function saveSeen(teamId: number, ids: Set<number>): void {
  try {
    // keep the list bounded
    const arr = [...ids].slice(-200);
    localStorage.setItem(key(teamId), JSON.stringify(arr));
  } catch {
    /* storage full or unavailable: seen-state is best effort */
  }
}

export function isSeen(teamId: number, gameId: number): boolean {
  return loadSeen(teamId)?.has(gameId) ?? false;
}

export function markSeen(teamId: number, gameId: number): void {
  const s = loadSeen(teamId) ?? new Set<number>();
  s.add(gameId);
  saveSeen(teamId, s);
}

/** Pure helper: given the played games and a seen set, which are new? Baseline (seen === null) means "first run": nothing is new. */
export function unseenGames<T extends { gameId: number }>(played: T[], seen: Set<number> | null): T[] {
  if (seen === null) return [];
  return played.filter((g) => !seen.has(g.gameId));
}
