import type { GameFull, MatchEvent } from '../api/types';
import { isVisibleEvent } from './matchText';

export interface ReplayItem {
  minute: number;
  side: 'home' | 'away';
  event: MatchEvent;
}

export function lastMinute(report: GameFull): number {
  return report.minutes.reduce((m, x) => Math.max(m, x.minute), 0);
}

/** Visible events in chronological order, tagged with the side that produced them. */
export function replayItems(report: GameFull): ReplayItem[] {
  const out: ReplayItem[] = [];
  const sorted = [...report.minutes].sort((a, b) => a.minute - b.minute);
  for (const m of sorted) {
    for (const ev of m.events) {
      if (!isVisibleEvent(ev)) continue;
      out.push({ minute: m.minute, side: ev.teamId === report.homeTeam.id ? 'home' : 'away', event: ev });
    }
  }
  return out;
}

/** Score derived from goal events up to (and including) `minute`. */
export function scoreAt(items: ReplayItem[], minute: number): { home: number; away: number } {
  let home = 0;
  let away = 0;
  for (const it of items) {
    if (it.minute > minute) break;
    if (it.event.type === 60) it.side === 'home' ? home++ : away++;
  }
  return { home, away };
}

/** Speeds: milliseconds of wall time per match minute. 'instant' jumps to the end. */
export const SPEED_MS = { '1x': 1000, '4x': 250 } as const;
export type Speed = keyof typeof SPEED_MS | 'instant';
