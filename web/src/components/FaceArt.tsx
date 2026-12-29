// Face renderer v2: our own flat-vector portrait (no filters, gradients only), proportions of an adult:
// long face with jaw and chin shading, neck, shoulders and a kit collar in the team colour, ears, a nose with a soft
// shadow, small eyes, thin natural eyebrows, a neutral mouth, hair in 2-3 tones, facial hair as stubble / moustache /
// beards, glasses. Ageing (>= 33 grey temples, >= 38 more grey and lines) comes from the player's age.
// Detail levels: > 44 px = full (gradients, highlights, lines), <= 44 px = lite (flat fills, fewer strokes).
// Memoised per descriptor: the markup only depends on `faceKey(...)`.
import { memo, useMemo, type ReactElement } from 'react';
import { ACCESSORY_GLASSES, agedColor, ageLook, hash32, luminance, mixRgb, rgbCss, shade, type FaceSpec, type Rgb } from '../domain/face';

export const NEUTRAL_SHIRT: Rgb = { r: 44, g: 71, b: 58 };
export const FULL_DETAIL_MIN = 45;

const HEAD = 'M32 9 C40.5 9 44.5 15.5 44.5 24 C44.5 29 43.5 33 41.5 37 C39.5 41 36.5 44.5 32 44.5 C27.5 44.5 24.5 41 22.5 37 C20.5 33 19.5 29 19.5 24 C19.5 15.5 23.5 9 32 9 Z';
const NECK = 'M26.3 36 L26.3 48 C26.3 51.5 28.6 54.5 32 54.5 C35.4 54.5 37.7 51.5 37.7 48 L37.7 36 Z';
const SHOULDERS = 'M5 62 C7 54 15 50.8 24.4 49.6 C26 54.4 38 54.4 39.6 49.6 C49 50.8 57 54 59 62 Z';
const COLLAR = 'M24.4 49.6 C26 54.4 38 54.4 39.6 49.6';

interface HairArt {
  front: string;
  back?: string;
  /** highlight strokes */
  hl: string[];
  /** parting / texture lines drawn in the shadow tone */
  lines?: string[];
  /** curls drawn as circles [cx, cy, r] instead of `front` */
  circles?: [number, number, number][];
  opacity?: number;
}

const CAP = 'M19.4 24 C18.2 11 24 6 32 6 C40 6 45.8 11 44.6 24 C44 19.6 42.4 15.6 39.4 13.8 C35.6 14.8 28.4 14.8 24.6 13.8 C21.6 15.6 20 19.6 19.4 24 Z';

