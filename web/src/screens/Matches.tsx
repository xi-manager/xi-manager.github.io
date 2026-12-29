import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type FixtureModel, type Game, type StandingsModel } from '../api';
import { parseCup } from '../domain/cup';
import { fmtDateTime, fmtTime, outcomeFor } from '../domain/format';
import { useI18n } from '../i18n';
import { useAsync, useWide } from '../state/hooks';
import { useSession } from '../state/session';
import { Crest, EmptyState, ErrorState, Icon, Sheet, Skeleton, StatRow } from '../components/ui';
import { TeamChip } from '../components/TeamChip';
import { PositionChart } from '../components/PositionChart';

const involves = (g: Game, id: number): boolean => g.homeTeam.id === id || g.awayTeam.id === id;
const byDate = (a: Game, b: Game): number => new Date(a.date).getTime() - new Date(b.date).getTime();
const RESULTS_SHOWN = 8;
const UPCOMING_SHOWN = 5;

/**
 * Jogos = MY team's games (IA1): the next match (the opponent is a link), my other upcoming fixtures, my results (each opens
 * the report) and my cup games. The whole league (table, all fixtures) lives under Liga only.
 */
export function Matches() {
  const { t, lang } = useI18n();
  const { session } = useSession();
  const myId = session.activeTeamId ?? 0;
  const [allResults, setAllResults] = useState(false);
  const [selected, setSelected] = useState<Game | null>(null);
  const q = useAsync(async () => {
    const [fixture, cup] = await Promise.all([api.fixture(), api.cup().catch(() => null)]);
    return { fixture, cup: parseCup(cup) };
  }, [myId]);
  if (q.loading && !q.data) return <Skeleton rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  const mine = (q.data?.fixture.rounds ?? []).flatMap((r) => r.games).filter((g) => involves(g, myId));
  const upcoming = mine.filter((g) => !g.played).sort(byDate);
  const results = mine.filter((g) => g.played && g.homeTeamScore && g.awayTeamScore).sort((a, b) => byDate(b, a));
  const cupGames = [...(q.data?.cup?.round.games ?? []), ...(q.data?.cup?.nextRound.games ?? [])].filter((g) => involves(g, myId)).sort(byDate);
  const next = upcoming[0];
  const opp = next ? (next.homeTeam.id === myId ? next.awayTeam : next.homeTeam) : null;
  const letter = (g: Game) => {
    const o = outcomeFor(myId, g);
    return t(o === 'W' ? 'wdlW' : o === 'L' ? 'wdlL' : 'wdlD');
  };
  if (mine.length === 0 && cupGames.length === 0) {
    return (
      <>
        <EmptyState title={t('noFixtures')} />
        <Link to="/league" className="btn">
          {t('r16_gamesLeagueLink')}
        </Link>
      </>
    );
  }
  return (
    <>
      <section className="card" aria-labelledby="gm-next-h">
        <h2 id="gm-next-h">{t('nextMatch')}</h2>
        {next && opp ? (
          <>
            <GameRow g={next} myId={myId} onSelect={setSelected} />
            <p className="muted">{fmtDateTime(next.date, lang)}</p>
            <Link to={`/opponent/${opp.id}`} className="btn">
              {t('openOpponent', { name: opp.name })}
            </Link>
          </>
        ) : (
          <p className="muted">{t('noNextMatch')}</p>
        )}
      </section>

      {upcoming.length > 1 && (
        <section className="card" aria-labelledby="gm-up-h">
          <h2 id="gm-up-h">{t('r16_gamesUpcoming')}</h2>
          {upcoming.slice(1, 1 + UPCOMING_SHOWN).map((g) => (
            <GameRow key={g.gameId} g={g} myId={myId} onSelect={setSelected} />
          ))}
        </section>
      )}

      <section className="card" aria-labelledby="gm-res-h">
        <h2 id="gm-res-h">{t('r16_gamesResults')}</h2>
        {results.length === 0 ? (
          <p className="muted">{t('noResults')}</p>
        ) : (
          <>
            {results.slice(0, allResults ? undefined : RESULTS_SHOWN).map((g) => (
              <div key={g.gameId} className="gm-res">
                <span className={`wdl ${outcomeFor(myId, g) ?? ''}`} aria-hidden="true">
                  {letter(g)}
                </span>
                <GameRow g={g} myId={myId} onSelect={setSelected} />
              </div>
            ))}
            {results.length > RESULTS_SHOWN && !allResults && (
              <button type="button" className="btn" onClick={() => setAllResults(true)}>
                {t('r16_gamesShowAll', { n: results.length })}
              </button>
            )}
          </>
        )}
      </section>

      {cupGames.length > 0 && (
        <section className="card" aria-labelledby="gm-cup-h">
          <h2 id="gm-cup-h">{t('cupTitle')}</h2>
          {cupGames.map((g) => (
            <GameRow key={g.gameId} g={g} myId={myId} />
          ))}
        </section>
      )}

      <Link to="/league" className="btn">
        {t('r16_gamesLeagueLink')}
      </Link>
      <GamePane g={selected} myId={myId} onClose={() => setSelected(null)} />
    </>
  );
}

