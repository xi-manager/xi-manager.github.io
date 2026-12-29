import { useI18n, type Key } from '../i18n';
import type { Heat, HeatColumnId } from '../domain/analyser';
import { SKILLS, skillName } from '../domain/skills';
import { ChartFrame, type TableData } from './charts';

const POS_SHORT: Record<number, Key> = { 1: 'shortGK', 2: 'shortD', 3: 'shortMF', 4: 'shortF' };

const NAME_W = 118;
const CELL_W = 38;
const ROW_H = 22;
const HEAD_H = 34;
const clip = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n - 1)}…`);

/**
 * Skills heat-map per player, own SVG. Rows = players grouped by position, columns = skill, form and the special skills held in the squad.
 * Colour intensity = value; the VALUE is always printed in the cell and the whole map is also offered as a table ("Ver tabela"),
 * so colour is never the only cue.
 */
export function HeatMap({ heat }: { heat: Heat }) {
  const { t, lang } = useI18n();
  const colLabel = (c: HeatColumnId): string => (c === 'skill' ? t('skill') : c === 'form' ? t('form') : (SKILLS.find((s) => s.id === c)?.short ?? String(c)));
  const colName = (c: HeatColumnId): string => (c === 'skill' ? t('skill') : c === 'form' ? t('form') : skillName(c, lang));
  const W = NAME_W + heat.columns.length * CELL_W;
  const H = HEAD_H + heat.rows.length * ROW_H + 4;
  const table: TableData = {
    head: [t('y_anPlayer'), ...heat.columns.map(colName)],
    rows: heat.rows.map((r) => [r.name, ...r.labels.map((l) => l || '–')]),
  };
  return (
    <ChartFrame title={t('y_anHeatTitle')} desc={t('y_anHeatDesc', { n: heat.rows.length })} table={table} className="heatmap">
      <div className="heat-scroll">
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="chart-svg heat-svg" focusable="false" aria-hidden="true">
          {heat.columns.map((c, ci) => (
            <text key={String(c)} x={NAME_W + ci * CELL_W + CELL_W / 2} y={HEAD_H - 10} textAnchor="middle" className="chart-tick">
              {clip(colLabel(c), 5)}
            </text>
          ))}
          {heat.rows.map((r, ri) => {
            const y = HEAD_H + ri * ROW_H;
            return (
              <g key={r.playerId}>
                <text x="0" y={y + ROW_H - 7} className="chart-label">
                  {t(POS_SHORT[r.pos] ?? 'shortO')} · {clip(r.name, 14)}
                </text>
                {r.cells.map((v, ci) => (
                  <g key={ci}>
                    <rect x={NAME_W + ci * CELL_W + 1} y={y + 1} width={CELL_W - 2} height={ROW_H - 2} rx="4" fill="var(--surface-3)" />
                    {v > 0 && <rect x={NAME_W + ci * CELL_W + 1} y={y + 1} width={CELL_W - 2} height={ROW_H - 2} rx="4" fill="var(--accent)" fillOpacity={0.18 + 0.82 * v} />}
                    <text x={NAME_W + ci * CELL_W + CELL_W / 2} y={y + ROW_H - 7} textAnchor="middle" className="chart-tick" style={{ fill: v > 0.55 ? 'var(--accent-ink)' : 'var(--text)' }}>
                      {r.labels[ci]}
                    </text>
                  </g>
                ))}
              </g>
            );
          })}
        </svg>
      </div>
    </ChartFrame>
  );
}
