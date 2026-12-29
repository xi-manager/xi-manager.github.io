import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { api, type Player } from '../api';
import { BarChart } from '../components/charts';
import { CsvButton, useCsvLabels } from '../components/CsvButton';
import { HeatMap } from '../components/HeatMap';
import { PosChip, usePosName } from '../components/PlayerCard';
import { EmptyState, ErrorState, Notice, Skeleton } from '../components/ui';
import { LINE_DEPTH, OLD_AGE, YOUNG_AGE, ageProfile, heatmap, lineSummaries, outOfPosition, sellCandidates, type Line, type LineSummary, type SellReason } from '../domain/analyser';
import { squadCsv } from '../domain/csv';
import { MIN_SQUAD } from '../domain/lineup';
import { useI18n, type Key } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';

const LINE_KEY: Record<Line, Key> = { 1: 'slotGK', 2: 'slotD', 3: 'slotMF', 4: 'slotF' };
const VERDICT_KEY: Record<LineSummary['verdict'], Key> = { strong: 'y_anStrong', ok: 'y_anOk', weak: 'y_anWeak', empty: 'y_anEmpty' };
const VERDICT_CLS: Record<LineSummary['verdict'], string> = { strong: 'ok', ok: '', weak: 'warn', empty: 'bad' };
const REASON_KEY: Record<SellReason, Key> = { surplus: 'y_anReasonSurplus', old: 'y_anReasonOld', lowSkill: 'y_anReasonLow' };

function LineCard({ s }: { s: LineSummary }) {
  const { t } = useI18n();
  return (
    <li className="card an-line" data-testid={`an-line-${s.line}`}>
      <div className="row between">
        <h3 className="row">
          <PosChip id={s.line} /> {t(LINE_KEY[s.line])}
        </h3>
        <span className={`chip ${VERDICT_CLS[s.verdict]}`}>{t(VERDICT_KEY[s.verdict])}</span>
      </div>
      {s.verdict === 'empty' ? (
        <p className="muted">{t('y_anLineEmpty')}</p>
      ) : (
        <>
          <dl className="facts">
            <dt>{t('y_anPlayers')}</dt>
            <dd>{s.count}</dd>
            <dt>{t('y_anCoreAvg')}</dt>
            <dd>{s.coreAvg}</dd>
            <dt>{t('y_anAvgForm')}</dt>
            <dd>{s.avgForm}</dd>
            <dt>{t('y_anAvgAge')}</dt>
            <dd>{s.avgAge}</dd>
          </dl>
          {s.best && (
            <p>
              {t('y_anBest')}: <b>{s.best.name.fullName}</b> ({s.best.skill})
            </p>
          )}
          {s.weakest && s.best && s.weakest.playerId !== s.best.playerId && (
            <p className="muted">
              {t('y_anWeakest')}: {s.weakest.name.fullName} ({s.weakest.skill})
            </p>
          )}
        </>
      )}
      {s.thin && s.verdict !== 'empty' && <Notice tone="warn">{t('y_anThin', { have: s.count, want: LINE_DEPTH[s.line] })}</Notice>}
    </li>
  );
}

