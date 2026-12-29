// Match-result share card (round 7): our own SVG (generated crests from the team id, a ball glyph, plain text), turned into a PNG
// with a canvas, no dependency, no game logo or asset. Colours come from the theme tokens at the moment of drawing (see readPalette):
// a standalone SVG image cannot see CSS variables, so their VALUES are copied into the markup.
import type { Game } from '../api/types';
import { hslToRgb, rgbCss } from './face';
import { fmtDateTime, hueOf, outcomeFor, type Outcome } from './format';

export const CARD_W = 1200;
export const CARD_H = 630;

export interface ResultCard {
  home: { id: number; name: string };
  away: { id: number; name: string };
  homeScore: number;
  awayScore: number;
  outcome: Outcome | null;
  /** already formatted date / time of the game */
  when: string;
  league?: string;
}

export interface CardPalette {
  bg: string;
  panel: string;
  text: string;
  muted: string;
  accent: string;
  win: string;
  draw: string;
  loss: string;
  border: string;
}

export interface CardLabels {
  /** e.g. "Full time" */
  fullTime: string;
  /** e.g. "Win" / "Draw" / "Loss" for the owner's team */
  outcome: string;
  /** small footer line, e.g. "XI Manager" */
  footer: string;
}

/** The card of a PLAYED game (full-time scores present); null otherwise. `myTeamId` decides the win / draw / loss colour. */
export function cardFromGame(g: Game, myTeamId: number, lang: string): ResultCard | null {
  if (!g.homeTeamScore || !g.awayTeamScore) return null;
  return {
    home: { id: g.homeTeam.id, name: g.homeTeam.name },
    away: { id: g.awayTeam.id, name: g.awayTeam.name },
    homeScore: g.homeTeamScore.FulltimeScore,
    awayScore: g.awayTeamScore.FulltimeScore,
    outcome: outcomeFor(myTeamId, g),
    when: fmtDateTime(g.date, lang),
    league: g.leagueName,
  };
}

export const escapeXml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** Cuts a name to `max` characters with an ellipsis. */
export const clip = (s: string, max: number): string => (s.length <= max ? s : `${s.slice(0, Math.max(1, max - 1)).trimEnd()}…`);

/** Own crest art: a shield filled from the team id's hue, a band and the initials (same recipe as the Crest component). */
function crest(id: number, name: string, cx: number, cy: number, size: number): string {
  const h = hueOf(id);
  const base = rgbCss(hslToRgb(h, 0.55, 0.32));
  const accent = rgbCss(hslToRgb((h + 140) % 360, 0.6, 0.45));
  const rim = rgbCss(hslToRgb((h + 140) % 360, 0.7, 0.6));
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  const k = size / 40;
  return (
    `<g transform="translate(${cx - size / 2} ${cy - size / 2}) scale(${k})">` +
    `<path d="M20 2l15 5v12c0 9-6 15-15 19C11 34 5 28 5 19V7z" fill="${base}" stroke="${rim}" stroke-width="2"/>` +
    `<path d="M20 2l15 5v6H5V7z" fill="${accent}" opacity="0.85"/>` +
    `<text x="20" y="28" text-anchor="middle" font-size="13" font-weight="800" fill="#fff" stroke="rgba(0,0,0,0.55)" stroke-width="0.9" paint-order="stroke" font-family="system-ui, sans-serif">${escapeXml(letters)}</text>` +
    `</g>`
  );
}

/** The SVG text of the card (1200 x 630). Pure: the same input gives the same markup. */
export function buildResultCardSvg(c: ResultCard, p: CardPalette, l: CardLabels): string {
  const tone = c.outcome === 'W' ? p.win : c.outcome === 'L' ? p.loss : c.outcome === 'D' ? p.draw : p.accent;
  const font = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const text = (x: number, y: number, size: number, weight: number, fill: string, s: string, anchor: 'start' | 'middle' | 'end' = 'middle') =>
    `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${escapeXml(s)}</text>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">` +
    `<rect width="${CARD_W}" height="${CARD_H}" fill="${p.bg}"/>` +
    `<rect x="30" y="30" width="${CARD_W - 60}" height="${CARD_H - 60}" rx="28" fill="${p.panel}" stroke="${p.border}" stroke-width="3"/>` +
    `<rect x="30" y="30" width="${CARD_W - 60}" height="14" rx="7" fill="${tone}"/>` +
    // ball glyph (own drawing): circle + pentagon
    `<g transform="translate(88 96)" fill="none" stroke="${p.muted}" stroke-width="3" stroke-linejoin="round"><circle cx="0" cy="0" r="22"/><path d="M0 -9l9 6.5-3.4 10.5h-11.2l-3.4-10.5z"/></g>` +
    text(130, 104, 30, 700, p.muted, l.fullTime, 'start') +
    text(CARD_W - 80, 104, 28, 500, p.muted, clip(c.league ?? '', 34), 'end') +
    crest(c.home.id, c.home.name, 270, 300, 190) +
    crest(c.away.id, c.away.name, CARD_W - 270, 300, 190) +
    text(270, 450, 38, 700, p.text, clip(c.home.name, 18)) +
    text(CARD_W - 270, 450, 38, 700, p.text, clip(c.away.name, 18)) +
    text(CARD_W / 2, 350, 170, 800, p.text, `${c.homeScore} - ${c.awayScore}`) +
    (c.outcome ? text(CARD_W / 2, 425, 40, 700, tone, l.outcome) : '') +
    text(CARD_W / 2, 520, 30, 500, p.muted, c.when) +
    text(CARD_W - 80, CARD_H - 50, 24, 600, p.muted, l.footer, 'end') +
    `</svg>`
  );
}

const TOKEN: Record<keyof CardPalette, string> = { bg: '--bg', panel: '--surface-1', text: '--text', muted: '--text-muted', accent: '--accent', win: '--win', draw: '--draw', loss: '--loss', border: '--border' };
/** CSS system colours: only used when a theme variable cannot be read (no DOM). */
const FALLBACK: Record<keyof CardPalette, string> = { bg: 'Canvas', panel: 'Canvas', text: 'CanvasText', muted: 'GrayText', accent: 'Highlight', win: 'Highlight', draw: 'GrayText', loss: 'CanvasText', border: 'GrayText' };

/** Reads the current theme's colour values from the CSS variables of the root element. */
export function readPalette(root?: Element): CardPalette {
  const el = root ?? (typeof document !== 'undefined' ? document.documentElement : undefined);
  const cs = el && typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
  const out = {} as CardPalette;
  for (const k of Object.keys(TOKEN) as (keyof CardPalette)[]) out[k] = cs?.getPropertyValue(TOKEN[k]).trim() || FALLBACK[k];
  return out;
}

/** SVG text -> PNG blob through an <img> and a canvas (browser only; rejects where either is missing). */
export function svgToPngBlob(svg: string, w: number = CARD_W, h: number = CARD_H, scale = 1): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      reject(new Error('no canvas'));
      return;
    }
    const img = new Image();
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = w * scale;
      canvas.height = h * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('no 2d context'));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png failed'))), 'image/png');
    };
    img.onerror = () => reject(new Error('svg not loadable'));
    img.src = url;
  });
}

/** `result-<home>-<away>-<gameId>.png` with only safe characters. */
export function cardFileName(c: ResultCard, gameId: number): string {
  const safe = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'team';
  return `result-${safe(c.home.name)}-${safe(c.away.name)}-${gameId}.png`;
}