/** Master/detail on wide screens: the right-hand pane shows the selected game (scoreboard, stats, links). */
function GamePane({ g, myId, onClose }: { g: Game | null; myId: number; onClose: () => void }) {
  const { t, lang } = useI18n();
  const wide = useWide();
  const played = !!g && g.played && !!g.homeTeamScore && !!g.awayTeamScore;
  return (
    <Sheet open={wide && g !== null} onClose={onClose} title={g ? `${g.homeTeam.name} - ${g.awayTeam.name}` : ''} pane>
      {g && (
        <>
          <div className="scoreboard">
            <div className="team">
              <Crest id={g.homeTeam.id} name={g.homeTeam.name} size={48} />
              <span>{g.homeTeam.name}</span>
            </div>
            <span className="big">{played ? `${g.homeTeamScore?.FulltimeScore} - ${g.awayTeamScore?.FulltimeScore}` : fmtTime(g.date, lang)}</span>
            <div className="team">
              <Crest id={g.awayTeam.id} name={g.awayTeam.name} size={48} />
              <span>{g.awayTeam.name}</span>
            </div>
          </div>
          <p className="muted" style={{ textAlign: 'center' }}>
            {fmtDateTime(g.date, lang)}
          </p>
          {played && g.homeTeamScore && g.awayTeamScore && (
            <>
              <StatRow label={t('statChances')} home={g.homeTeamScore.FulltimeChance} away={g.awayTeamScore.FulltimeChance} />
              <StatRow label={t('statPossession')} home={g.homeTeamScore.FulltimePossession} away={g.awayTeamScore.FulltimePossession} percent />
            </>
          )}
          <div className="row">
            {played && (
              <Link to={`/match/${g.gameId}`} className="btn primary">
                <Icon name="ball" /> {t('openReport')}
              </Link>
            )}
            {[g.homeTeam, g.awayTeam]
              .filter((tm) => tm.id !== myId)
              .map((tm) => (
                <TeamChip key={tm.id} id={tm.id} name={tm.name} />
              ))}
          </div>
        </>
      )}
    </Sheet>
  );
}

function GameRow({ g, myId, onSelect }: { g: Game; myId: number; onSelect?: (g: Game) => void }) {
  const { t, lang } = useI18n();
  const mine = g.homeTeam.id === myId || g.awayTeam.id === myId;
  const played = g.played && g.homeTeamScore && g.awayTeamScore;
  const mid = played ? `${g.homeTeamScore?.FulltimeScore} - ${g.awayTeamScore?.FulltimeScore}` : fmtTime(g.date, lang); // device-local clock time
  // Each team opens the opponent screen (not my own team); the score opens the report when the game was played.
  const teamCell = (tm: Game['homeTeam'], right: boolean) => {
    const inner = right ? (
      <>
        <span>{tm.name}</span>
        <Crest id={tm.id} name={tm.name} size={24} />
      </>
    ) : (
      <>
        <Crest id={tm.id} name={tm.name} size={24} />
        <span>{tm.name}</span>
      </>
    );
    return tm.id === myId ? (
      <span className={`team-cell${right ? ' h' : ''}`} style={right ? { justifyContent: 'flex-end' } : undefined}>
        {inner}
      </span>
    ) : (
      <Link className={`team-cell team-link${right ? ' h' : ''}`} style={right ? { justifyContent: 'flex-end' } : undefined} to={`/opponent/${tm.id}`} aria-label={t('openOpponent', { name: tm.name })}>
        {inner}
      </Link>
    );
  };
  return (
    <div className={`fixture ${mine ? 'mine' : ''}`}>
      {teamCell(g.homeTeam, true)}
      {played ? (
        <Link className="mid" to={`/match/${g.gameId}`} aria-label={t('openMatchReport', { home: g.homeTeam.name, away: g.awayTeam.name })}>
          {mid}
        </Link>
      ) : (
        <span className="mid" aria-label={`${g.homeTeam.name} - ${g.awayTeam.name}, ${t('notPlayedYet')}`}>
          {mid}
        </span>
      )}
      {teamCell(g.awayTeam, false)}
      {onSelect && (
        <button type="button" className="btn ghost wide-only" aria-haspopup="dialog" aria-label={`${t('gameDetails')}: ${g.homeTeam.name} - ${g.awayTeam.name}`} onClick={() => onSelect(g)}>
          <Icon name="info" />
        </button>
      )}
    </div>
  );
}

