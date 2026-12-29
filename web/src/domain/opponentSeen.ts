// Remembers (on this device) that the owner opened an opponent's page, so "Ready for the match?" can tick "opponent seen".
const KEY = 'xi-manager.oppSeen';
const WINDOW_MS = 5 * 24 * 3600 * 1000; // a look counts for the next game when it was recent

function read(): Record<string, number> {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, number>) : {};
  } catch {
    return {};
  }
}
export function markOpponentSeen(teamId: number, now: number = Date.now()): void {
  if (!Number.isInteger(teamId) || teamId <= 0) return;
  try {
    const m = read();
    m[String(teamId)] = now;
    const keep = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 20); // never grows
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keep)));
  } catch {
    /* storage unavailable */
  }
}
export function wasOpponentSeen(teamId: number, now: number = Date.now()): boolean {
  const at = read()[String(teamId)];
  return typeof at === 'number' && now - at < WINDOW_MS && now >= at - 60_000;
}
