import { describe, expect, it } from 'vitest';
import reportFx from '../../fixtures/gameFull.json';
import lineupsFx from '../../fixtures/gameLineups.json';
import type { GameFull, GameLineups } from '../api/types';
import { PITCH_W, buildSlots, frameAt, playerLines } from './pitch';
import { resolveMatchView } from './prefs';
import { lastMinute, replayItems, scoreAt } from './replay';
import { unseenGames } from './seen';
import { parseBids } from './bids';

const report = reportFx as unknown as GameFull;
const lineups = lineupsFx as unknown as GameLineups;
const items = replayItems(report);

describe('replay of the real report 20000001', () => {
  it('derives the final score from the goal events and matches the API score', () => {
    expect(lastMinute(report)).toBe(93);
    const end = scoreAt(items, 93);
    expect(end).toEqual({ home: report.game.homeTeamScore.FulltimeScore, away: report.game.awayTeamScore.FulltimeScore });
    expect(scoreAt(items, 25)).toEqual({ home: 0, away: 0 });
    expect(scoreAt(items, 26)).toEqual({ home: 0, away: 1 });
    expect(scoreAt(items, 90)).toEqual({ home: 0, away: 1 });
  });

  it('shows only real, non-empty events in chronological order', () => {
    const minutes = items.map((i) => i.minute);
    expect(minutes).toEqual([...minutes].sort((a, b) => a - b));
    expect(items.every((i) => i.side === 'home' || i.side === 'away')).toBe(true);
  });
});

describe('2D frame (schematic, from real data)', () => {
  it('has two full XIs from the lineups', () => {
    const f = frameAt(report, lineups, items, 5, 'result');
    expect(f.dots.filter((d) => d.side === 'home')).toHaveLength(11);
    expect(f.dots.filter((d) => d.side === 'away')).toHaveLength(11);
    expect(f.dots.every((d) => d.x >= 0 && d.x <= PITCH_W)).toBe(true);
  });

  it('sends the ball into the goal on a goal minute and keeps the score in sync', () => {
    const build = frameAt(report, lineups, items, 26, 'build');
    expect(build.goal).toBeUndefined();
    const res = frameAt(report, lineups, items, 26, 'result');
    expect(res.goal?.scorer).toBe('Gunther Öttinger');
    expect(res.ball.x).toBe(0); // away attacks the left goal in the first half
    expect(res.score).toEqual({ home: 0, away: 1 });
    // the scorer's dot is the active one, the assister is too
    expect(res.dots.filter((d) => d.active).map((d) => d.name).sort()).toEqual(['Fion Macintosh', 'Gunther Öttinger']);
  });

  it('swaps ends in the second half', () => {
    const f1 = frameAt(report, lineups, items, 44, 'result');
    const f2 = frameAt(report, lineups, items, 46, 'result');
    const avg = (f: typeof f1, side: 'home' | 'away') => f.dots.filter((d) => d.side === side).reduce((s, d) => s + d.x, 0) / 11;
    expect(avg(f1, 'home')).toBeLessThan(PITCH_W / 2);
    expect(avg(f2, 'home')).toBeGreaterThan(PITCH_W / 2);
    expect(f2.period).toBe(2);
  });

  it('puts card and injury markers from the lineup minutes', () => {
    const early = frameAt(report, lineups, items, 12, 'result');
    expect(early.dots.find((d) => d.name === 'Tümer Kayaci')?.card).toBeUndefined();
    const later = frameAt(report, lineups, items, 85, 'result');
    expect(later.dots.find((d) => d.name === 'Tümer Kayaci')?.card).toBe('yellow');
    expect(later.dots.find((d) => d.name === 'Senpai Inoue')?.injured).toBe(true);
    expect(later.dots.find((d) => d.name === 'Zainizam Jasuli')?.card).toBe('yellow');
  });

  it('handles substitutions and red cards from the minute fields', () => {
    const players = [
      ...Array.from({ length: 11 }, (_, i) => ({ playerId: i + 1, name: { fullName: `P${i + 1}` }, lineupPosition: { id: i === 0 ? 1 : i < 5 ? 2 : i < 9 ? 3 : 4 }, playerOutMinute: i === 5 ? 60 : 0, redCardMinute: i === 9 ? 70 : 0 })),
      { playerId: 99, name: { fullName: 'Sub' }, lineupPosition: { id: 5 }, playerInMinute: 60, prefPlayPosition: { id: 3 } },
    ];
    const slots = buildSlots(players);
    const count = (m: number) => slots.filter((s) => m >= s.start && m < s.end).length;
    expect(count(30)).toBe(11);
    expect(count(60)).toBe(11); // one leaves, the substitute enters the same minute
    expect(count(71)).toBe(10); // the red-carded player is gone
    expect(slots.find((s) => s.p.playerId === 99)?.row).toBe(slots.find((s) => s.p.playerId === 6)?.row);
  });

  it('lists ratings and goals at full time', () => {
    const lines = playerLines(lineups);
    expect(lines.find((l) => l.name === 'Gunther Öttinger')).toMatchObject({ goals: 1, rating: 14, yellow: true });
    expect(lines.find((l) => l.name === 'Vedran Brvar')?.assists).toBe(1);
    expect(lines.some((l) => l.name === 'Edip Ayranci')).toBe(false); // unused reserve is not listed
  });
});

describe('preferences and helpers', () => {
  it('match view: saved choice wins; reduced motion / low-end default to the text commentary', () => {
    expect(resolveMatchView(false, null, false)).toBe('pitch');
    expect(resolveMatchView(true, null, false)).toBe('commentary');
    expect(resolveMatchView(false, null, true)).toBe('commentary');
    expect(resolveMatchView(true, 'result', true)).toBe('result');
  });

  it('first run counts nothing as new; later runs report unseen games', () => {
    const games = [{ gameId: 1 }, { gameId: 2 }];
    expect(unseenGames(games, null)).toEqual([]);
    expect(unseenGames(games, new Set([1]))).toEqual([{ gameId: 2 }]);
  });

  it('parses an unknown bids shape tolerantly', () => {
    expect(parseBids(undefined)).toEqual([]);
    expect(parseBids({ bidList: [{ transferId: 5, name: { fullName: 'A B' }, bidAmount: 100, deadline: 'x' }] })).toEqual([{ transferId: 5, name: 'A B', amount: 100, deadline: 'x', position: undefined }]);
    expect(parseBids([{ name: 'Z', amount: 7 }])[0]).toMatchObject({ name: 'Z', amount: 7 });
  });
});
