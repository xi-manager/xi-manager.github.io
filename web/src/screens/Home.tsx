import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type EconomyModel, type Game, type SquadModel, type TacticsModel } from '../api';
import { countdown, fmtDateTime, localZoneName, outcomeFor, type Outcome } from '../domain/format';
import { dismissHowTo, isHowToDismissed } from '../domain/prefs';
import { useI18n } from '../i18n';
import { useAsync, useNow } from '../state/hooks';
import { useSession } from '../state/session';
import { useMatchWatch } from '../state/watch';
import { Crest, EmptyState, ErrorState, Icon, Notice, Skeleton } from '../components/ui';
import { HomeSeason } from '../components/HomeSeason';
import { HomeToday } from '../components/HomeToday';
import { ReadyCard } from '../components/ReadyCard';
import { PlayerCard } from '../components/PlayerCard';
import { PlayerSheet } from '../components/PlayerSheet';
import { teamRgb } from '../domain/face';

interface HomeData {
  squad: SquadModel;
  tactics: TacticsModel | null;
  economy: EconomyModel;
}

const HOUR = 3_600_000;

function Score({ g }: { g: Game }) {
  return (
    <span className="score">
      {g.homeTeamScore?.FulltimeScore ?? '-'} - {g.awayTeamScore?.FulltimeScore ?? '-'}
    </span>
  );
}

/** One side of the next-match card. The opponent's side IS the link to his page (no separate button). */
function VersusSide({ team, mine, chip }: { team: { id: number; name: string }; mine: boolean; chip: string }) {
  const { t } = useI18n();
  const inner = (
    <>
      <Crest id={team.id} name={team.name} size={48} />
      <span className="tname">{team.name}</span>
      <span className="chip">{chip}</span>
    </>
  );
  return mine ? (
    <div className="team">{inner}</div>
  ) : (
    <Link to={`/opponent/${team.id}`} className="team teamlink" aria-label={t('openOpponent', { name: team.name })}>
      {inner}
    </Link>
  );
}