/** Squad analyser: lines, age profile, out of position, skills heat-map, sell candidates. Plain arithmetic over the squad the game sent. */
export function Analyser() {
  const { t } = useI18n();
  const { session } = useSession();
  const posName = usePosName();
  const csv = useCsvLabels();
  const q = useAsync(() => api.squad(), [session.activeTeamId]);
  const players: Player[] = useMemo(() => q.data?.playerList ?? [], [q.data]);
  const lines = useMemo(() => lineSummaries(players), [players]);
  const age = useMemo(() => ageProfile(players), [players]);
  const oop = useMemo(() => outOfPosition(players), [players]);
  const heat = useMemo(() => heatmap(players), [players]);
  const sells = useMemo(() => sellCandidates(players), [players]);

  if (q.loading && !q.data) return <Skeleton rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (players.length === 0) return <EmptyState title={t('emptySquad')} />;

  const filled = lines.filter((l) => l.coreAvg !== null);
  const top = filled.length ? filled.reduce((a, b) => (b.coreAvg! > a.coreAvg! ? b : a)) : null;
  const low = filled.length ? filled.reduce((a, b) => (b.coreAvg! < a.coreAvg! ? b : a)) : null;

  return (
    <>
      <p className="muted">{t('y_anIntro')}</p>
      <div className="row wrap">
        <Link to="/squad/best-xi" className="btn primary">
          {t('y_bxOpen')}
        </Link>
        <CsvButton kind="squad" label={t('y_csvSquad')} build={() => squadCsv(players, csv.squad)} />
      </div>

      <section className="card" aria-labelledby="an-sum">
        <h2 id="an-sum">{t('y_anSummary')}</h2>
        {top && low && top.line !== low.line ? (
          <ul className="stack">
            <li>{t('y_anStrongest', { line: t(LINE_KEY[top.line]), avg: top.coreAvg ?? 0 })}</li>
            <li>{t('y_anWeakestLine', { line: t(LINE_KEY[low.line]), avg: low.coreAvg ?? 0 })}</li>
          </ul>
        ) : (
          <p className="muted">{t('y_anBalanced')}</p>
        )}
        <p className="muted">{t('y_anCoreNote')}</p>
      </section>

      <section aria-labelledby="an-lines">
        <h2 id="an-lines">{t('y_anLines')}</h2>
        <ul className="an-lines" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {lines.map((s) => (
            <LineCard key={s.line} s={s} />
          ))}
        </ul>
      </section>

      <section className="card" aria-labelledby="an-age">
        <h2 id="an-age">{t('y_anAge')}</h2>
        <p>
          {t('y_anAgeAvg', { n: age.avgAge ?? '?' })} · {t('y_anAgeOld', { n: age.old.length, age: OLD_AGE })} · {t('y_anAgeYoung', { n: age.young.length, age: YOUNG_AGE })}
        </p>
        <p className="muted">{t(age.tone === 'old' ? 'y_anAgeToneOld' : age.tone === 'young' ? 'y_anAgeToneYoung' : 'y_anAgeToneBalanced')}</p>
        <BarChart title={t('chartAges')} desc={t('chartAgesDesc', { n: players.length })} orientation="vertical" series={[t('chartPlayers')]} items={age.buckets.map((b) => ({ label: b.label, values: [b.count] }))} />
      </section>

      <section className="card" aria-labelledby="an-oop">
        <h2 id="an-oop">{t('y_anOop')}</h2>
        {oop.length === 0 ? (
          <p className="muted">{t('y_anOopNone')}</p>
        ) : (
          <ul className="stack" data-testid="an-oop">
            {oop.map((o) => (
              <li key={o.player.playerId}>
                {t('y_anOopItem', { name: o.player.name.fullName, plays: posName(o.plays), prefers: posName(o.prefers) })}
              </li>
            ))}
          </ul>
        )}
      </section>

      <HeatMap heat={heat} />
      {players.length > heat.rows.length && <p className="muted">{t('y_anHeatCut', { n: heat.rows.length })}</p>}

      <section className="card" aria-labelledby="an-sell">
        <h2 id="an-sell">{t('y_anSell')}</h2>
        <p className="muted">{t('y_anSellRule', { min: MIN_SQUAD })}</p>
        {sells.length === 0 ? (
          <p>{players.length <= MIN_SQUAD ? t('y_anSellNoRoom', { n: players.length, min: MIN_SQUAD }) : t('y_anSellNone')}</p>
        ) : (
          <ul className="stack" data-testid="an-sell">
            {sells.map((c) => (
              <li key={c.player.playerId} className="row between wrap">
                <span>
                  <b>{c.player.name.fullName}</b> <span className="muted">{`${posName(c.player.prefPlayPosition.id)} · ${t('skill')} ${c.player.skill} · ${t('ageYears', { n: c.player.age })}`}</span>
                  <span className="stack muted" style={{ fontSize: 'var(--fs-sm)' }}>
                    {c.reasons.map((r) => t(REASON_KEY[r])).join(' · ')}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <Notice>{t('y_anSellRefuse')}</Notice>
        <Link to="/market" className="btn">
          {t('openMarket')}
        </Link>
      </section>
    </>
  );
}
