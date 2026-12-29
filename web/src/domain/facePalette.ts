// Which colours the editor offers for each feature. The game's palette has 71 colours; showing all of them for every
// feature is noise, so they are grouped and sorted:
//   skin            -> only tones close to real skin tones (and to the player's current one), light to dark
//   hair / brows / beard -> natural hair colours first (dark to light), then fantasy colours (by hue)
//   eyes            -> natural eye colours (browns, greys, muted blues and greens) first, then the rest
import { SKIN_TONES, rgbToHsl, type Rgb } from './face';

export interface PaletteColor {
  id: number;
  r: number;
  g: number;
  b: number;
}

export type PaletteFeature = 'skin' | 'hair' | 'eyes';
export interface SwatchGroup {
  key: 'skin' | 'natural' | 'fantasy';
  colors: PaletteColor[];
}

const dist = (a: Rgb, b: Rgb): number => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
const light = (c: Rgb): number => rgbToHsl(c).l;

/** Black, greys, white and the browns / blondes / reds of real hair. */
export function isNaturalHair(c: Rgb): boolean {
  const { h, s, l } = rgbToHsl(c);
  if (s < 0.18) return true; // black, greys, white
  return h >= 0 && h <= 50 && s <= 0.85 && l <= 0.9;
}

/** Browns and greys, plus muted blues and greens. */
export function isNaturalEye(c: Rgb): boolean {
  const { h, s, l } = rgbToHsl(c);
  if (s < 0.18) return true;
  if (h >= 10 && h <= 50 && s <= 0.8 && l <= 0.6) return true;
  return h >= 80 && h <= 230 && s <= 0.65 && l >= 0.15 && l <= 0.65;
}

/** Skin: close to a real skin tone (or to the current colour of the player). Never empty when the palette has colours. */
export function skinSwatches(colors: PaletteColor[], current?: Rgb | null): PaletteColor[] {
  const refs: Rgb[] = current ? [...SKIN_TONES, current] : SKIN_TONES;
  const near = (c: PaletteColor) => Math.min(...refs.map((r) => dist(c, r)));
  let picked = colors.filter((c) => near(c) <= 85);
  if (picked.length < 8) picked = [...colors].sort((a, b) => near(a) - near(b)).slice(0, Math.min(12, colors.length));
  return picked.sort((a, b) => light(b) - light(a) || a.id - b.id);
}

/** Swatch groups for a feature, each sorted (skin: light to dark; hair: dark to light; fantasy: by hue). */
export function paletteFor(feature: PaletteFeature, colors: PaletteColor[], current?: Rgb | null): SwatchGroup[] {
  if (feature === 'skin') {
    const skin = skinSwatches(colors, current);
    return skin.length ? [{ key: 'skin', colors: skin }] : [];
  }
  const natural = feature === 'eyes' ? isNaturalEye : isNaturalHair;
  const nat = colors.filter(natural).sort((a, b) => light(a) - light(b) || a.id - b.id);
  const fan = colors
    .filter((c) => !natural(c))
    .sort((a, b) => {
      const ha = rgbToHsl(a);
      const hb = rgbToHsl(b);
      return ha.h - hb.h || ha.l - hb.l || a.id - b.id;
    });
  const out: SwatchGroup[] = [];
  if (nat.length) out.push({ key: 'natural', colors: nat });
  if (fan.length) out.push({ key: 'fantasy', colors: fan });
  return out;
}