export function Home() {
  const { t, lang } = useI18n();
  const { session, refresh } = useSession();
  const watch = useMatchWatch();
  const teamId = session.activeTeamId;
  // V5: the clock ticks once a minute; only in the last hour before kick-off does it tick every second
  const [soon, setSoon] = useState(false);
  const now = useNow(soon ? 1000 : 60_000);
  const [howto, setHowto] = useState(() => !isHowToDismissed());
  const [look, setLook] = useState<number | null>(null); // player whose details are open (read only)

  const hasTeam = session.teams.length > 0;
  // an account without a team has no squad / economy to read (the game answers 401): make no call at all
  const data = useAsync<HomeData | null>(async () => {
    if (!hasTeam) return null;
    const [squad, tactics, economy] = await Promise.all([api.squad(), api.tactics().catch(() => null), api.economy()]);
    return { squad, tactics, economy };
  }, [teamId, watch.version, hasTeam]);

  const nextIso = data.data?.squad.game?.date;
  useEffect(() => {
    const diff = nextIso ? new Date(nextIso).getTime() - now : Infinity;
    setSoon(diff > 0 && diff < HOUR);
  }, [now, nextIso]);

  if (session.teams.length === 0) {
    if (session.upstreamError) {
      return (
        <EmptyState
          title={t('upstreamErrorTitle')}
          help={`${t('upstreamErrorHelp')} (${session.upstreamError})`}
          action={
            <div className="row">
              <button type="button" className="btn primary" onClick={() => void refresh()}>
                {t('tryAgain')}
              </button>
              <a className="btn" href="/api/diag" target="_blank" rel="noreferrer">
                {t('openDiag')}
              </a>
            </div>
          }
        />
      );
    }
    return (
      <EmptyState
        title={t('noTeams')}
        help={t('noTeamsHelp')}
        action={
          <Link to="/start" className="btn primary block">
            {t('y_startHomeBtn')}
          </Link>
        }
      />
    );
  }

  const unseen = watch.unseen[0];
  const next = data.data?.squad.game;
  const myId = teamId ?? 0;
  const cd = next ? countdown(next.date, now) : null;
  const inProgress = !!next && !!cd?.done && !next.played && !watch.playedIds.has(next.gameId);
  const letter = (o: Outcome | null) => t(o === 'W' ? 'wdlW' : o === 'L' ? 'wdlL' : 'wdlD'); // visible letter follows the language (pt: V/E/D); the class names stay W/D/L
  const kickoff = cd && !cd.done ? (cd.days === 0 && cd.hours === 0 ? t('kickoffInSoon', { m: cd.minutes, s: cd.seconds }) : t('kickoffIn', { d: cd.days, h: cd.hours, m: cd.minutes })) : null;

  return (
    <>
      {unseen && (
        <Link to={`/match/${unseen.gameId}`} className="banner">
          <Icon name="ball" className="tab-icon" />
          <span className="grow">
            <span style={{ display: 'block' }}>{t('matchFinished')}</span>
            <span style={{ fontWeight: 500 }}>
              {t('matchFinishedSub', {
                home: unseen.homeTeam.name,
                away: unseen.awayTeam.name,
                hs: unseen.homeTeamScore?.FulltimeScore ?? '-',
                as: unseen.awayTeamScore?.FulltimeScore ?? '-',
              })}
            </span>
          </span>
        </Link>
      )}

      {howto && (
        <section className="card howto" aria-labelledby="howto-h">
          <h2 id="howto-h">{t('howtoTitle')}</h2>
          <ol>
            <li>
              <Link to="/squad">
                <span className="num" aria-hidden="true">
                  1
                </span>
                <span>
                  <b>{t('howtoStep1')}</b>
                  <span className="sub">{t('howtoStep1Help')}</span>
                </span>
              </Link>
            </li>
            <li>
              <Link to="/squad/tactics">
                <span className="num" aria-hidden="true">
                  2
                </span>
                <span>
                  <b>{t('howtoStep2')}</b>
                  <span className="sub">{t('howtoStep2Help')}</span>
                </span>
              </Link>
            </li>
            <li>
              <Link to="/games">
                <span className="num" aria-hidden="true">
                  3
                </span>
                <span>
                  <b>{t('howtoStep3')}</b>
                  <span className="sub">{t('howtoStep3Help')}</span>
                </span>
              </Link>
            </li>
          </ol>
          <Notice>{t('howtoServer')}</Notice>
          <button
            type="button"
            className="btn block"
            onClick={() => {
              dismissHowTo();
              setHowto(false);
            }}
          >
            {t('howtoDone')}
          </button>
        </section>
      )}

      <section className="card" aria-labelledby="next-h">
        <h2 id="next-h">{t('nextMatch')}</h2>
        {data.loading && !data.data ? (
          <Skeleton rows={1} />
        ) : data.error ? (
          <ErrorState error={data.error} onRetry={data.reload} />
        ) : !next ? (
          <p className="muted">{t('noNextMatch')}</p>
        ) : (
          <>
            <div className="versus">
              <VersusSide team={next.homeTeam} mine={next.homeTeam.id === myId} chip={t('homeAway')} />
              <span aria-hidden="true">–</span>
              <VersusSide team={next.awayTeam} mine={next.awayTeam.id === myId} chip={t('awayAway')} />
            </div>
            <p className="muted" style={{ textAlign: 'center' }}>
              {fmtDateTime(next.date, lang)}{' '}
              {localZoneName(next.date, lang) && (
                <span className="chip">
                  <span className="vh">{t('localTime')}: </span>
                  {localZoneName(next.date, lang)}
                </span>
              )}
            </p>
            {kickoff && (
              <p className="countdown" style={{ textAlign: 'center' }} role="timer" aria-label={kickoff}>
                {kickoff}
              </p>
            )}
            {inProgress && <Notice tone="warn">{t('matchInProgress')}</Notice>}
            {!inProgress && (
              <ReadyCard
                gameId={next.gameId}
                opponentId={next.homeTeam.id === myId ? next.awayTeam.id : next.homeTeam.id}
                players={data.data?.squad.playerList ?? []}
                tacticsDefault={data.data?.tactics ? !!data.data.tactics.defaultTactics : null}
              />
            )}
          </>
        )}
        {watch.notif !== 'unsupported' && (
          <div>
            {watch.notif === 'default' && (
              <button type="button" className="btn" onClick={() => void watch.requestNotifications()}>
                <Icon name="bell" className="tab-icon" /> {t('notifEnable')}
              </button>
            )}
            {watch.notif === 'granted' && <p className="chip ok">{t('notifOn')}</p>}
            {watch.notif === 'denied' && <p className="chip warn">{t('notifDenied')}</p>}
            <p className="muted" style={{ fontSize: 'var(--fs-xs)' }}>
              {t('notifNote')}
            </p>
          </div>
        )}
      </section>

      {/* only what the bottom tabs do not already reach (IA4) */}
      <nav className="actions3" aria-label={t('quickActions')}>
        <Link to="/squad/tactics" className="btn action">
          <Icon name="tactics" />
          {t('navTactics')}
        </Link>
        <Link to="/squad/subs" className="btn action">
          <Icon name="swap" />
          {t('tabSubs')}
        </Link>
        <Link to="/opponent" className="btn action">
          <Icon name="opponent" />
          {t('opponentTitle')}
        </Link>
      </nav>

      {data.data && <HomeToday players={data.data.squad.playerList} balance={data.data.economy.balance} reserved={data.data.economy.bids} teamId={myId} />}

      {data.data && <HomeSeason gameId={next?.gameId ?? null} teamId={myId} />}

      <section className="card" aria-labelledby="res-h">
        <h2 id="res-h">{t('lastResults')}</h2>
        {watch.lastGames.length === 0 ? (
          <p className="muted">{t('noResults')}</p>
        ) : (
          watch.lastGames.slice(0, 5).map((g) => {
            const o = outcomeFor(myId, g);
            const label = o === 'W' ? t('win') : o === 'L' ? t('loss') : t('draw');
            return (
              <Link key={g.gameId} className="result" to={`/match/${g.gameId}`} aria-label={`${label}: ${t('openMatchReport', { home: g.homeTeam.name, away: g.awayTeam.name })}`}>
                <span className={`wdl ${o ?? ''}`} aria-hidden="true">
                  {letter(o)}
                </span>
                <span className="grow">
                  {g.homeTeam.name} <Score g={g} /> {g.awayTeam.name}
                </span>
              </Link>
            );
          })
        )}
      </section>

      {data.data && data.data.squad.playerList.length > 0 && (
        <section className="card" aria-labelledby="top-h">
          <h2 id="top-h">{t('topPlayers')}</h2>
          <div className="tiles">
            {[...data.data.squad.playerList]
              .sort((a, b) => b.skill - a.skill || a.name.fullName.localeCompare(b.name.fullName))
              .slice(0, 4)
              .map((p) => (
                <PlayerCard key={p.playerId} variant="tile" player={p} teamColor={teamRgb(myId)} onClick={() => setLook(p.playerId)} label={`${p.name.fullName}, ${t('skill')} ${p.skill}`} />
              ))}
          </div>
        </section>
      )}

      <PlayerSheet player={data.data?.squad.playerList.find((p) => p.playerId === look) ?? null} players={data.data?.squad.playerList ?? []} open={look !== null} onClose={() => setLook(null)} trendTeamId={teamId} />
    </>
  );
}
