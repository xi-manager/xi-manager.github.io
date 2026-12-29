// OUR OWN art for the shield and the kit preview (simple shapes and symbols drawn here; the game's art is never used).
// The game gives option ids and colours but no pictures we may use, so the n-th option of a part is drawn with the n-th variant of
// our set: the preview is XI Manager's reading of the choice, not a copy of how the game draws it (the editor says so).
import { useId } from 'react';
import { rgbCss, shade, type Rgb } from '../domain/face';

export interface PartLook {
  /** n-th option of the part (0-based); variants repeat when the game has more options than we have drawings */
  variant: number;
  color: Rgb;
}

const safeId = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '_');
const wrap = (variant: number, n: number) => ((variant % n) + n) % n;

/* ---------------------------------- shapes ---------------------------------- */

/** viewBox 0 0 100 120 */
export const SHIELD_BASES = [
  'M10 8H90V60C90 90 65 108 50 114C35 108 10 90 10 60Z',
  'M12 10H88V58A38 38 0 0 1 12 58Z',
  'M50 6L92 22V62C92 88 66 106 50 114C34 106 8 88 8 62V22Z',
  'M12 10H88V84L50 112L12 84Z',
  'M8 60A42 42 0 1 0 92 60A42 42 0 1 0 8 60Z',
  'M50 6L90 28V80L50 112L10 80V28Z',
  'M22 10H78Q92 10 92 24V82Q92 106 50 112Q8 106 8 82V24Q8 10 22 10Z',
  'M50 6L92 52L50 114L8 52Z',
];

/** Pattern overlays in a 100 x 120 box (drawn clipped to the part). Variant 0 is plain (nothing). */
export const PATTERN_COUNT = 8;
function Pattern({ variant, fill }: { variant: number; fill: string }) {
  switch (wrap(variant, PATTERN_COUNT)) {
    case 1:
      return (
        <g fill={fill}>
          <rect x="0" y="30" width="100" height="20" />
          <rect x="0" y="70" width="100" height="20" />
        </g>
      );
    case 2:
      return (
        <g fill={fill}>
          <rect x="22" y="0" width="16" height="120" />
          <rect x="62" y="0" width="16" height="120" />
        </g>
      );
    case 3:
      return <rect x="-10" y="46" width="120" height="22" transform="rotate(35 50 60)" fill={fill} />;
    case 4:
      return <rect x="0" y="0" width="50" height="120" fill={fill} />;
    case 5:
      return <path d="M0 40L50 70L100 40V62L50 92L0 62Z" fill={fill} />;
    case 6:
      return (
        <g fill={fill}>
          <rect x="0" y="20" width="100" height="12" />
          <rect x="0" y="50" width="100" height="12" />
          <rect x="0" y="80" width="100" height="12" />
        </g>
      );
    case 7:
      return (
        <g fill={fill}>
          <rect x="42" y="0" width="16" height="120" />
          <rect x="0" y="52" width="100" height="16" />
        </g>
      );
    default:
      return null;
  }
}

/** 24 x 24 symbols (15 of ours: star, disc, ring, triangle, diamond, cross, bolt, crown, chevrons, tower, wave, leaf, moon, sun, arrow). */
export const SYMBOLS = [
  'M12 2l3 6.5 7 .9-5.2 4.8 1.4 7L12 17.8 5.8 21.2l1.4-7L2 9.4l7-.9z',
  'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
  'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4a5 5 0 1 1 0 10 5 5 0 0 1 0-10z',
  'M12 3l10 18H2z',
  'M12 2l9 10-9 10-9-10z',
  'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  'M13 2L4 14h6l-1 8 10-13h-6z',
  'M3 18L2 7l5 4 5-7 5 7 5-4-1 11z',
  'M3 4l9 8-9 8zM12 4l9 8-9 8z',
  'M6 21V9h2V6h2v3h4V6h2v3h2v12z',
  'M2 14c3-6 5-6 8 0s5 6 8 0l4-2v8H2z',
  'M20 4C10 4 4 9 4 15a5 5 0 0 0 5 5c7 0 11-6 11-16z',
  'M20 14A9 9 0 1 1 10 4a7 7 0 0 0 10 10z',
  'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4z',
  'M12 2l8 10h-5v10H9V12H4z',
];
export const SYMBOL_COUNT = SYMBOLS.length;

/** 9 ribbons in the 100 x 120 box of the shield. */
export const RIBBON_COUNT = 9;
function Ribbon({ variant, fill }: { variant: number; fill: string }) {
  switch (wrap(variant, RIBBON_COUNT)) {
    case 0:
      return <rect x="0" y="88" width="100" height="14" fill={fill} />;
    case 1:
      return <rect x="0" y="52" width="100" height="16" fill={fill} />;
    case 2:
      return <rect x="0" y="0" width="100" height="26" fill={fill} />;
    case 3:
      return <path d="M4 78H96L88 90L96 102H4L12 90Z" fill={fill} />;
    case 4:
      return <path d="M2 82Q50 64 98 82V98Q50 80 2 98Z" fill={fill} />;
    case 5:
      return (
        <g fill={fill}>
          <rect x="0" y="80" width="100" height="5" />
          <rect x="0" y="91" width="100" height="5" />
        </g>
      );
    case 6:
      return <rect x="-10" y="56" width="120" height="14" transform="rotate(-30 50 60)" fill={fill} />;
    case 7:
      return <rect x="0" y="0" width="24" height="120" fill={fill} />;
    default:
      return <path d="M30 96L50 88L70 96L62 110L50 102L38 110Z" fill={fill} />;
  }
}

/* ---------------------------------- shield ---------------------------------- */

export interface ShieldLooks {
  base: PartLook;
  pattern: PartLook | null;
  symbol: PartLook | null;
  ribbon: PartLook | null;
}

