// BRIEF 15 / L3: at most four tabs per strip; pages that share a tab (Táticas + Substituições, Análise + Melhor onze, Tabela + Marcadores)
// keep their own URL, the tab stays highlighted and a small switch at the top of the page moves between them.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider, translate, type Key } from '../i18n';
import { SectionLayout } from './SectionLayout';

afterEach(cleanup);

const L = (k: Key): string => translate('en', k); // the English label, whatever the wording is today

function at(path: string) {
  return render(
    <I18nProvider initial="en">
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="squad" element={<SectionLayout id="squad" />}>
            <Route index element={<p>lineup page</p>} />
            <Route path="tactics" element={<p>tactics page</p>} />
            <Route path="subs" element={<p>subs page</p>} />
            <Route path="training" element={<p>training page</p>} />
            <Route path="analyser" element={<p>analyser page</p>} />
            <Route path="best-xi" element={<p>best xi page</p>} />
          </Route>
          <Route path="league" element={<SectionLayout id="league" />}>
            <Route index element={<p>table page</p>} />
            <Route path="scorers" element={<p>scorers page</p>} />
            <Route path="fixtures" element={<p>fixtures page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </I18nProvider>,
  );
}
const strip = (title: Key) => screen.getByRole('navigation', { name: L(title) });
const switchNav = () => screen.getByRole('navigation', { name: L('viewLabel') });
const current = (nav: HTMLElement) => within(nav).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent);
const hrefs = (nav: HTMLElement) => within(nav).getAllByRole('link').map((a) => a.getAttribute('href'));

describe('section strip with at most 4 tabs', () => {
  it('Squad: four tabs, and the lineup page has no switch', () => {
    at('/squad');
    const nav = strip('navSquad');
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual([L('tabLineup'), L('navTactics'), L('tabTraining'), L('y_tabAnalyser')]);
    expect(hrefs(nav)).toEqual(['/squad', '/squad/tactics', '/squad/training', '/squad/analyser']);
    expect(current(nav)).toEqual([L('tabLineup')]);
    expect(screen.queryByRole('navigation', { name: L('viewLabel') })).toBeNull();
  });

  it('/squad/subs: the Tactics tab is highlighted and the switch offers Tactics | Substitutions (deep link works)', () => {
    at('/squad/subs');
    expect(screen.getByText('subs page')).toBeTruthy();
    expect(current(strip('navSquad'))).toEqual([L('navTactics')]);
    expect(hrefs(switchNav())).toEqual(['/squad/tactics', '/squad/subs']);
    expect(current(switchNav())).toEqual([L('tabSubs')]);
  });

  it('/squad/tactics: the same switch, Tactics selected', () => {
    at('/squad/tactics');
    expect(current(strip('navSquad'))).toEqual([L('navTactics')]);
    expect(current(switchNav())).toEqual([L('navTactics')]);
  });

  it('/squad/best-xi: the Analysis tab is highlighted and the switch has Analysis | Best XI', () => {
    at('/squad/best-xi');
    expect(screen.getByText('best xi page')).toBeTruthy();
    expect(current(strip('navSquad'))).toEqual([L('y_tabAnalyser')]);
    expect(hrefs(switchNav())).toEqual(['/squad/analyser', '/squad/best-xi']);
    expect(current(switchNav())).toEqual([L('y_tabBestXi')]);
  });

  it('/squad/training has no switch', () => {
    at('/squad/training');
    expect(current(strip('navSquad'))).toEqual([L('tabTraining')]);
    expect(screen.queryByRole('navigation', { name: L('viewLabel') })).toBeNull();
  });

  it('League: the scorers share the first tab with the table', () => {
    at('/league/scorers');
    expect(screen.getByText('scorers page')).toBeTruthy();
    const nav = strip('leagueTitle');
    expect(hrefs(nav)).toEqual(['/league', '/league/fixtures', '/league/news', '/league/bets']);
    expect(current(nav)).toEqual([L('r16_tabTable')]);
    expect(hrefs(switchNav())).toEqual(['/league', '/league/scorers']);
    expect(current(switchNav())).toEqual([L('tabScorers')]);
  });
});
