import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { LineChart, Sparkline } from '../components/charts';
import { CsvButton, useCsvLabels } from '../components/CsvButton';
import { DeltaChip, FundsFromGame, TrendsEmpty } from '../components/TrendBits';
import { ErrorState, Notice, Skeleton, errorMessage, useToast } from '../components/ui';
import { historyCsv } from '../domain/csv';
import { fmtNumber } from '../domain/format';
import { compact, delta, hasTrend, labelOf, parseHistoryPoints, playerSeries, thin } from '../domain/trends';
import { useI18n } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';

/** Funds, squad skill and form over time, and a skill / form sparkline per player, from the snapshots the server keeps (GET /api/history). */
export function Trends() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const { session } = useSession();
  const teamId = session.activeTeamId ?? 0;
  const csv = useCsvLabels();
  const q = useAsync(() => api.history(teamId), [teamId]);
  const [forced, setForced] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setForced(null), [teamId]);
  const points = useMemo(() => parseHistoryPoints(forced ?? q.data), [forced, q.data]);

  async function snapshot() {
    setBusy(true);
    try {
      setForced(await api.history(teamId, true));
      toast.show(t('y_trSnapDone'));
    } catch (e) {
      toast.show(errorMessage(e, t), 'bad');
    } finally {
      setBusy(false);
    }
  }

  if (q.loading && !q.data && forced === null) return <Skeleton rows={3} />;
  if (q.error && forced === null) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (!hasTrend(points))
    return (
      <>
        <TrendsEmpty points={points.length} onSnapshot={() => void snapshot()} busy={busy} />
        <FundsFromGame />
      </>
    );

  const shown = thin(points, 24);
  const labels = shown.map(labelOf);
  const funds = shown.map((p) => p.funds);
  const last = points[points.length - 1];
  const rows = last.players.slice().sort((a, b) => b.skill - a.skill || a.n.localeCompare(b.n)).slice(0, 100);

  return (
    <>
      <p className="muted">{t('y_trIntro', { n: points.length })}</p>
      <div className="row wrap">
        <button type="button" className="btn" disabled={busy} onClick={() => void snapshot()}>
          {busy ? t('saving') : t('y_trSnapshot')}
        </button>
        <CsvButton kind="history" label={t('y_csvHistory')} build={() => historyCsv(points, csv.history)} />
      </div>

      <section className="card" aria-labelledby="tr-funds">
        <div className="row between wrap">
          <h2 id="tr-funds">{t('y_trFunds')}</h2>
          <DeltaChip d={delta(points.map((p) => p.funds))} decimals={0} />
        </div>
        <LineChart title={t('y_trFunds')} desc={t('y_trFundsDesc', { n: points.length, from: fmtNumber(points[0].funds, lang), to: fmtNumber(last.funds, lang) })} labels={labels} series={[{ name: t('funds'), values: funds }]} />
      </section>

      <section className="card" aria-labelledby="tr-skill">
        <div className="row between wrap">
          <h2 id="tr-skill">{t('y_trSkill')}</h2>
          <DeltaChip d={delta(compact(points.map((p) => p.avgSkill)))} />
        </div>
        <LineChart
          title={t('y_trSkill')}
          desc={t('y_trSkillDesc', { n: points.length })}
          labels={labels}
          series={[
            { name: t('y_trSquadAvg'), values: shown.map((p) => p.avgSkill ?? 0) },
            { name: t('y_trXiAvg'), values: shown.map((p) => p.xiAvgSkill ?? 0) },
          ]}
        />
      </section>

      <section className="card" aria-labelledby="tr-form">
        <div className="row between wrap">
          <h2 id="tr-form">{t('y_trForm')}</h2>
          <DeltaChip d={delta(compact(points.map((p) => p.avgForm)))} />
        </div>
        <LineChart title={t('y_trForm')} desc={t('y_trFormDesc', { n: points.length })} labels={labels} series={[{ name: t('y_trSquadAvg'), values: shown.map((p) => p.avgForm ?? 0) }]} />
      </section>

      <section className="card" aria-labelledby="tr-players">
        <h2 id="tr-players">{t('y_trPlayers')}</h2>
        <p className="muted">{t('y_trPlayersHelp')}</p>
        <div className="table-wrap">
          <table className="league" aria-label={t('y_trPlayers')}>
            <thead>
              <tr>
                <th scope="col">{t('y_anPlayer')}</th>
                <th scope="col">{t('skill')}</th>
                <th scope="col">{t('form')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const s = playerSeries(points, p.id);
                return (
                  <tr key={p.id}>
                    <th scope="row">{p.n}</th>
                    <td>
                      <span className="row">
                        <b>{p.skill}</b>
                        <Sparkline values={s.map((x) => x.skill)} label={`${p.n}: ${t('skill')}`} />
                        <DeltaChip d={delta(s.map((x) => x.skill))} decimals={0} />
                      </span>
                    </td>
                    <td>
                      <span className="row">
                        <b>{p.form}</b>
                        <Sparkline values={s.map((x) => x.form)} label={`${p.n}: ${t('form')}`} />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <Notice>{t('y_trNote')}</Notice>
    </>
  );
}