/** Hair per REAL style id (type 12). */
const HAIR: Record<number, HairArt> = {
  50: { front: 'M19.4 24 C18.2 11.5 24 6.6 32 6.6 C40 6.6 45.8 11.5 44.6 24 C44 19.6 42.4 15.6 39.4 13.8 C35.6 14.8 28.4 14.8 24.6 13.8 C21.6 15.6 20 19.6 19.4 24 Z', hl: ['M25 9.6 C29 7.8 35 7.8 39 9.6'] },
  51: {
    front: 'M19.2 25 C17.6 11 23.6 6 33 6 C41.6 6 46.2 11.2 44.8 25 C44 19.6 42 15.4 38.6 13.6 C35 12.6 29 13.2 25 14.4 C22 15.8 20.2 20 19.2 25 Z',
    hl: ['M30 7.4 C37 7 42.4 9.8 44 16'],
    lines: ['M27 7.4 C27.8 10 28.8 12 30.2 13.4'],
  },
  75: {
    front: 'M19.4 24 C17.6 11 21.6 5.2 28.5 3.8 C34 2.8 40 3.8 43.4 8 C45.6 11 45.4 17.5 44.6 24 C43.6 19.2 41.6 15 38.6 13.6 C34 12.6 29 12.8 25.2 14 C22 15.6 20.2 19.6 19.4 24 Z',
    hl: ['M26 6.6 C30 4.8 36 5 40 8', 'M24 10.4 C27 8.8 31 8.4 34 9'],
    lines: ['M33 5 C34 8 33.6 10.6 32.6 12.4'],
  },
  76: {
    front: 'M19.6 23.5 C18.4 11 24.4 7 32 7 C39.6 7 45.6 11 44.4 23.5 C43.8 18.4 42.4 14 40.2 11.6 C36.4 10 27.6 10 23.8 11.6 C21.6 14 20.2 18.4 19.6 23.5 Z',
    hl: ['M24 10.4 C28 8 36 8 40 10.4', 'M22.4 14 C27 10.8 37 10.8 41.6 14'],
  },
  77: {
    front: 'M18.4 29 C16.6 11 22.6 5.4 32 5.4 C41.4 5.4 47.4 11 45.6 29 C45 21.4 43.6 16 40.6 13.6 C36.4 12 28 12.2 23.6 14 C20.6 16.4 19 21.8 18.4 29 Z',
    hl: ['M24 8.8 C29 6.4 37 6.6 41 10', 'M20.2 18 C19.8 22 19.4 25 19.2 27.6'],
    lines: ['M29 6.6 C30 9 31 11 33 12.8'],
  },
  78: {
    front:
      'M19.8 23 C19.2 13 24.6 8.4 32 8.4 C39.4 8.4 44.8 13 44.2 23 C43.6 19.6 42.6 17.4 41.2 16 C40 13.6 38 11.6 36 11.2 C34.4 11 33 12 32 13.2 C31 12 29.6 11 28 11.2 C26 11.6 24 13.6 22.8 16 C21.4 17.4 20.4 19.6 19.8 23 Z',
    hl: ['M25 10.6 C29 8.8 35 8.8 39 10.6'],
  },
  94: {
    front: CAP,
    hl: [],
    circles: [
      [21.4, 17.6, 3.8],
      [24, 11.8, 4],
      [29, 8.4, 4.2],
      [35, 8.4, 4.2],
      [40, 11.8, 4],
      [42.6, 17.6, 3.8],
      [32, 6.6, 3.6],
      [27, 13.2, 3.4],
      [37, 13.2, 3.4],
      [32, 11.6, 3.6],
      [20.4, 22.8, 2.6],
      [43.6, 22.8, 2.6],
    ],
  },
  95: {
    front:
      'M19.6 23 C18.8 15.5 20.2 11.4 23 9.6 L23.6 5.6 L27.6 8.4 L29.6 3.8 L33.4 8 L36.8 4.4 L38.4 8.8 L42.4 7.6 L42 11.6 C44.4 14 44.6 18.6 44.4 23 C43.6 19.4 42 15 39 13.8 C35 12.8 29 12.8 25.2 13.8 C22.2 15 20.4 19.4 19.6 23 Z',
    hl: ['M25 8.6 L29.4 6.6', 'M33 7.6 L36.6 7'],
  },
  96: {
    back: 'M18.6 25 C15.6 11 22 5 32 5 C42 5 48.4 11 45.4 25 L47.2 44 C47.6 49.4 45 53 41.6 52.4 L40.2 39 L23.8 39 L22.4 52.4 C19 53 16.4 49.4 16.8 44 Z',
    front: 'M18.8 32 C16.8 12 23 6 32 6 C41 6 47.2 12 45.2 32 C44.8 22 43 16.4 40 13.8 C36.4 12 27.6 12 24 13.8 C21 16.4 19.2 22 18.8 32 Z',
    hl: ['M24 8.6 C28 6.6 36 6.6 40 8.6', 'M18.4 34 C18 40 18.4 46 19.6 50'],
    lines: ['M32 6.4 C32 9 31.6 11 30.4 13.2'],
  },
  97: {
    front: 'M19.8 23.5 C19 13.4 24.2 9.2 32 9.2 C39.8 9.2 45 13.4 44.2 23.5 C43.5 18.6 42 15.4 39.6 13.8 C35.6 12.8 28.4 12.8 24.4 13.8 C22 15.4 20.5 18.6 19.8 23.5 Z',
    hl: [],
    opacity: 0.72,
  },
};

/** Eyebrows per REAL style id (type 14): [path of the LEFT brow, stroke width, opacity]. The right brow is the mirror. */
const BROWS: Record<number, [string, number, number]> = {
  54: ['M23.8 22.4 C25.4 21.4 27.8 21.2 29.6 21.8', 0.9, 1],
  55: ['M23.5 22.8 C25 20.8 28 20.6 29.8 22', 1.2, 1],
  69: ['M23.6 22.2 L29.8 21.6', 1.9, 1],
  70: ['M23.4 23 C25 20.6 28.6 20.4 30 21.8', 1.9, 1],
  90: ['M23.8 21.2 L29.8 22.4', 1.5, 1],
  91: ['M23.8 22.4 C25.4 20 28 20 29.7 21.5', 0.8, 1],
  92: ['M23.4 22.4 C25.4 20.8 28 20.8 30 21.8', 2.4, 0.92],
  93: ['M23 22.4 C25 21.4 28 21.4 30.4 22', 0.9, 0.6],
};

