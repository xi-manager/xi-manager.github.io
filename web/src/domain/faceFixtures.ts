// Test data for the face editor: a GET /api/face/options answer in the documented shape (items, groups, 71 colours).
// Ids are the real ones of the game; the 71-colour palette is INVENTED in its values (the shape is the real one).
import { skinSwatches } from './facePalette';
import { ACCESSORY_PAID, BROW_IDS, EYES_IDS, FACIAL_IDS, HAIR_IDS, hslToRgb } from './face';
import type { FaceOptions } from './faceEditor';
import type { PaletteColor } from './facePalette';

const SKINS: [number, number, number][] = [
  [247, 219, 196],
  [240, 205, 178],
  [234, 192, 160],
  [179, 139, 112], // id 4: the skin of the sample player
  [222, 176, 140],
  [211, 160, 120],
  [160, 118, 90],
  [141, 99, 72],
  [120, 84, 60],
  [96, 66, 49],
  [80, 55, 40],
  [255, 224, 189],
];
const HAIRS: [number, number, number][] = [
  [20, 16, 14], // 13
  [30, 24, 20], // 14
  [45, 32, 24], // 15
  [87, 68, 53], // 16: hair and brows of the sample player
  [124, 82, 44], // 17
  [150, 100, 50], // 18
  [178, 128, 56], // 19
  [166, 150, 140], // 20: eyes of the sample player (grey-brown)
  [202, 170, 98], // 21
  [230, 200, 130], // 22
  [120, 120, 120], // 23
  [235, 235, 235], // 24
];

export function palette71(): PaletteColor[] {
  const out: PaletteColor[] = [];
  let id = 1;
  for (const [r, g, b] of SKINS) out.push({ id: id++, r, g, b });
  for (const [r, g, b] of HAIRS) out.push({ id: id++, r, g, b });
  for (let i = 0; id <= 71; i++) {
    const c = hslToRgb(((i * 360) / 47 + 55) % 360, 0.95, 0.5); // saturated: never a natural hair colour
    out.push({ id: id++, r: c.r, g: c.g, b: c.b });
  }
  return out;
}

/** The sample player: skin colour 4, hair 95 (colour 16), eyes 52 (colour 20), eyebrows 93 (colour 16), mouth 56, no facial hair, no accessory. */
export function makeOptions(): FaceOptions {
  const base = buildOptions();
  // like the real game: each part only takes the colours of its own list (skin: skin-like tones; mouth: none; accessories: 3)
  const allIds = base.colors.map((c) => c.id);
  const skinIds = skinSwatches(base.colors).map((c) => c.id);
  const listFor = (type: number): number[] => (type === 11 ? skinIds : type === 15 ? [] : type === 17 ? allIds.slice(0, 3) : allIds);
  return { ...base, groups: base.groups.map((g) => ({ ...g, colorIds: listFor(g.type) })) };
}

function buildOptions(): FaceOptions {
  const colors = palette71();
  const rgb = (colorId: number) => {
    const c = colors.find((x) => x.id === colorId) as PaletteColor;
    return { r: c.r, g: c.g, b: c.b };
  };
  const free = (ids: readonly number[]) => ids.map((id) => ({ id, cost: 0, unlocked: true }));
  return {
    playerId: 16960749,
    items: [
      { type: 11, id: 49, colorId: 4, rgb: rgb(4) },
      { type: 12, id: 95, colorId: 16, rgb: rgb(16) },
      { type: 13, id: 52, colorId: 20, rgb: rgb(20) },
      { type: 14, id: 93, colorId: 16, rgb: rgb(16) },
      { type: 15, id: 56 },
    ],
    groups: [
      { type: 11, name: 'Face', colorIds: [], items: free([49]) },
      { type: 12, name: 'Hair', colorIds: [], items: free([0, ...HAIR_IDS]) },
      { type: 13, name: 'Eyes', colorIds: [], items: free(EYES_IDS) },
      { type: 14, name: 'Eyebrows', colorIds: [], items: free(BROW_IDS) },
      { type: 15, name: 'Mouth', colorIds: [], items: free([56]) },
      { type: 16, name: 'Facial hair', colorIds: [], items: free([0, ...FACIAL_IDS]) },
      {
        type: 17,
        name: 'Accessories',
        colorIds: [],
        items: [
          { id: 0, cost: 0, unlocked: true },
          { id: 60, cost: 0, unlocked: true },
          { id: ACCESSORY_PAID, cost: 5, unlocked: false },
        ],
      },
    ],
    colors,
  };
}