export function Fixtures({ teamId }: { teamId: number }) {
  const { t, lang } = useI18n();
  const q = useAsync<FixtureModel>(() => api.fixture(), [teamId]);
  const nextRef = useRef<HTMLElement | null>(null);
  const [selected, setSelected] = useState<Game | null>(null);
  const rounds = q.data?.rounds ?? [];
  const nextIdx = Math.max(
    0,
    rounds.findIndex((r) => r.games.some((g) => !g.played)),
  );

  useEffect(() => {
    nextRef.current?.scrollIntoView?.({ block: 'start', behavior: 'auto' });
  }, [q.data]);

  if (q.loading && !q.data) return <Skeleton rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (rounds.length === 0) return <EmptyState title={t('noFixtures')} />;
  return (
    <>
      <p className="muted">{t('fixtureHelp')}</p>
      {rounds.map((r, i) => (
        <section key={r.name} className="card" ref={i === nextIdx ? nextRef : undefined} aria-labelledby={`r-${i}`}>
          <h2 id={`r-${i}`}>
            {t('roundN', { n: r.name })} <span className="muted" style={{ fontSize: 'var(--fs-sm)', fontWeight: 500 }}>{r.games[0] ? fmtDateTime(r.games[0].date, lang) : ''}</span>
          </h2>
          {r.games.map((g) => (
            <GameRow key={g.gameId} g={g} myId={teamId} onSelect={setSelected} />
          ))}
        </section>
      ))}
      <GamePane g={selected} myId={teamId} onClose={() => setSelected(null)} />
    </>
  );
}

/** Liga > Calendário / Classificação: the same views as Jogos, as sections of the league page. */
export function LeagueFixtures() {
  const { session } = useSession();
  return <Fixtures teamId={session.activeTeamId ?? 0} />;
}
export function LeagueTable() {
  const { session } = useSession();
  const id = session.activeTeamId ?? 0;
  return (
    <>
      <Table teamId={id} />
      <PositionChart teamId={id} />
    </>
  );
}

export function Table({ teamId }: { teamId: number }) {
  const { t } = useI18n();
  const q = useAsync<StandingsModel>(() => api.standings(), [teamId]);
  if (q.loading && !q.data) return <Skeleton rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  const entries = q.data?.standings.entries ?? [];
  if (entries.length === 0) return <EmptyState title={t('noTable')} />;
  return (
    <section className="card table-wrap" aria-label={t('table')}>
      <table className="league">
        <thead>
          <tr>
            <th scope="col">{t('colPos')}</th>
            <th scope="col">{t('colTeam')}</th>
            <th scope="col">{t('colP')}</th>
            <th scope="col" className="col-opt">{t('colW')}</th>
            <th scope="col" className="col-opt">{t('colD')}</th>
            <th scope="col" className="col-opt">{t('colL')}</th>
            <th scope="col" className="col-opt">{t('colGoals')}</th>
            <th scope="col">{t('colDiff')}</th>
            <th scope="col">{t('colPts')}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.teamId} className={e.teamId === teamId ? 'mine' : ''} aria-current={e.teamId === teamId ? 'true' : undefined}>
              <td>{e.position}</td>
              <td>
                <TeamChip id={e.teamId} name={e.teamName} mine={e.teamId === teamId} suffix={e.ai ? <span className="chip">{t('aiTeam')}</span> : null} />
              </td>
              <td>{e.gamesPlayed}</td>
              <td className="col-opt">{e.gamesWon}</td>
              <td className="col-opt">{e.gamesDrawn}</td>
              <td className="col-opt">{e.gamesLost}</td>
              <td className="col-opt">
                {e.goalsFor}-{e.goalsAgainst}
              </td>
              <td>{e.goalsDiff}</td>
              <td>
                <b>{e.points}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