const MOUSTACHE = 'M26.2 36.4 C28 34.4 30.6 34.8 32 35.8 C33.4 34.8 36 34.4 37.8 36.4 C36.6 38 34.6 37.6 32 37 C29.4 37.6 27.4 38 26.2 36.4 Z';
const BEARD_MASK = 'M20.6 28 C20.8 36 24.6 42.4 32 44.2 C39.4 42.4 43.2 36 43.4 28 C42 33 40 36.8 38 38.6 C36 36.6 34 36.2 32 36.2 C30 36.2 28 36.6 26 38.6 C24 36.8 22 33 20.6 28 Z';

/** Facial hair per REAL id (type 16): shapes drawn in the facial colour. */
const FACIAL: Record<number, { shapes: { d: string; o?: number }[]; lipPatch?: boolean }> = {
  58: { shapes: [{ d: BEARD_MASK, o: 0.3 }, { d: 'M28.4 35.8 C30 34.8 34 34.8 35.6 35.8 C34 37.2 30 37.2 28.4 35.8 Z', o: 0.22 }] },
  59: { shapes: [{ d: MOUSTACHE }] },
  68: { shapes: [{ d: MOUSTACHE }, { d: 'M28 40.4 C28.4 39 30 38.8 32 38.8 C34 38.8 35.6 39 36 40.4 C36.6 42.6 35.4 45.2 32 45.4 C28.6 45.2 27.4 42.6 28 40.4 Z' }] },
  71: { shapes: [{ d: 'M20.4 26 C20.6 36.4 24.6 42.8 32 44.7 C39.4 42.8 43.4 36.4 43.6 26 L42.6 26 C42.4 35 39 41 32 43 C25 41 21.6 35 21.4 26 Z' }] },
  72: {
    shapes: [{ d: 'M20.4 27 C20.6 37 24.4 43.4 32 45.2 C39.6 43.4 43.4 37 43.6 27 C42.4 31.6 40.4 34.6 38.6 36 C36.6 34.6 34.4 34.2 32 34.2 C29.6 34.2 27.4 34.6 25.4 36 C23.6 34.6 21.6 31.6 20.4 27 Z' }, { d: MOUSTACHE }],
    lipPatch: true,
  },
  73: {
    shapes: [{ d: 'M19.8 25 C19.6 37.4 24 45.6 32 47.4 C40 45.6 44.4 37.4 44.2 25 C43 30.6 41 34 39 35.4 C37 34 34.6 33.6 32 33.6 C29.4 33.6 27 34 25 35.4 C23 34 21 30.6 19.8 25 Z' }, { d: MOUSTACHE }],
    lipPatch: true,
  },
  74: {
    shapes: [{ d: 'M19.8 25 C19.4 38 23.4 47 32 51 C40.6 47 44.6 38 44.2 25 C43 31 41 34.4 39 35.6 C37 34 34.6 33.6 32 33.6 C29.4 33.6 27 34 25 35.6 C23 34.4 21 31 19.8 25 Z' }, { d: MOUSTACHE }],
    lipPatch: true,
  },
  98: { shapes: [{ d: MOUSTACHE }, { d: 'M30.4 40.6 C30.8 39.8 33.2 39.8 33.6 40.6 C33.4 42.4 32.8 43.6 32 44 C31.2 43.6 30.6 42.4 30.4 40.6 Z' }, { d: 'M31.4 44 C31.8 45.6 32.2 45.6 32.6 44 Z' }] },
  99: { shapes: [{ d: BEARD_MASK, o: 0.62 }, { d: MOUSTACHE, o: 0.7 }] },
};

