// Face gallery (/settings/faces): a permanent design-review tool. Route, link from Definições, content, toggles.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, matchRoutes } from 'react-router-dom';
import { I18nProvider } from '../i18n';
import { authedRoutes } from '../routes';
import { titleKeyFor } from '../domain/nav';
import { FaceGallery, GALLERY_AGES, GALLERY_SIZES, SQUAD_SAMPLE, pickSquadSample } from './FaceGallery';
import { Settings } from './Settings';

afterEach(cleanup);

const gallery = () =>
  render(
    <I18nProvider initial="en">
      <FaceGallery />
    </I18nProvider>,
  );
const cells = (prefix: string) => document.querySelectorAll(`[data-cell^="${prefix}"]`);

describe('route and entry point', () => {
  it('/settings/faces is a route of the signed-in app and is not the catch-all', () => {
    const m = matchRoutes(authedRoutes, '/settings/faces');
    expect(m).not.toBeNull();
    expect(m?.[m.length - 1].route.path).toBe('settings/faces');
    expect(titleKeyFor('/settings/faces')).toBe('facesTitle');
    expect(titleKeyFor('/settings')).toBe('settingsTitle');
  });

  it('Definições links to it', () => {
    render(
      <MemoryRouter>
        <I18nProvider initial="en">
          <Settings />
        </I18nProvider>
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: 'Open the gallery' });
    expect(link.getAttribute('href')).toBe('/settings/faces');
  });
});

describe('gallery content', () => {
  it('hair: 10 real styles + bald, each in 3 colours; 8 eyebrows; 9 beards + none; 2 eyes; accessory none + glasses', () => {
    gallery();
    expect(cells('hair-')).toHaveLength(33);
    expect(cells('brow-')).toHaveLength(8);
    expect(cells('facial-')).toHaveLength(10);
    expect(cells('eyes-')).toHaveLength(2);
    expect(cells('acc-')).toHaveLength(2);
    const ids = [...document.querySelectorAll('[data-row^="hair-"]')].map((r) => r.getAttribute('data-row'));
    expect(ids).toEqual(['hair-0', 'hair-50', 'hair-51', 'hair-75', 'hair-76', 'hair-77', 'hair-78', 'hair-94', 'hair-95', 'hair-96', 'hair-97']);
    // the real ids are what is drawn
    expect([...document.querySelectorAll('[data-cell^="brow-"] svg')].map((s) => s.getAttribute('data-brow'))).toEqual(
      ['54', '54', '54', '55', '55', '55', '69', '69', '69', '70', '70', '70', '90', '90', '90', '91', '91', '91', '92', '92', '92', '93', '93', '93'],
    );
  });

  it('beards and eyebrows at 3 sizes; the size block shows 32, 44, 64, 96 and 160 px', () => {
    gallery();
    const beard = document.querySelector('[data-cell="facial-73"]') as HTMLElement;
    expect([...beard.querySelectorAll('svg')].map((s) => s.getAttribute('width'))).toEqual(['32', '64', '96']);
    expect([...document.querySelectorAll('[data-cell^="size-"]')].map((c) => c.querySelector('svg')?.getAttribute('width'))).toEqual(GALLERY_SIZES.map(String));
    // up to 44 px the lite version is used
    expect(document.querySelector('[data-cell="size-44"] svg')?.getAttribute('data-detail')).toBe('lite');
    expect(document.querySelector('[data-cell="size-64"] svg')?.getAttribute('data-detail')).toBe('full');
  });

  it('every cell is a figure with a text alternative (art is decorative)', () => {
    gallery();
    const hairCell = document.querySelector('[data-cell="hair-77-1"]') as HTMLElement;
    expect(hairCell.tagName).toBe('FIGURE');
    expect(hairCell.getAttribute('aria-label')).toBe('Hair 77, brown, age 22');
    expect(hairCell.querySelector('.fg-faces')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('24 players of the mock squad, with their real ages, deterministic per shuffle', () => {
    gallery();
    expect(cells('squad-')).toHaveLength(SQUAD_SAMPLE);
    const before = [...cells('squad-')].map((c) => c.getAttribute('data-cell'));
    expect(pickSquadSample(1).map((p) => p.playerId)).toEqual(pickSquadSample(1).map((p) => p.playerId));
    expect(pickSquadSample(1)).toHaveLength(24);
    fireEvent.click(screen.getByRole('button', { name: 'Shuffle' }));
    const after = [...cells('squad-')].map((c) => c.getAttribute('data-cell'));
    expect(after).toHaveLength(24);
    expect(after).not.toEqual(before);
  });
});

describe('toggles', () => {
  it('age 22 / 35 / 40 changes the ageing of the style cells (grey from 33, more from 38)', () => {
    gallery();
    expect(GALLERY_AGES).toEqual([22, 35, 40]);
    const grey = () => Number(document.querySelector('[data-cell="hair-50-0"] svg')?.getAttribute('data-grey'));
    const root = () => document.querySelector('[data-testid="face-gallery"]') as HTMLElement;
    expect(root().getAttribute('data-age')).toBe('22');
    expect(grey()).toBe(0);
    fireEvent.click(screen.getByRole('radio', { name: '35' }));
    expect(root().getAttribute('data-age')).toBe('35');
    const g35 = grey();
    expect(g35).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('radio', { name: '40' }));
    expect(grey()).toBeGreaterThan(g35);
    expect(document.querySelector('[data-cell="hair-50-0"] svg')?.getAttribute('data-lines')).toBe('2');
  });

  it('the squad block keeps the players\' real ages (the age toggle does not apply there)', () => {
    gallery();
    const ages = () => [...document.querySelectorAll('[data-cell^="squad-"]')].map((c) => c.getAttribute('aria-label'));
    const before = ages();
    fireEvent.click(screen.getByRole('radio', { name: '40' }));
    expect(ages()).toEqual(before);
  });

  it('light / dark background switch', () => {
    gallery();
    const root = () => document.querySelector('[data-testid="face-gallery"]') as HTMLElement;
    expect(root().classList.contains('fg-dark')).toBe(true);
    const group = screen.getByRole('radiogroup', { name: 'Background' });
    fireEvent.click(within(group).getByRole('radio', { name: 'Light' }));
    expect(root().classList.contains('fg-light')).toBe(true);
    expect(root().getAttribute('data-bg')).toBe('light');
  });
});
