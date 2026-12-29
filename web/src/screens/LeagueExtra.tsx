// Liga > Notícias (leagueLog) and Taça (cup).
import { Link } from 'react-router-dom';
import { api, type Game } from '../api';
import { FeedText } from '../components/FeedText';
import { PlayerCard } from '../components/PlayerCard';
import { TeamChip } from '../components/TeamChip';
import { EmptyState, ErrorState, Notice, Skeleton } from '../components/ui';
import { parseCup, type CupRound } from '../domain/cup';
import { groupFeed, leagueKind, parseLog, priceOf, type LeagueLogKind, type LogEntry } from '../domain/feed';
import { fmtDate, fmtDateTime, fmtNumber, fmtTime, localeOf } from '../domain/format';
import { useI18n, type Key } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';

const KIND_KEY: Record<LeagueLogKind, Key> = { manager: 'newsKind6', signing: 'newsKind7', departure: 'newsKind8', other: 'newsKindOther' };

function dayTitle(day: string, lang: string): string {
  if (!day) return '?';
  const d = new Date(`${day}T12:00:00`);
  return Number.isNaN(d.getTime()) ? day : new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long', day: '2-digit', month: 'long' }).format(d);
}

function NewsEntry({ e, myId }: { e: LogEntry; myId: number }) {
  const { t, lang } = useI18n();
  const kind = leagueKind(e.type);
  const price = priceOf(e);
  const skill = e.extras.SKILL ? Number(e.extras.SKILL.value) : e.player?.skill;
  return (
    <li className={`newsrow kind-${kind}`}>
      <div className="row wrap">
        <span className={`chip${kind === 'departure' ? ' warn' : kind === 'signing' ? ' ok' : ''}`}>{t(KIND_KEY[kind])}</span>
        <span className="muted">{fmtTime(e.date, lang)}</span>
      </div>
      <p>
        <FeedText text={e.body} refs={e.refs} myTeamId={myId} />
      </p>
      {kind !== 'manager' && e.refs['[TEAM]'] && (
        <p className="muted">
          <FeedText text="[TEAM] ([USER])" refs={e.refs} myTeamId={myId} />
        </p>
      )}
      {e.player && (kind === 'signing' || kind === 'departure') && <PlayerCard variant="row" compactStats player={{ ...e.player, skill: Number.isFinite(skill) ? skill : e.player.skill }} end={price.amount !== null ? <b>{fmtNumber(price.amount, lang)}</b> : undefined} />}
      <div className="row wrap">
        {typeof skill === 'number' && Number.isFinite(skill) && !e.player && <span className="chip">{t('newsSkill', { n: skill })}</span>}
        {price.amount !== null && <span className="chip">{t('newsPrice', { n: fmtNumber(price.amount, lang) })}</span>}
        {price.word && <span className="chip">{price.word}</span>}
      </div>
    </li>
  );
}

/** Liga > Notícias: the league log as a timeline grouped by day. */
export function LeagueNews() {
  const { t, lang } = useI18n();
  const { session } = useSession();
  const myId = session.activeTeamId ?? 0;
  const q = useAsync<unknown>(() => api.leagueLog(), [myId]);
  if (q.loading && !q.data) return <Skeleton rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  const entries = parseLog(q.data);
  if (!entries) return <Notice>{t('dataNotShown', { what: t('tabNews') })}</Notice>;
  if (entries.length === 0) return <EmptyState title={t('newsEmpty')} help={t('newsEmptyHelp')} />;
  const days = groupFeed(entries);
  return (
    <>
      <p className="muted">{t('newsIntro')}</p>
      {days.map((d) => (
        <section key={d.day} className="card" aria-labelledby={`nd-${d.day}`}>
          <h2 id={`nd-${d.day}`}>{dayTitle(d.day, lang)}</h2>
          <ul className="newslist">
            {d.entries.map((e, i) => (
              <NewsEntry key={`${e.date}-${i}`} e={e} myId={myId} />
            ))}
          </ul>
        </section>
      ))}
      <p className="muted">{t('newsNote')}</p>
    </>
  );
}

function CupGame({ g, myId }: { g: Game; myId: number }) {
  const { t, lang } = useI18n();
  const played = g.played && g.homeTeamScore && g.awayTeamScore;
  return (
    <li className={`fixture${g.homeTeam.id === myId || g.awayTeam.id === myId ? ' mine' : ''}`}>
      <TeamChip id={g.homeTeam.id} name={g.homeTeam.name} mine={g.homeTeam.id === myId} />
      {played ? (
        <Link className="mid" to={`/match/${g.gameId}`} aria-label={t('openMatchReport', { home: g.homeTeam.name, away: g.awayTeam.name })}>
          {g.homeTeamScore?.FulltimeScore} - {g.awayTeamScore?.FulltimeScore}
        </Link>
      ) : (
        <span className="mid">{fmtTime(g.date, lang)}</span>
      )}
      <TeamChip id={g.awayTeam.id} name={g.awayTeam.name} mine={g.awayTeam.id === myId} />
      {!played && <span className="muted cup-date">{fmtDateTime(g.date, lang)}</span>}
    </li>
  );
}

function RoundBlock({ title, r, myId }: { title: string; r: CupRound; myId: number }) {
  const { t } = useI18n();
  return (
    <section className="card" aria-label={title}>
      <h2>
        {title} <span className="muted">{r.order > 0 ? `· ${t('cupRoundOrder', { n: r.order })}` : ''}</span>
      </h2>
      {r.games.length === 0 ? (
        <p className="muted">{t('cupNoGames')}</p>
      ) : (
        <ul className="cuplist">
          {r.games.map((g) => (
            <CupGame key={g.gameId} g={g} myId={myId} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Taça: header with the numbers of the cup, the current round and the next one; empty state when the league has no cup. */
export function Cup() {
  const { t, lang } = useI18n();
  const { session } = useSession();
  const myId = session.activeTeamId ?? 0;
  const q = useAsync<unknown>(() => api.cup(), [myId]);
  if (q.loading && !q.data) return <Skeleton rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  const cup = parseCup(q.data);
  if (!cup) return <Notice>{t('dataNotShown', { what: t('cupTitle') })}</Notice>;
  if (cup.empty) return <EmptyState title={t('cupEmptyTitle')} help={t('cupEmptyHelp')} />;
  return (
    <>
      <section className="card" aria-labelledby="cup-h">
        <h2 id="cup-h">{t('cupTitle')}</h2>
        <div className="row wrap">
          <span className="chip">{t('cupSeason', { n: cup.season })}</span>
          <span className="chip">{t('cupRounds', { n: cup.noRounds })}</span>
          <span className="chip">{t('cupTeamsN', { n: cup.noTeams })}</span>
          <span className="chip">{cup.twoLegs ? t('cupTwoLegs') : t('cupOneLeg')}</span>
        </div>
        {cup.startDate && cup.endDate && <p className="muted">{t('cupDates', { from: fmtDate(cup.startDate, lang), to: fmtDate(cup.endDate, lang) })}</p>}
      </section>
      <RoundBlock title={t('cupCurrent')} r={cup.round} myId={myId} />
      <RoundBlock title={t('cupNext')} r={cup.nextRound} myId={myId} />
    </>
  );
}