/** Everything that changes the picture; two calls with the same key produce identical markup. */
export function faceKey(spec: FaceSpec, shirt: Rgb, size: number, age: number | undefined): string {
  const a = ageLook(age);
  const c = (v: Rgb) => `${v.r},${v.g},${v.b}`;
  return [
    c(spec.skin),
    spec.hairId,
    c(spec.hair),
    spec.eyesId,
    c(spec.eyes),
    spec.browId,
    c(spec.brow),
    spec.mouthId,
    spec.facialId,
    c(spec.facial),
    spec.accId,
    spec.generated ? 'g' : 'r',
    c(shirt),
    size > 44 ? 'F' : 'L',
    a.grey,
    a.lines,
  ].join('|');
}

interface Tones {
  hair: Rgb;
  hairHi: Rgb;
  hairSh: Rgb;
  facial: Rgb;
  brow: Rgb;
  skin: Rgb;
  skinDk: Rgb;
  skinLt: Rgb;
  lip: Rgb;
}

function tones(spec: FaceSpec, grey: number): Tones {
  const hair = agedColor(spec.hair, grey);
  const dark = luminance(hair) < 0.2;
  return {
    hair,
    hairHi: mixRgb(hair, { r: 255, g: 255, b: 255 }, dark ? 0.3 : 0.22),
    hairSh: shade(hair, 0.62),
    facial: agedColor(spec.facial, grey, 1.4),
    brow: agedColor(spec.brow, grey, 0.9),
    skin: spec.skin,
    skinDk: shade(spec.skin, 0.72),
    skinLt: mixRgb(spec.skin, { r: 255, g: 255, b: 255 }, 0.18),
    lip: mixRgb(shade(spec.skin, 0.72), { r: 150, g: 70, b: 70 }, 0.28),
  };
}

const MIRROR = 'translate(64 0) scale(-1 1)';

function Hair({ id, fill, tn, full, uid, age }: { id: number; fill: Rgb; tn: Tones; full: boolean; uid: string; age: ReturnType<typeof ageLook> }): ReactElement | null {
  const art = HAIR[id];
  if (!art) return null;
  const hair = rgbCss(fill);
  const op = art.opacity ?? 1;
  const temples = full && age.temples > 0;
  const templeColor = rgbCss(mixRgb(fill, { r: 232, g: 232, b: 232 }, 0.8));
  return (
    <>
      {/* soft shadow the hairline casts on the forehead (clipped to the head) */}
      {full && (
        <g clipPath={`url(#${uid}h)`}>
          <path d={art.front} transform="translate(0 1.3)" fill={rgbCss(tn.skinDk)} opacity="0.3" />
        </g>
      )}
      {art.circles ? (
        <g fill={hair}>
          {art.circles.map(([cx, cy, r], i) => (
            <circle key={i} cx={cx} cy={cy} r={r} />
          ))}
        </g>
      ) : (
        <path d={art.front} fill={hair} opacity={op} />
      )}
      {full && art.circles && (
        <g fill={rgbCss(tn.hairHi)} opacity="0.32">
          {art.circles.slice(0, 7).map(([cx, cy, r], i) => (
            <circle key={i} cx={cx - r * 0.25} cy={cy - r * 0.3} r={r * 0.5} />
          ))}
        </g>
      )}
      {full && art.hl.length > 0 && <path d={art.hl.join(' ')} fill="none" stroke={rgbCss(tn.hairHi)} strokeWidth="0.7" strokeLinecap="round" opacity="0.55" />}
      {full && art.lines && <path d={art.lines.join(' ')} fill="none" stroke={rgbCss(tn.hairSh)} strokeWidth="0.55" strokeLinecap="round" opacity="0.7" />}
      {temples && (
        <g clipPath={`url(#${uid}t)`} opacity={0.85 * age.temples}>
          <ellipse cx="20.6" cy="19.5" rx="2.8" ry="6.4" fill={templeColor} />
          <ellipse cx="43.4" cy="19.5" rx="2.8" ry="6.4" fill={templeColor} />
        </g>
      )}
    </>
  );
}

