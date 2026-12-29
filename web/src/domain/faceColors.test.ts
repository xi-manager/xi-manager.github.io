// The game only accepts, for each part of the face, the colours listed in `group.colorIds`; anything else is answered with
// "Wrong color posted". Real lists below come from the game (canvasObject?type=4, 2026-12-29).
import { describe, expect, it } from 'vitest';
import { allowedColors, buildSaveBody, nearestAllowed, parseFaceOptions, type FaceOptions } from './faceEditor';

const REAL_COLOR_IDS: Record<number, number[]> = {
  11: [74, 75, 93, 76, 78, 77, 79, 80, 81, 82, 83, 88, 89, 90, 91, 92, 84],
  12: [61, 60, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71],
  13: [94, 96, 98, 99, 100, 101, 97, 102, 103, 104, 105, 106],
  14: [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71],
  15: [],
  16: [62, 63, 64, 21, 65, 66, 67, 68, 69, 70, 71],
  17: [22, 20, 12],
};
const ids = Array.from(new Set(Object.values(REAL_COLOR_IDS).flat())).sort((a, b) => a - b);

function options(): FaceOptions {
  const raw = {
    playerId: 1,
    items: [
      { type: 11, id: 49, colorId: 77, rgb: [179, 139, 112] },
      { type: 12, id: 95, colorId: 61, rgb: [30, 30, 30] },
      { type: 13, id: 52, colorId: 103, rgb: [166, 150, 140] },
      { type: 14, id: 91, colorId: 63, rgb: [87, 68, 53] },
      { type: 15, id: 56 },
    ],
    groups: Object.entries(REAL_COLOR_IDS).map(([type, colorIds]) => ({
      type: Number(type),
      name: `g${type}`,
      colorIds,
      items: Number(type) === 16 ? [{ id: 0, cost: 0, unlocked: true }, { id: 58, cost: 0, unlocked: true }] : Number(type) === 12 ? [{ id: 95, cost: 0, unlocked: true }, { id: 97, cost: 0, unlocked: true }] : [{ id: type === '11' ? 49 : 1, cost: 0, unlocked: true }].concat([{ id: 49, cost: 0, unlocked: true }, { id: 52, cost: 0, unlocked: true }, { id: 91, cost: 0, unlocked: true }, { id: 56, cost: 0, unlocked: true }, { id: 60, cost: 0, unlocked: true }]),
    })),
    colors: ids.map((id) => ({ id, r: (id * 37) % 256, g: (id * 71) % 256, b: (id * 13) % 256 })),
  };
  return parseFaceOptions(raw) as FaceOptions;
}

describe('colours allowed per part', () => {
  it('parseFaceOptions keeps colorIds per group', () => {
    const o = options();
    expect(o.groups.find((g) => g.type === 11)?.colorIds).toHaveLength(17);
    expect(o.groups.find((g) => g.type === 12)?.colorIds).toHaveLength(12);
    expect(o.groups.find((g) => g.type === 15)?.colorIds).toEqual([]);
  });

  it('allowedColors returns only the colours of that part', () => {
    const o = options();
    expect(allowedColors(o, 11).map((c) => c.id).sort((a, b) => a - b)).toEqual([...REAL_COLOR_IDS[11]].sort((a, b) => a - b));
    expect(allowedColors(o, 17).map((c) => c.id).sort((a, b) => a - b)).toEqual([12, 20, 22]);
    expect(allowedColors(o, 15)).toEqual([]);
    // a hair colour is not a valid skin colour and vice versa
    expect(allowedColors(o, 11).some((c) => c.id === 63)).toBe(false);
    expect(allowedColors(o, 12).some((c) => c.id === 77)).toBe(false);
  });

  it('nearestAllowed keeps an allowed colour and replaces a forbidden one by the nearest allowed', () => {
    const o = options();
    expect(nearestAllowed(o, 12, 63)).toBe(63);
    const fixed = nearestAllowed(o, 16, 61); // 61 is a valid hair colour but NOT a valid beard colour
    expect(REAL_COLOR_IDS[16]).toContain(fixed as number);
    expect(nearestAllowed(o, 15, 63)).toBeUndefined();
  });

  it('a new beard with the hair colour 61 is saved with an allowed colour', () => {
    const o = options();
    const body = buildSaveBody(1, o, { 16: { id: 58 } });
    const beard = body.items.find((i) => i.type === 16);
    expect(beard?.id).toBe(58);
    expect(REAL_COLOR_IDS[16]).toContain(beard?.colorId as number);
  });

  it('a hair colour change sends a colour that belongs to the hair list', () => {
    const o = options();
    const body = buildSaveBody(1, o, { 12: { colorId: 66 } });
    expect(body.items).toEqual([{ type: 12, id: 95, colorId: 66 }]);
  });
});
