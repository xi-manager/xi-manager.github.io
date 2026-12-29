// Renderer v2: every real style draws, ageing changes the picture, the small sizes are lighter, no filters, same input = same markup.
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ACCESSORY_GLASSES, BROW_IDS, EYES_IDS, FACIAL_IDS, HAIR_IDS, fallbackFace, makeFace } from '../domain/face';
import { FaceArt, faceKey } from './FaceArt';

afterEach(cleanup);

const svgOf = (ui: ReactElement) => {
  const { container } = render(ui);
  return container.querySelector('svg.face-art') as SVGElement;
};
const count = (svg: SVGElement) => svg.querySelectorAll('*').length;
const hasTag = (svg: SVGElement, tag: string) => [...svg.querySelectorAll('*')].some((e) => e.tagName === tag);

describe('FaceArt v2', () => {
  it('every real hair style (and bald), eyebrow, eyes, facial hair and glasses renders at every size', () => {
    for (const size of [32, 44, 64, 96, 160]) {
      for (const hairId of [0, ...HAIR_IDS]) {
        const svg = svgOf(<FaceArt spec={makeFace({ hairId })} size={size} />);
        expect(svg.getAttribute('data-hair')).toBe(String(hairId));
        expect(svg.getAttribute('width')).toBe(String(size));
        cleanup();
      }
      for (const browId of BROW_IDS) {
        expect(svgOf(<FaceArt spec={makeFace({ browId })} size={size} />).getAttribute('data-brow')).toBe(String(browId));
        cleanup();
      }
      for (const eyesId of EYES_IDS) {
        expect(svgOf(<FaceArt spec={makeFace({ eyesId })} size={size} />).getAttribute('data-eyes')).toBe(String(eyesId));
        cleanup();
      }
      for (const facialId of [0, ...FACIAL_IDS]) {
        expect(svgOf(<FaceArt spec={makeFace({ facialId })} size={size} />).getAttribute('data-facial')).toBe(String(facialId));
        cleanup();
      }
    }
    const glasses = svgOf(<FaceArt spec={makeFace({ accId: ACCESSORY_GLASSES })} size={96} />);
    expect(glasses.getAttribute('data-acc')).toBe('60');
    expect(glasses.querySelectorAll('rect').length).toBe(2); // two lenses
  });

  it('the styles really look different (distinct markup for each hair, brow and facial hair id)', () => {
    const html = (parts: Parameters<typeof makeFace>[0]) => {
      const svg = svgOf(<FaceArt spec={makeFace(parts)} size={96} />);
      const out = svg.innerHTML.replace(/fa[0-9a-z]+/g, 'ID'); // the unique ids differ with the key by design
      cleanup();
      return out;
    };
    expect(new Set([0, ...HAIR_IDS].map((hairId) => html({ hairId }))).size).toBe(11);
    expect(new Set(BROW_IDS.map((browId) => html({ browId }))).size).toBe(8);
    expect(new Set([0, ...FACIAL_IDS].map((facialId) => html({ facialId }))).size).toBe(10);
    expect(new Set(EYES_IDS.map((eyesId) => html({ eyesId }))).size).toBe(2);
  });

  it('uses gradients but never SVG filters', () => {
    const svg = svgOf(<FaceArt spec={makeFace({ hairId: 77, facialId: 73, accId: 60 })} size={160} age={40} />);
    expect(hasTag(svg, 'linearGradient')).toBe(true);
    expect(hasTag(svg, 'filter')).toBe(false);
    expect(svg.innerHTML).not.toMatch(/filter=/);
  });

  it('is decorative (aria-hidden, not focusable)', () => {
    const svg = svgOf(<FaceArt spec={makeFace()} size={64} />);
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
  });

  it('<= 44 px is the lite version: fewer elements, no gradients; >= 45 px is full', () => {
    const spec = makeFace({ hairId: 51, facialId: 72 });
    const lite = svgOf(<FaceArt spec={spec} size={44} age={40} />);
    const full = svgOf(<FaceArt spec={spec} size={64} age={40} />);
    expect(lite.getAttribute('data-detail')).toBe('lite');
    expect(full.getAttribute('data-detail')).toBe('full');
    expect(hasTag(lite, 'linearGradient')).toBe(false);
    expect(hasTag(full, 'linearGradient')).toBe(true);
    expect(count(lite)).toBeLessThan(count(full) * 0.75);
  });

  it('ageing: nothing under 33, grey temples from 33, more grey and lines from 38', () => {
    const spec = makeFace({ hairId: 50, hair: { r: 40, g: 30, b: 25 } });
    const at = (age: number) => svgOf(<FaceArt spec={spec} size={96} age={age} />);
    const young = at(22);
    expect(young.getAttribute('data-grey')).toBe('0');
    expect(young.getAttribute('data-lines')).toBe('0');
    const html22 = young.innerHTML;
    cleanup();
    const mid = at(35);
    expect(Number(mid.getAttribute('data-grey'))).toBeGreaterThan(0);
    expect(mid.getAttribute('data-lines')).toBe('1');
    expect(mid.innerHTML).not.toBe(html22);
    const grey35 = Number(mid.getAttribute('data-grey'));
    cleanup();
    const old = at(40);
    expect(Number(old.getAttribute('data-grey'))).toBeGreaterThan(grey35);
    expect(old.getAttribute('data-lines')).toBe('2');
    // the grey temples exist as drawn shapes from 33 on, not at 22
    expect(html22).not.toContain('ellipse cx="20.6"');
    expect(old.innerHTML).toContain('cx="20.6"');
  });

  it('the hair colour comes from the real rgb (and a bald head still shows hair at the sides)', () => {
    const red = svgOf(<FaceArt spec={makeFace({ hairId: 76, hair: { r: 200, g: 20, b: 10 } })} size={96} />);
    expect(red.innerHTML).toContain('rgb(200 20 10)');
    cleanup();
    const bald = svgOf(<FaceArt spec={makeFace({ hairId: 0, hair: { r: 90, g: 60, b: 40 } })} size={96} />);
    expect(bald.innerHTML).toContain('rgb(90 60 40)');
  });

  it('the generated fallback has the dashed ring; a real face does not', () => {
    const gen = svgOf(<FaceArt spec={fallbackFace('x')} size={64} />);
    expect(gen.querySelector('circle[stroke-dasharray]')).not.toBeNull();
    cleanup();
    const real = svgOf(<FaceArt spec={makeFace()} size={64} />);
    expect(real.querySelector('circle[stroke-dasharray]')).toBeNull();
  });

  it('memoised per descriptor: the same spec, age, kit and size give byte-identical markup and the same key', () => {
    const spec = makeFace({ hairId: 95, facialId: 59 });
    const kit = { r: 44, g: 71, b: 58 };
    const a = svgOf(<FaceArt spec={spec} shirt={kit} size={64} age={36} />).outerHTML;
    cleanup();
    const b = svgOf(<FaceArt spec={{ ...spec }} shirt={{ ...kit }} size={64} age={36} />).outerHTML;
    expect(b).toBe(a);
    expect(faceKey(spec, kit, 64, 36)).toBe(faceKey({ ...spec }, { ...kit }, 64, 36));
    expect(faceKey(spec, kit, 64, 36)).not.toBe(faceKey(spec, kit, 64, 22));
    expect(faceKey(spec, kit, 64, 36)).not.toBe(faceKey(spec, kit, 44, 36)); // different detail level
    expect(faceKey(spec, kit, 64, 36)).toBe(faceKey(spec, kit, 96, 36)); // same level: same markup
  });

  it('the kit collar takes the team colour', () => {
    const svg = svgOf(<FaceArt spec={makeFace()} shirt={{ r: 12, g: 99, b: 200 }} size={44} />);
    expect(svg.innerHTML).toContain('rgb(12 99 200)');
  });
});