function Eye({ id, iris, full, skinDk }: { id: number; iris: Rgb; full: boolean; skinDk: Rgb }): ReactElement {
  if (!full) return <ellipse cx="26.6" cy="25.6" rx="1.55" ry={id === 53 ? 0.85 : 1.05} fill={rgbCss(shade(iris, 0.45))} />;
  const narrow = id === 53;
  const sclera = narrow ? 'M24.3 25.8 C25.6 24.6 28.2 24.6 28.8 25.8 C27.7 26.7 25.4 26.8 24.3 25.8 Z' : 'M24.2 25.6 C25.5 24.1 28.2 24.1 28.8 25.6 C27.8 26.9 25.4 27 24.2 25.6 Z';
  return (
    <>
      <path d={sclera} fill="#ece6df" />
      <circle cx="26.6" cy={narrow ? 25.7 : 25.5} r={narrow ? 1 : 1.15} fill={rgbCss(iris)} />
      <circle cx="26.6" cy={narrow ? 25.7 : 25.5} r="0.5" fill="#15100e" />
      <circle cx="26.2" cy="25.2" r="0.28" fill="#fff" opacity="0.8" />
      <path d={narrow ? 'M24 25.9 C25.4 24.2 28.4 24.2 29 25.9' : 'M24 25.6 C25.4 23.8 28.4 23.8 29 25.6'} fill="none" stroke={rgbCss(shade(skinDk, 0.7))} strokeWidth={narrow ? 0.8 : 0.6} strokeLinecap="round" />
    </>
  );
}

