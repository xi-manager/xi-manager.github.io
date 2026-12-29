// Chart kit: accessible figure (title + description), "Show table" fallback with the real numbers, no dependency.
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { I18nProvider } from '../i18n';
import { BarChart, LineChart, Sparkline, StackedBar } from './charts';

afterEach(cleanup);
const wrap = (ui: ReactElement) => render(<I18nProvider initial="en">{ui}</I18nProvider>);

describe('LineChart', () => {
  const props = {
    title: 'Form over the last games',
    desc: 'Form over 6 games, from 18 to 15; average 14.',
    labels: ['-5', '-4', '-3', '-2', '-1', 'now'],
    series: [{ name: 'Form', values: [18, 18, 18, 16, 14, 15] }],
    reference: { label: 'average 14', value: 14 },
  };

  it('is one image with title and description for screen readers; the drawing itself is hidden from them', () => {
    const { container } = wrap(<LineChart {...props} />);
    const img = screen.getByRole('img', { name: 'Form over the last games. Form over 6 games, from 18 to 15; average 14.' });
    expect(img).toBeTruthy();
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelectorAll('circle')).toHaveLength(6); // one point per value
    expect(container.querySelector('path.chart-path')?.getAttribute('pathLength')).toBe('1'); // animated draw
  });

  it('"Show table" reveals the same numbers as a real table (with the average line)', () => {
    wrap(<LineChart {...props} />);
    expect(screen.queryByRole('table')).toBeNull();
    const toggle = screen.getByRole('button', { name: 'Show table' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    const table = screen.getByRole('table', { name: 'Form over the last games' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(1 + 6 + 1); // head + 6 points + the average line
    expect(within(rows[1]).getByRole('rowheader').textContent).toBe('-5');
    expect(within(rows[6]).getAllByRole('cell')[0].textContent).toBe('15');
    expect(within(rows[7]).getAllByRole('cell')[0].textContent).toBe('14');
    expect(screen.getByRole('button', { name: 'Hide table' }).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Hide table' }));
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('renders nothing without data', () => {
    const { container } = wrap(<LineChart title="t" desc="d" labels={[]} series={[{ name: 'x', values: [] }]} />);
    expect(container.querySelector('figure')).toBeNull();
  });
});

describe('BarChart', () => {
  it('horizontal, two series: legend, one bar pair per item, table with both columns', () => {
    const { container } = wrap(
      <BarChart title="Goal kinds" desc="Goals scored and conceded by kind." series={['Scored', 'Conceded']} items={[{ label: 'Penalty', values: [70, 92] }, { label: 'Breakaway', values: [202, 314] }]} />,
    );
    expect(container.querySelectorAll('rect.chart-bar')).toHaveLength(4);
    expect(container.querySelectorAll('.chart-legend li')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Show table' }));
    const table = screen.getByRole('table', { name: 'Goal kinds' });
    expect(within(table).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['', 'Scored', 'Conceded']);
    expect(within(table).getAllByRole('row')[2].textContent).toBe('Breakaway202314');
  });

  it('vertical with decimals and a suffix', () => {
    const { container } = wrap(<BarChart title="Skill by position" desc="d" orientation="vertical" series={['Skill']} decimals={1} items={[{ label: 'GK', values: [4] }, { label: 'D', values: [6.25] }]} />);
    expect(container.querySelectorAll('rect.chart-bar')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Show table' }));
    expect(within(screen.getByRole('table')).getAllByRole('row')[2].textContent).toBe('D6.3');
  });

  it('a zero value still has a (zero-height) bar and does not break the scale', () => {
    const { container } = wrap(<BarChart title="t" desc="d" series={['v']} items={[{ label: 'a', values: [0] }, { label: 'b', values: [0] }]} />);
    expect(container.querySelectorAll('rect.chart-bar')).toHaveLength(2);
  });
});

describe('StackedBar', () => {
  it('shows the parts in a legend with numbers (never colour only) and in a table', () => {
    wrap(
      <StackedBar
        title="Wins, draws and defeats"
        desc="38% wins."
        suffix="%"
        segments={[{ label: 'Win', value: 38, tone: 'win' }, { label: 'Draw', value: 17, tone: 'draw' }, { label: 'Defeat', value: 45, tone: 'loss' }]}
      />,
    );
    expect(screen.getByText('38%')).toBeTruthy();
    expect(screen.getByText('45%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show table' }));
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows.map((r) => r.textContent)).toEqual(['Wins, draws and defeats', 'Win38%', 'Draw17%', 'Defeat45%']);
  });
});

describe('Sparkline', () => {
  it('is one image whose label carries the numbers', () => {
    wrap(<Sparkline values={[18, 16, 14, 15]} label="Form" />);
    expect(screen.getByRole('img', { name: 'Form: 18, 16, 14, 15' })).toBeTruthy();
  });
  it('renders nothing for an empty list', () => {
    const { container } = wrap(<Sparkline values={[]} label="x" />);
    expect(container.querySelector('svg')).toBeNull();
  });
});
