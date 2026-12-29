// Round 7: result share card (SVG text; the PNG step needs a real canvas and is covered by the component test with a stub).
import { describe, expect, it } from 'vitest';
import { CARD_H, CARD_W, buildResultCardSvg, cardFileName, cardFromGame, clip, escapeXml, readPalette, type CardPalette } from './shareCard';
import type { Game } from '../api/types';

// names instead of colours: the builder only copies the strings it is given
const palette: CardPalette = { bg: 'P-BG', panel: 'P-PANEL', text: 'P-TEXT', muted: 'P-MUTED', accent: 'P-ACCENT', win: 'P-WIN', draw: 'P-DRAW', loss: 'P-LOSS', border: 'P-BORDER' };
const labels = { fullTime: 'Full time', outcome: 'Win', footer: 'XI Manager' };

const score = (n: number) => ({ FulltimeScore: n, HalftimeScore: 0, FulltimeChance: 0, HalftimeChance: 0, FulltimePossession: 50, HalftimePossession: 50 });
const game = (home: number, away: number, over: Partial<Game> = {}): Game => ({
  gameId: 20000001,
  date: '2026-12-28T20:00:00+00:00',
  played: true,
  homeTeam: { id: 1000001, name: 'Rovers United' },
  awayTeam: { id: 77, name: 'A <B> & Co' },
  homeTeamScore: score(home),
  awayTeamScore: score(away),
  leagueName: 'Zupra League 71',
  ...over,
});

describe('cardFromGame', () => {
  it('only for played games, with the outcome from MY side', () => {
    expect(cardFromGame(game(3, 1), 1000001, 'en')).toMatchObject({ homeScore: 3, awayScore: 1, outcome: 'W', league: 'Zupra League 71' });
    expect(cardFromGame(game(3, 1), 77, 'en')?.outcome).toBe('L');
    expect(cardFromGame(game(2, 2), 77, 'en')?.outcome).toBe('D');
    expect(cardFromGame(game(0, 0, { homeTeamScore: undefined, awayTeamScore: undefined }), 1, 'en')).toBeNull();
  });
});

describe('buildResultCardSvg', () => {
  const card = cardFromGame(game(3, 1), 1000001, 'en')!;
  const svg = buildResultCardSvg(card, palette, labels);

  it('is a self-contained SVG of the card size with the score, both names and the labels', () => {
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain(`width="${CARD_W}" height="${CARD_H}"`);
    expect(svg).toContain('3 - 1');
    expect(svg).toContain('Rovers United');
    expect(svg).toContain('Full time');
    expect(svg).toContain('XI Manager');
    expect(svg).toContain('Win');
  });
  it('names are escaped, nothing external is referenced (no image, no font file, no script)', () => {
    expect(svg).toContain('A &lt;B&gt; &amp; Co');
    expect(svg).not.toContain('<B>');
    expect(svg.match(/http/g)).toHaveLength(1); // only the xmlns
    expect(svg).not.toMatch(/<image|<script|href=|url\(/);
  });
  it('uses the palette it is given: the outcome colour of a win, of a loss, of a draw', () => {
    expect(svg).toContain('P-WIN');
    expect(buildResultCardSvg({ ...card, outcome: 'L' }, palette, labels)).toContain('P-LOSS');
    const draw = buildResultCardSvg({ ...card, outcome: 'D' }, palette, labels);
    expect(draw).toContain('P-DRAW');
    expect(draw).not.toContain('P-WIN');
    const none = buildResultCardSvg({ ...card, outcome: null }, palette, { ...labels, outcome: 'XX-OUTCOME' });
    expect(none).not.toContain('XX-OUTCOME'); // no outcome line when the owner's side is unknown
  });
  it('is deterministic', () => {
    expect(buildResultCardSvg(card, palette, labels)).toBe(svg);
  });
});

describe('small helpers', () => {
  it('escapeXml, clip', () => {
    expect(escapeXml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;');
    expect(clip('short', 10)).toBe('short');
    expect(clip('a very long team name', 10)).toHaveLength(10);
    expect(clip('a very long team name', 10).endsWith('…')).toBe(true);
  });
  it('file name: safe characters only, the game id at the end', () => {
    const card = cardFromGame(game(3, 1), 1000001, 'en')!;
    expect(cardFileName(card, 20000001)).toBe('result-Rovers-United-A-B-Co-20000001.png');
    expect(cardFileName({ ...card, home: { id: 1, name: 'Ç ã é' } }, 5)).toBe('result-C-a-e-A-B-Co-5.png');
  });
  it('readPalette always gives a value for every colour (a system colour when the theme variable is missing)', () => {
    const p = readPalette();
    for (const v of Object.values(p)) expect(v.length).toBeGreaterThan(0);
  });
});