export function ShieldArt({ looks, size = 120, label }: { looks: ShieldLooks; size?: number; label?: string }) {
  const uid = safeId(useId());
  const path = SHIELD_BASES[wrap(looks.base.variant, SHIELD_BASES.length)];
  const edge = shade(looks.base.color, 0.55);
  return (
    <svg className="x-art x-shield" viewBox="0 0 100 120" width={size} height={Math.round((size * 120) / 100)} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
      <defs>
        <clipPath id={`${uid}-c`}>
          <path d={path} />
        </clipPath>
      </defs>
      <path d={path} fill={rgbCss(looks.base.color)} />
      <g clipPath={`url(#${uid}-c)`}>
        {looks.pattern && <Pattern variant={looks.pattern.variant} fill={rgbCss(looks.pattern.color)} />}
        {looks.ribbon && <Ribbon variant={looks.ribbon.variant} fill={rgbCss(looks.ribbon.color)} />}
      </g>
      {looks.symbol && (
        <g transform="translate(50 54) scale(1.9) translate(-12 -12)" fill={rgbCss(looks.symbol.color)} stroke={rgbCss(shade(looks.symbol.color, 0.5))} strokeWidth="0.6" fillRule="evenodd">
          <path d={SYMBOLS[wrap(looks.symbol.variant, SYMBOL_COUNT)]} />
        </g>
      )}
      <path d={path} fill="none" stroke={rgbCss(edge)} strokeWidth="3" />
    </svg>
  );
}

/* ----------------------------------- kit ------------------------------------ */

const SHIRT = 'M38 6L14 18L2 50L22 58L30 44V84H90V44L98 58L118 50L106 18L82 6Q60 22 38 6Z';
const SHORTS = 'M30 90H90L96 138H64L60 112L56 138H24Z';

export interface KitLooks {
  shirt: PartLook;
  shirtPattern: PartLook | null;
  shorts: PartLook;
  shortsPattern: PartLook | null;
}

export function KitArt({ looks, size = 140, label }: { looks: KitLooks; size?: number; label?: string }) {
  const uid = safeId(useId());
  return (
    <svg className="x-art x-kit" viewBox="0 0 120 142" width={size} height={Math.round((size * 142) / 120)} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
      <defs>
        <clipPath id={`${uid}-s`}>
          <path d={SHIRT} />
        </clipPath>
        <clipPath id={`${uid}-h`}>
          <path d={SHORTS} />
        </clipPath>
      </defs>
      <path d={SHORTS} fill={rgbCss(looks.shorts.color)} />
      <g clipPath={`url(#${uid}-h)`}>
        {looks.shortsPattern && (
          <g transform="translate(24 90) scale(0.72 0.4)">
            <Pattern variant={looks.shortsPattern.variant} fill={rgbCss(looks.shortsPattern.color)} />
          </g>
        )}
      </g>
      <path d={SHORTS} fill="none" stroke={rgbCss(shade(looks.shorts.color, 0.55))} strokeWidth="2" />
      <path d={SHIRT} fill={rgbCss(looks.shirt.color)} />
      <g clipPath={`url(#${uid}-s)`}>
        {looks.shirtPattern && (
          <g transform="translate(2 6) scale(1.16 0.65)">
            <Pattern variant={looks.shirtPattern.variant} fill={rgbCss(looks.shirtPattern.color)} />
          </g>
        )}
      </g>
      <path d={SHIRT} fill="none" stroke={rgbCss(shade(looks.shirt.color, 0.55))} strokeWidth="2" />
    </svg>
  );
}

/* ------------------------------ option thumbnails ------------------------------ */

const NEUTRAL: Rgb = { r: 120, g: 128, b: 138 };

/** One option of one part, alone, in the colour chosen for that part (so each tile shows what the option would add). */
export function OptionThumb({ role, variant, color }: { role: string; variant: number; color: Rgb }) {
  const neutral = rgbCss(NEUTRAL);
  const c = rgbCss(color);
  switch (role) {
    case 'base':
      return <ShieldArt size={44} looks={{ base: { variant, color }, pattern: null, symbol: null, ribbon: null }} />;
    case 'pattern':
      return <ShieldArt size={44} looks={{ base: { variant: 0, color: NEUTRAL }, pattern: { variant, color }, symbol: null, ribbon: null }} />;
    case 'symbol':
      return <ShieldArt size={44} looks={{ base: { variant: 0, color: NEUTRAL }, pattern: null, symbol: { variant, color }, ribbon: null }} />;
    case 'ribbon':
      return <ShieldArt size={44} looks={{ base: { variant: 0, color: NEUTRAL }, pattern: null, symbol: null, ribbon: { variant, color } }} />;
    case 'shirt':
      return <KitArt size={44} looks={{ shirt: { variant, color }, shirtPattern: null, shorts: { variant: 0, color: NEUTRAL }, shortsPattern: null }} />;
    case 'shirtPattern':
      return <KitArt size={44} looks={{ shirt: { variant: 0, color: NEUTRAL }, shirtPattern: { variant, color }, shorts: { variant: 0, color: NEUTRAL }, shortsPattern: null }} />;
    case 'shorts':
      return <KitArt size={44} looks={{ shirt: { variant: 0, color: NEUTRAL }, shirtPattern: null, shorts: { variant, color }, shortsPattern: null }} />;
    case 'shortsPattern':
      return <KitArt size={44} looks={{ shirt: { variant: 0, color: NEUTRAL }, shirtPattern: null, shorts: { variant: 0, color: NEUTRAL }, shortsPattern: { variant, color } }} />;
    default:
      return (
        <svg viewBox="0 0 24 24" width="32" height="32" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="8" fill={variant % 2 ? c : neutral} />
        </svg>
      );
  }
}
