import { useMemo } from 'react';
import { api, type FixtureModel } from '../api';
import { positionsByRound } from '../domain/positions';
import { useI18n } from '../i18n';
import { useAsync } from '../state/hooks';
import { LineChart } from './charts';
import { Notice } from './ui';

/** League position of my team after every played round, rebuilt from the fixture results. Skipped silently when the fixture fails. */
export function PositionChart({ teamId }: { teamId: number }) {
  const { t } = useI18n();
  const q = useAsync<FixtureModel>(() => api.fixture(), [teamId]);
  const data = useMemo(() => (q.data ? positionsByRound(q.data.rounds, teamId) : null), [q.data, teamId]);
  if (q.loading && !q.data) return null;
  if (q.error || !data) return null;
  if (data.points.length === 0) {
    return (
      <section className="card" aria-labelledby="pc-h">
        <h2 id="pc-h">{t('posChartTitle')}</h2>
        <Notice>{t('posChartNone')}</Notice>
      </section>
    );
  }
  const pts = data.points;
  return (
    <section className="card" aria-labelledby="pc-h">
      <h2 id="pc-h" className="vh">
        {t('posChartTitle')}
      </h2>
      <LineChart
        title={t('posChartTitle')}
        desc={t('posChartDesc', { from: pts[0].position, to: pts[pts.length - 1].position })}
        labels={pts.map((p) => t('roundShort', { n: p.round }))}
        series={[{ name: t('colPos'), values: pts.map((p) => p.position) }]}
        yMin={1}
        yMax={Math.max(data.teams, 2)}
        invert
      />
      <p className="muted">{t('posChartNote')}</p>
    </section>
  );
}
