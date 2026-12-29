// League position per round, rebuilt from the fixture (played games with full-time scores): after each played round the table is
// recomputed (points 3/1/0, then goal difference, then goals scored, then name) and the position of one team is recorded.
import type { Game, Round } from '../api/types';

export interface RoundPosition {
  /** round label as the game names it */
  round: string;
  position: number;
  points: number;
}

interface Row {
  id: number;
  name: string;
  pts: number;
  gf: number;
  ga: number;
}

const fullTime = (g: Game): [number, number] | null => {
  if (!g.played || !g.homeTeamScore || !g.awayTeamScore) return null;
  return [g.homeTeamScore.FulltimeScore, g.awayTeamScore.FulltimeScore];
};

/** Position of `teamId` after every round that has at least one played game, in fixture order. [] when nothing was played. */
export function positionsByRound(rounds: Round[], teamId: number): { points: RoundPosition[]; teams: number } {
  const table = new Map<number, Row>();
  for (const r of rounds) {
    for (const g of r.games) {
      for (const tm of [g.homeTeam, g.awayTeam]) if (!table.has(tm.id)) table.set(tm.id, { id: tm.id, name: tm.name, pts: 0, gf: 0, ga: 0 });
    }
  }
  const points: RoundPosition[] = [];
  const ordered = [...rounds].sort((a, b) => (a.order ?? Number(a.name)) - (b.order ?? Number(b.name)) || Number(a.name) - Number(b.name));
  for (const r of ordered) {
    let any = false;
    for (const g of r.games) {
      const s = fullTime(g);
      if (!s) continue;
      any = true;
      const h = table.get(g.homeTeam.id) as Row;
      const a = table.get(g.awayTeam.id) as Row;
      h.gf += s[0];
      h.ga += s[1];
      a.gf += s[1];
      a.ga += s[0];
      if (s[0] > s[1]) h.pts += 3;
      else if (s[0] < s[1]) a.pts += 3;
      else {
        h.pts += 1;
        a.pts += 1;
      }
    }
    if (!any) continue;
    const sorted = [...table.values()].sort((x, y) => y.pts - x.pts || y.gf - y.ga - (x.gf - x.ga) || y.gf - x.gf || x.name.localeCompare(y.name));
    const idx = sorted.findIndex((x) => x.id === teamId);
    if (idx >= 0) points.push({ round: r.name, position: idx + 1, points: sorted[idx].pts });
  }
  return { points, teams: table.size };
}