function FaceMarkup({ spec, shirt, size, age, uid }: { spec: FaceSpec; shirt: Rgb; size: number; age: number | undefined; uid: string }): ReactElement {
  const full = size >= FULL_DETAIL_MIN;
  const look = ageLook(age);
  const tn = tones(spec, look.grey);
  const skin = rgbCss(spec.skin);
  const skinDk = rgbCss(tn.skinDk);
  const hairArt = HAIR[spec.hairId];
  const hasHair = spec.hairId !== 0 && !!hairArt;
  const brow = BROWS[spec.browId] ?? BROWS[54];
  const browW = (brow[1] + look.browWeight) * (full ? 1 : 1.3);
  const facial = FACIAL[spec.facialId];
  const kitLt = luminance(shirt) > 0.55 ? shade(shirt, 0.6) : mixRgb(shirt, { r: 255, g: 255, b: 255 }, 0.4);
  const bustFill = full ? `url(#${uid}k)` : rgbCss(shirt);

  return (
    <>
      <defs>
        <clipPath id={`${uid}c`}>
          <circle cx="32" cy="30" r="26" />
        </clipPath>
        {full && (
          <>
            <clipPath id={`${uid}h`}>
              <path d={HEAD} />
            </clipPath>
            {hairArt && (
              <clipPath id={`${uid}t`}>
                <path d={hairArt.front} />
              </clipPath>
            )}
            <linearGradient id={`${uid}s`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={rgbCss(shade(spec.skin, 1.05))} />
              <stop offset="0.55" stopColor={skin} />
              <stop offset="1" stopColor={rgbCss(shade(spec.skin, 0.9))} />
            </linearGradient>
            <linearGradient id={`${uid}n`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={rgbCss(shade(spec.skin, 0.66))} />
              <stop offset="0.5" stopColor={rgbCss(shade(spec.skin, 0.82))} />
              <stop offset="1" stopColor={rgbCss(shade(spec.skin, 0.86))} />
            </linearGradient>
            <linearGradient id={`${uid}k`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={rgbCss(shade(shirt, 1.15))} />
              <stop offset="1" stopColor={rgbCss(shade(shirt, 0.82))} />
            </linearGradient>
          </>
        )}
      </defs>
      <circle cx="32" cy="30" r="26" fill="var(--surface-3)" />
      <g clipPath={`url(#${uid}c)`}>
        {hairArt?.back && hasHair && <path d={hairArt.back} fill={rgbCss(tn.hairSh)} />}
        <path d={NECK} fill={full ? `url(#${uid}n)` : rgbCss(shade(spec.skin, 0.82))} />
        <path d={SHOULDERS} fill={bustFill} />
        <path d={COLLAR} fill="none" stroke={rgbCss(kitLt)} strokeWidth={full ? 1.5 : 1.8} strokeLinecap="round" />
        {/* ears */}
        <ellipse cx="19.4" cy="26.5" rx="2.1" ry="3.4" fill={rgbCss(shade(spec.skin, 0.92))} />
        <ellipse cx="44.6" cy="26.5" rx="2.1" ry="3.4" fill={rgbCss(shade(spec.skin, 0.86))} />
        {full && <path d="M19.2 24.8 C18.4 26 18.6 27.6 19.6 28.4 M44.8 24.8 C45.6 26 45.4 27.6 44.4 28.4" fill="none" stroke={skinDk} strokeWidth="0.5" opacity="0.5" />}
        {/* head */}
        <path d={HEAD} fill={full ? `url(#${uid}s)` : skin} />
        {full && (
          <>
            <path d="M20 27 C20.3 33 22.5 38.5 26.5 42 C27.8 43.2 29.5 44 32 44.3 C28 43.6 24.5 40.5 22.4 36.5 C21 33.5 20.2 30.5 20 27 Z" fill={skinDk} opacity="0.18" />
            <g transform={MIRROR}>
              <path d="M20 27 C20.3 33 22.5 38.5 26.5 42 C27.8 43.2 29.5 44 32 44.3 C28 43.6 24.5 40.5 22.4 36.5 C21 33.5 20.2 30.5 20 27 Z" fill={skinDk} opacity="0.3" />
            </g>
            <ellipse cx="32" cy="43" rx="4.6" ry="1.1" fill={skinDk} opacity="0.12" />
            {/* ageing lines */}
            {look.lines >= 1 && (
              <g fill="none" stroke={skinDk} strokeLinecap="round" strokeWidth="0.5" opacity={look.lines === 2 ? 0.3 : 0.16}>
                <path d="M26.4 17.6 C29.4 17 34.6 17 37.6 17.6" />
                <path d="M28.6 33 C27.4 35 27.4 37 28 38.4 M35.4 33 C36.6 35 36.6 37 36 38.4" />
                {look.lines === 2 && (
                  <>
                    <path d="M27.2 19.4 C29.6 18.9 34.4 18.9 36.8 19.4" />
                    <path d="M23.6 25 L22.4 24.4 M23.7 26.1 L22.5 26.6 M40.4 25 L41.6 24.4 M40.3 26.1 L41.5 26.6" />
                    <path d="M24.6 27.6 C26 28.4 28 28.4 29 27.6 M35 27.6 C36 28.4 38 28.4 39.4 27.6" opacity="0.6" />
                  </>
                )}
              </g>
            )}
          </>
        )}
        {/* eyes */}
        <Eye id={spec.eyesId} iris={spec.eyes} full={full} skinDk={tn.skinDk} />
        <g transform={MIRROR}>
          <Eye id={spec.eyesId} iris={spec.eyes} full={full} skinDk={tn.skinDk} />
        </g>
        {/* eyebrows */}
        <g fill="none" stroke={rgbCss(tn.brow)} strokeWidth={browW} strokeLinecap="round" opacity={brow[2]}>
          <path d={brow[0]} />
          <path d={brow[0]} transform={MIRROR} />
        </g>
        {/* nose with a soft shadow */}
        {full ? (
          <>
            <path d="M33.6 24.2 C34.3 28 35.4 30.6 35.6 32.6 C35 33.2 34.2 33.6 33.4 33.8 C33.6 30 33.4 27 33.6 24.2 Z" fill={skinDk} opacity="0.16" />
            <path d="M30.3 24.4 C30.5 27.6 30.2 30.4 29.2 32.4" fill="none" stroke={skinDk} strokeWidth="0.7" strokeLinecap="round" opacity="0.32" />
            <path d="M29 32.6 C30 34.2 34 34.2 35 32.6" fill="none" stroke={skinDk} strokeWidth="0.8" strokeLinecap="round" opacity="0.55" />
            <ellipse cx="30.4" cy="33.4" rx="0.6" ry="0.35" fill={skinDk} opacity="0.6" />
            <ellipse cx="33.6" cy="33.4" rx="0.6" ry="0.35" fill={skinDk} opacity="0.6" />
            <ellipse cx="31.6" cy="31" rx="0.9" ry="1.5" fill="#fff" opacity="0.1" />
          </>
        ) : (
          <path d="M31.4 26.4 C31.2 29.6 30.2 31.6 29.6 32.6 C30.6 33.4 33.4 33.4 34.4 32.6" fill="none" stroke={skinDk} strokeWidth="0.8" strokeLinecap="round" opacity="0.6" />
        )}
        {/* facial hair, then the lips on top */}
        {facial && (
          <g fill={rgbCss(tn.facial)}>
            {facial.shapes.map((s, i) => (
              <path key={i} d={s.d} opacity={s.o ?? 1} />
            ))}
          </g>
        )}
        {facial?.lipPatch && <ellipse cx="32" cy="38.6" rx="3.9" ry="1.7" fill={rgbCss(shade(spec.skin, 0.92))} opacity="0.95" />}
        {full ? (
          <>
            <path d="M29 38.2 C30.5 37.3 31.5 37.5 32 37.7 C32.5 37.5 33.5 37.3 35 38.2 C33.5 38.6 30.5 38.6 29 38.2 Z" fill={rgbCss(tn.lip)} opacity="0.5" />
            <path d="M29.8 38.9 C31 40.1 33 40.1 34.2 38.9 C33 39.3 31 39.3 29.8 38.9 Z" fill={rgbCss(tn.lip)} opacity="0.35" />
            <path d="M28.6 38.3 C30.2 38.8 33.8 38.8 35.4 38.3" fill="none" stroke={rgbCss(shade(tn.lip, 0.8))} strokeWidth="0.85" strokeLinecap="round" />
          </>
        ) : (
          <path d="M28.8 38.4 C30.4 38.9 33.6 38.9 35.2 38.4" fill="none" stroke={rgbCss(shade(tn.lip, 0.8))} strokeWidth="1.1" strokeLinecap="round" />
        )}
        {/* bald: a bit of light on the scalp and hair only at the sides */}
        {!hasHair && (
          <>
            {full && (
              <g clipPath={`url(#${uid}h)`}>
                <ellipse cx="30" cy="12" rx="6.4" ry="2.8" fill="#fff" opacity="0.14" />
              </g>
            )}
            <path d="M19.6 26 C19.2 20 20.2 16.5 22.6 14.6 C21.8 18 21.8 22 22.2 26.6 Z" fill={rgbCss(tn.hair)} />
            <g transform={MIRROR}>
              <path d="M19.6 26 C19.2 20 20.2 16.5 22.6 14.6 C21.8 18 21.8 22 22.2 26.6 Z" fill={rgbCss(tn.hair)} />
            </g>
          </>
        )}
        {hasHair && <Hair id={spec.hairId} fill={tn.hair} tn={tn} full={full} uid={uid} age={look} />}
        {/* accessory: glasses */}
        {spec.accId === ACCESSORY_GLASSES && (
          <g fill="rgba(255,255,255,0.07)" stroke="#232323" strokeWidth={full ? 0.75 : 1} strokeLinejoin="round" strokeLinecap="round">
            <rect x="23.2" y="23.2" width="6.6" height="4.8" rx="1.7" />
            <rect x="34.2" y="23.2" width="6.6" height="4.8" rx="1.7" />
            <path d="M29.8 24.8 C30.8 24.2 33.2 24.2 34.2 24.8" fill="none" />
            <path d="M23.2 24.4 L19.6 23.8 M40.8 24.4 L44.4 23.8" fill="none" />
          </g>
        )}
      </g>
      {spec.generated && <circle cx="32" cy="30" r="25" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" opacity="0.55" />}
    </>
  );
}

export interface FaceArtProps {
  spec: FaceSpec;
  /** Kit colour (team colour). */
  shirt?: Rgb;
  size?: number;
  /** Player age: >= 33 grey temples, >= 38 more grey and lines. Unknown = young. */
  age?: number;
}

/** The face as SVG (own drawing). Pure and deterministic: the same spec / age / kit / detail level renders the same markup. */
export const FaceArt = memo(function FaceArt({ spec, shirt = NEUTRAL_SHIRT, size = 40, age }: FaceArtProps) {
  const key = faceKey(spec, shirt, size, age);
  const uid = useMemo(() => `fa${hash32(key).toString(36)}`, [key]);
  const look = ageLook(age);
  // The markup depends on the key only (memoised per descriptor).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const body = useMemo(() => <FaceMarkup spec={spec} shirt={shirt} size={size} age={age} uid={uid} />, [key]);
  return (
    <svg
      width={size}
      height={size}
      viewBox="6 4 52 52"
      focusable="false"
      aria-hidden="true"
      className="face-art"
      data-hair={spec.hairId}
      data-brow={spec.browId}
      data-eyes={spec.eyesId}
      data-mouth={spec.mouthId}
      data-facial={spec.facialId}
      data-acc={spec.accId}
      data-grey={look.grey}
      data-lines={look.lines}
      data-detail={size >= FULL_DETAIL_MIN ? 'full' : 'lite'}
    >
      {body}
    </svg>
  );
});
