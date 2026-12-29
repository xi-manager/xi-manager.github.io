// Commentary in pt-PT: the dictionary is consistent (same placeholders, no English leftovers by construction) and the app language drives it.
import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { I18nProvider } from './index';
import { COMMENTARY_PT, setCommentaryLang, translateTemplate } from './commentary.pt';
import { eventText, fillPlaceholders } from '../domain/matchText';
import type { MatchEvent } from '../api/types';

afterEach(() => setCommentaryLang('en'));

const marks = (s: string) => (s.match(/\[[A-Z]+\]/g) ?? []).sort().join(',');

describe('dictionary', () => {
  it('covers the real templates (136 seen in 300 past games) and nothing is empty', () => {
    expect(Object.keys(COMMENTARY_PT).length).toBeGreaterThanOrEqual(136);
    for (const [en, pt] of Object.entries(COMMENTARY_PT)) {
      expect(pt.trim().length, en).toBeGreaterThan(2);
      expect(pt, en).not.toBe(en);
    }
  });
  it('every translation keeps exactly the placeholders of its English template', () => {
    for (const [en, pt] of Object.entries(COMMENTARY_PT)) expect(marks(pt), en).toBe(marks(en));
  });
  it('uses pt-PT words, not Brazilian ones', () => {
    const all = Object.values(COMMENTARY_PT).join(' | ');
    for (const br of ['goleiro', 'gol:', 'chute', 'escanteio', 'pênalti', 'impedimento', 'trave', 'time ']) expect(all.toLowerCase(), br).not.toContain(br);
  });
});

describe('the app language drives the commentary', () => {
  const goal: MatchEvent = { type: 60, minute: 26, teamId: 1, teamName: 'Rovers United', scorerName: 'Ana Silva', assistName: 'Rui Costa', goalText: 'Goal: Header after a corner by [PLAYER]([ASSIST]), [TEAM]' };
  it('English app: the original text, filled', () => {
    setCommentaryLang('en');
    expect(eventText(goal)).toBe('Goal: Header after a corner by Ana Silva(Rui Costa), Rovers United');
  });
  it('Portuguese app: the same event in pt-PT', () => {
    setCommentaryLang('pt');
    expect(eventText(goal)).toBe('Golo: cabeceamento após canto de Ana Silva(Rui Costa), Rovers United');
    expect(eventText({ ...goal, assistName: undefined })).toBe('Golo: cabeceamento após canto de Ana Silva, Rovers United');
  });
  it('an unknown template is shown in English, never invented', () => {
    setCommentaryLang('pt');
    expect(translateTemplate('Something new by [PLAYER]')).toBe('Something new by [PLAYER]');
    expect(eventText({ type: 50, minute: 3, teamId: 1, playerName: 'X Y', chanceText: 'Something new by [PLAYER]' })).toBe('Something new by X Y');
  });
});

describe('placeholders that used to stay raw', () => {
  it('substitutions fill [PLAYEROUT], [PLAYERIN] and [TEAM]', () => {
    const ev = { teamName: 'ZAFAR', playerOutName: 'Byron Dilley', playerInName: 'Tom Hart' };
    expect(fillPlaceholders('[PLAYEROUT] of [TEAM] was substituted by [PLAYERIN]', ev)).toBe('Byron Dilley of ZAFAR was substituted by Tom Hart');
    setCommentaryLang('pt');
    expect(eventText({ type: 30, minute: 60, teamId: 1, subText: '[PLAYEROUT] of [TEAM] was substituted by [PLAYERIN]', ...ev })).toBe('Byron Dilley, de ZAFAR, foi substituído por Tom Hart');
  });
  it('a penalty miss fills [SCORER]', () => {
    setCommentaryLang('pt');
    expect(eventText({ type: 60, minute: 7, teamId: 1, teamName: 'PRAÇA FC', scorerName: 'Daniel Balshaw', goalText: 'Penalty miss by [SCORER] in [TEAM]' })).toBe('Grande penalidade falhada por Daniel Balshaw, PRAÇA FC');
  });
});

describe('I18nProvider sets the commentary language', () => {
  const ev: MatchEvent = { type: 10, minute: 13, teamId: 1, teamName: 'Rovers United', offenderName: 'Tümer Kayaci', red: false, cardText: '[PLAYER], yellow card for simulation, [TEAM]' };
  const Line = () => <p data-testid="line">{eventText(ev)}</p>;
  it('Portuguese app -> Portuguese commentary; English app -> the original', () => {
    const pt = render(
      <I18nProvider initial="pt">
        <Line />
      </I18nProvider>,
    );
    expect(screen.getByTestId('line').textContent).toBe('Tümer Kayaci, cartão amarelo por simulação, Rovers United');
    pt.unmount();
    render(
      <I18nProvider initial="en">
        <Line />
      </I18nProvider>,
    );
    expect(screen.getByTestId('line').textContent).toBe('Tümer Kayaci, yellow card for simulation, Rovers United');
  });
});
