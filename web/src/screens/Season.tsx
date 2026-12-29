import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { api, type Player } from '../api';
import { LineChart } from '../components/charts';
import { PosChip } from '../components/PlayerCard';
import { TodayList } from '../components/TodayList';
import { ErrorState, Skeleton } from '../components/ui';
import { BID_SOON_MS, bidsEndingSoon, nextFixtures, seasonRow, todayTasks, unfitInXI, xiForm } from '../domain/dashboard';
import { parseBidsModel } from '../domain/bids';
import { dailyBalance, normaliseEvents } from '../domain/finance';
import { fmtDate, fmtDateTime, fmtNumber } from '../domain/format';
import { validateLineup } from '../domain/lineup';
import { collectState, parseSponsor } from '../domain/sponsor';
import { parseYouth } from '../domain/youth';
import { useI18n } from '../i18n';
import { useAsync, useNow } from '../state/hooks';
import { useSession } from '../state/session';
import { useWatchDue } from '../state/watchlist';

const FUNDS_POINTS = 14;

/**
 * Season dashboard: position and points, next fixtures, funds trend, form of the XI and up to three things to do today.
 * Every part loads on its own and says so when its call fails; nothing here writes anything. Only data the app already fetches elsewhere.
 */
export function Season() {
  const { t, lang } = useI18n();
  const { session } = useSession();
  const teamId = session.activeTeamId ?? 0;
  const now = useNow(60_000);
  const due = useWatchDue();
  const standings = useAsync(() => api.standings(), [teamId]);
  const fixture = useAsync(() => api.fixture(), [teamId]);
  const squad = useAsync(() => api.squad(), [teamId]);
  const eco = useAsync(() => api.economy(), [teamId]);
  const sponsor = useAsync(async () => parseSponsor(await api.checkSponsorActivity().catch(() => null)), [teamId]);
  const youth = useAsync(async () => parseYouth(await api.youth().catch(() => null)), [teamId]);
  const bids = useAsync(async () => parseBidsModel(await api.bids().catch(() => null)), [teamId]);

  const players: Player[] = useMemo(() => squad.data?.playerList ?? [], [squad.data]);
  const row = seasonRow(standings.data, teamId);
  const next = nextFixtures(fixture.data, teamId, 3);
  const form = useMemo(() => xiForm(players), [players]);
  const funds = useMemo(() => (eco.data ? dailyBalance(eco.data.balance, normaliseEvents(eco.data.events)).slice(-FUNDS_POINTS) : []), [eco.data]);

  const tasks = todayTasks({
    lineupIssues: validateLineup(players).length,
    unfitInXI: unfitInXI(players),
    bidsEndingSoon: bidsEndingSoon(bids.data?.bids ?? [], now, BID_SOON_MS),
    watchDue: due.length,
    sponsorReady: !!sponsor.data && collectState(sponsor.data, now) === 'ready' && sponsor.data.econ > 0,
    youthWaiting: (youth.data?.youths ?? []).filter((y) => new Date(y.deadline).getTime() > now).length,
  });

  return (
    <>
      <section className="card" aria-labelledby="se-today">
        <h2 id="se-today">{t('y_seToday')}</h2>
        {squad.loading && !squad.data ? <Skeleton rows={1} /> : squad.error ? <ErrorState error={squad.error} onRetry={squad.reload} /> : <TodayList tasks={tasks} />}
      </section>

      <section className="card" aria-labelledby="se-pos">
        <div className="row between">
          <h2 id="se-pos">{t('y_sePosition')}</h2>
          <Link to="/league" className="btn ghost">
            {t('y_seOpenTable')}
          </Link>
        </div>
        {standings.loading && !standings.data ? (
          <Skeleton rows={1} />
        ) : standings.error ? (
          <ErrorState error={standings.error} onRetry={standings.reload} />
        ) : row ? (
          <>
            <p className="se-big" data-testid="se-position">
              {t('y_sePositionOf', { pos: row.position, n: row.teams })}
            </p>
            <dl className="facts">
              <dt>{t('y_sePoints')}</dt>
              <dd>{row.points}</dd>
              <dt>{t('y_sePlayed')}</dt>
              <dd>
                {row.played} ({t('y_seWdl', { w: row.won, d: row.drawn, l: row.lost })})
              </dd>
              <dt>{t('y_seGoalDiff')}</dt>
              <dd>{row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}</dd>
            </dl>
          </>
        ) : (
          <p className="muted">{t('y_seNoTable')}</p>
        )}
      </section>

      <section className="card" aria-labelledby="se-next">
        <div className="row between">
          <h2 id="se-next">{t('y_seNext')}</h2>
          <Link to="/league/fixtures" className="btn ghost">
            {t('fixtures')}
          </Link>
        </div>
        {fixture.loading && !fixture.data ? (
          <Skeleton rows={1} />
        ) : fixture.error ? (
          <ErrorState error={fixture.error} onRetry={fixture.reload} />
        ) : next.length === 0 ? (
          <p className="muted">{t('noNextMatch')}</p>
        ) : (
          <ul className="stack" data-testid="se-next">
            {next.map((g) => (
              <li key={g.gameId} className="row between wrap">
                <span>
                  <span className="chip">{g.home ? t('homeAway') : t('awayAway')}</span> <b>{g.opponent.name}</b>
                </span>
                <span className="muted">{fmtDateTime(g.date, lang)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="se-funds">
        <div className="row between">
          <h2 id="se-funds">{t('funds')}</h2>
          <Link to="/stats/trends" className="btn ghost">
            {t('y_seTrends')}
          </Link>
        </div>
        {eco.loading && !eco.data ? (
          <Skeleton rows={1} />
        ) : eco.error ? (
          <ErrorState error={eco.error} onRetry={eco.reload} />
        ) : eco.data ? (
          <>
            <div className="row between">
              <span className="muted">{t('balance')}</span>
              <b style={{ fontSize: 'var(--fs-lg)' }}>{fmtNumber(eco.data.balance, lang)}</b>
            </div>
            {funds.length >= 2 ? (
              <LineChart
                title={t('y_seFundsChart')}
                desc={t('y_seFundsDesc', { n: funds.length, from: fmtNumber(funds[0].balance, lang), to: fmtNumber(funds[funds.length - 1].balance, lang) })}
                labels={funds.map((f) => fmtDate(f.day, lang))}
                series={[{ name: t('balance'), values: funds.map((f) => f.balance) }]}
              />
            ) : (
              <p className="muted">{t('y_seFundsFew')}</p>
            )}
          </>
        ) : null}
      </section>

      <section className="card" aria-labelledby="se-form">
        <div className="row between">
          <h2 id="se-form">{t('y_seForm')}</h2>
          <Link to="/squad/analyser" className="btn ghost">
            {t('y_seAnalyse')}
          </Link>
        </div>
        {squad.loading && !squad.data ? (
          <Skeleton rows={1} />
        ) : form.count === 0 ? (
          <p className="muted">{t('y_seNoXi')}</p>
        ) : (
          <>
            <p data-testid="se-form">{t('y_seFormAvg', { n: form.avg ?? '?' })}</p>
            <div className="two">
              <div>
                <h3>{t('y_seFormBest')}</h3>
                <ul className="stack">
                  {form.best.map((p) => (
                    <li key={p.playerId} className="row">
                      <PosChip id={p.prefPlayPosition.id} size="sm" /> {p.name.fullName} <b>{p.form}</b>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3>{t('y_seFormWorst')}</h3>
                <ul className="stack">
                  {form.worst.map((p) => (
                    <li key={p.playerId} className="row">
                      <PosChip id={p.prefPlayPosition.id} size="sm" /> {p.name.fullName} <b>{p.form}</b>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </>
        )}
      </section>
    </>
  );
}
