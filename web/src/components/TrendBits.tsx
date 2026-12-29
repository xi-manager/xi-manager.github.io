// Small pieces shared by the Trends screen and the player sheet (kept apart so the sheet does not pull in the whole screen).
import { api } from '../api';
import { parseHistoryPoints, playerSeries, delta, type Delta } from '../domain/trends';
import { useI18n } from '../i18n';
import { useAsync } from '../state/hooks';
import { dailyBalance, normaliseEvents } from '../domain/finance';
import { fmtNumber } from '../domain/format';
import { LineChart, Sparkline } from './charts';
import { EmptyState, Skeleton } from './ui';

/**
 * Before the app has two snapshots of its own, the funds line can already be drawn from the movements the game lists (income and
 * outcome with dates), walking back from today's balance. Only funds can be rebuilt this way; skill and form start with the first snapshot.
 */
export function FundsFromGame() {
  const { t, lang } = useI18n();
  const q = useAsync(() => api.economy(), []);
  if (q.loading && !q.data) return <Skeleton rows={2} />;
  if (!q.data) return null;
  const series = dailyBalance(q.data.balance ?? 0, normaliseEvents(q.data.events));
  if (series.length < 2) return null;
  return (
    <section className="card" aria-labelledby="tr-fg">
      <h2 id="tr-fg">{t('y_trFundsGame')}</h2>
      <p className="muted">{t('y_trFundsGameNote')}</p>
      <LineChart
        title={t('y_trFundsGame')}
        desc={t('y_trFundsDesc', { n: series.length, from: fmtNumber(series[0].balance, lang), to: fmtNumber(series[series.length - 1].balance, lang) })}
        labels={series.map((p) => p.day.slice(5))}
        series={[{ name: t('funds'), values: series.map((p) => p.balance) }]}
      />
    </section>
  );
}

/** The explanation of an empty history + the "take a snapshot now" button. */
export function TrendsEmpty({ points, onSnapshot, busy }: { points: number; onSnapshot: () => void; busy: boolean }) {
  const { t } = useI18n();
  return (
    <EmptyState
      title={points === 0 ? t('y_trEmpty') : t('y_trOne')}
      help={t('y_trEmptyHelp')}
      action={
        <button type="button" className="btn primary" disabled={busy} onClick={onSnapshot}>
          {busy ? t('saving') : t('y_trSnapshot')}
        </button>
      }
    />
  );
}

/** Change between the first and the last value: arrow + signed number + the word for screen readers. */
export function DeltaChip({ d, decimals = 1 }: { d: Delta | null; decimals?: number }) {
  const { t, lang } = useI18n();
  if (!d) return null;
  const word = d.dir === 'up' ? t('trendUp') : d.dir === 'down' ? t('trendDown') : t('trendFlat');
  const num = new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'pt-PT', { maximumFractionDigits: decimals, signDisplay: 'exceptZero' }).format(d.diff);
  return (
    <span className={`chip ${d.dir === 'up' ? 'ok' : d.dir === 'down' ? 'warn' : ''}`}>
      <span aria-hidden="true">{d.dir === 'up' ? '▲' : d.dir === 'down' ? '▼' : '■'} </span>
      {num}
      <span className="vh"> {word}</span>
    </span>
  );
}

/** Skill / form sparklines of one of MY players, inside the player sheet. Silent when the history call fails. */
export function PlayerTrend({ teamId, playerId }: { teamId: number; playerId: number }) {
  const { t } = useI18n();
  const q = useAsync(async () => parseHistoryPoints(await api.history(teamId)), [teamId]);
  if (q.loading && !q.data) return <Skeleton rows={1} />;
  if (q.error || !q.data) return null;
  const s = playerSeries(q.data, playerId);
  return (
    <section className="stack" aria-labelledby="ps-trend" data-testid="player-trend">
      <h3 id="ps-trend">{t('y_trPlayerTitle')}</h3>
      {s.length < 2 ? (
        <p className="muted">{t('y_trPlayerEmpty')}</p>
      ) : (
        <div className="row wrap">
          <span className="row">
            {t('skill')} <Sparkline values={s.map((x) => x.skill)} label={t('skill')} width={96} height={28} /> <DeltaChip d={delta(s.map((x) => x.skill))} decimals={0} />
          </span>
          <span className="row">
            {t('form')} <Sparkline values={s.map((x) => x.form)} label={t('form')} width={96} height={28} /> <DeltaChip d={delta(s.map((x) => x.form))} decimals={0} />
          </span>
        </div>
      )}
    </section>
  );
}
