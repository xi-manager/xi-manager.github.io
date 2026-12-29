import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { I18nProvider, type Lang } from '../i18n';
import { SkillBadges, SkillIcon, SkillLegend, SkillList } from './SkillIcon';

afterEach(cleanup);

const wrap = (ui: ReactNode, lang: Lang = 'en') => render(<I18nProvider initial={lang}>{ui}</I18nProvider>);

describe('SkillBadges', () => {
  it('known ids: one icon each, in the game order, named for screen readers', () => {
    wrap(<SkillBadges ids={[24, 11]} />);
    const w = screen.getByRole('img', { name: 'Special skills: Gold heart, Cheater' });
    const icons = [...w.querySelectorAll('svg.skillicon')];
    expect(icons.map((i) => i.getAttribute('data-skill'))).toEqual(['24', '11']);
    expect(icons.every((i) => i.getAttribute('data-known') === 'true' && i.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('pt-PT names', () => {
    wrap(<SkillBadges ids={[24, 11]} />, 'pt');
    expect(screen.getByRole('img', { name: 'Especialidades: Coração de ouro, Batoteiro' })).toBeTruthy();
  });

  it('unknown ids render a neutral icon and "Especialidade #n" / "Specialty #n"', () => {
    const { unmount } = wrap(<SkillBadges ids={[1, 25]} />);
    const w = screen.getByRole('img', { name: 'Special skills: Heart, Specialty #25' });
    const unknown = w.querySelector('svg[data-skill="25"]');
    expect(unknown?.getAttribute('data-known')).toBe('false');
    unmount();
    wrap(<SkillBadges ids={[25]} />, 'pt');
    expect(screen.getByRole('img', { name: 'Especialidades: Especialidade #25' })).toBeTruthy();
  });

  it('max limits the visible icons ("+n"), the label still names all of them', () => {
    wrap(<SkillBadges ids={[1, 2, 3, 4, 5]} max={3} />);
    const w = screen.getByRole('img', { name: /Heart, All-rounder, Free-kick specialist, Cool, Intelligent/ });
    expect(w.querySelectorAll('svg.skillicon')).toHaveLength(3);
    expect(w.textContent).toBe('+2');
  });

  it('ignores 0 and duplicates; renders nothing without skills', () => {
    const { container, unmount } = wrap(<SkillBadges ids={[0, 0, 1, 1]} />);
    expect(container.querySelectorAll('svg.skillicon')).toHaveLength(1);
    unmount();
    const empty = wrap(<SkillBadges ids={[]} />);
    expect(empty.container.querySelector('.skillbadges')).toBeNull();
    empty.unmount();
    const none = wrap(<SkillBadges ids={undefined} />);
    expect(none.container.querySelector('.skillbadges')).toBeNull();
  });
});

describe('SkillIcon shapes', () => {
  it('every id 1..24 has its own glyph; the unknown id uses the neutral one', () => {
    const glyphs = new Set<string>();
    const shapes = new Set<string>();
    for (let id = 1; id <= 24; id++) {
      const { container, unmount } = wrap(<SkillIcon id={id} />);
      const paths = container.querySelectorAll('path');
      shapes.add(paths[0].getAttribute('d') ?? '');
      glyphs.add(paths[1].getAttribute('d') ?? '');
      unmount();
    }
    expect(glyphs.size).toBe(24); // 24 distinct glyphs: never colour alone
    expect(shapes.size).toBe(6); // circle, square, diamond, hexagon, shield, star: the category
    const unknown = wrap(<SkillIcon id={99} />);
    expect(glyphs.has(unknown.container.querySelectorAll('path')[1].getAttribute('d') ?? '')).toBe(false);
  });

  it('can be exposed as an image with its name', () => {
    wrap(<SkillIcon id={9} labelled />);
    expect(screen.getByRole('img', { name: 'Mercenary' })).toBeTruthy();
  });
});

describe('SkillList and legend', () => {
  it('the list shows each skill with the game\'s sentence ("According to the game"), or says there is none', () => {
    wrap(<SkillList ids={[11, 7, 25]} />);
    expect(screen.getByText('Cheater')).toBeTruthy();
    expect(screen.getByText(/According to the game: An actor who often gains advantages/)).toBeTruthy();
    expect(screen.getByText('Fragile')).toBeTruthy();
    expect(screen.getByText('The game has no description for this skill.')).toBeTruthy();
    expect(screen.getByText('Specialty #25')).toBeTruthy();
    expect(screen.getByText(/Unknown specialty/)).toBeTruthy();
  });

  it('flags descriptions that were inferred from the name only', () => {
    wrap(<SkillList ids={[17]} />);
    expect(screen.getByText(/description inferred/)).toBeTruthy();
  });

  it('the legend sheet lists all 24 icons with label, code and description (+ the unknown one)', () => {
    wrap(<SkillLegend />);
    fireEvent.click(screen.getByRole('button', { name: 'Special skills legend' }));
    const dlg = document.querySelector('dialog.sheet[open]') as HTMLElement;
    const items = dlg.querySelectorAll('.legend-list li');
    expect(items).toHaveLength(25);
    expect(within(dlg).getAllByText(/^According to the game:/)).toHaveLength(23); // all but Fragile (no text)
    expect(within(dlg).getByText('Gold heart')).toBeTruthy();
    expect(within(dlg).getByText('OURO')).toBeTruthy(); // short code of the gold heart
    const glyphs = new Set([...items].map((li) => li.querySelectorAll('path')[1]?.getAttribute('d')));
    expect(glyphs.size).toBe(25);
  });

  it('pt-PT legend', () => {
    wrap(<SkillLegend />, 'pt');
    fireEvent.click(screen.getByRole('button', { name: 'Legenda das especialidades' }));
    const dlg = document.querySelector('dialog.sheet[open]') as HTMLElement;
    expect(within(dlg).getByText('Mercenário')).toBeTruthy();
    expect(within(dlg).getAllByText(/^Segundo o jogo:/)).toHaveLength(23);
  });
});
