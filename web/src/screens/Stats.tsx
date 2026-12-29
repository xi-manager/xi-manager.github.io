import { useState, type ReactNode } from 'react';
import { api } from '../api';
import { BarChart, StackedBar } from '../components/charts';
import { LockedCard } from '../components/Locked';
import { TeamChip } from '../components/TeamChip';
import { PosChip } from '../components/PlayerCard';
import { EmptyState, ErrorState, Notice, Segmented, Skeleton } from '../components/ui';
import { fmtNumber } from '../domain/format';
import { parseLeagueStats, parseScorers, parseTeamStats, type StandingsBlock, type TeamStatsData } from '../domain/insights';
import { isLocked } from '../domain/profile';
import { useI18n, type Key } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Statistics of a team (the analyst's `teamStats`): used for my team (full) and for an opponent (compact). */
export function TeamStatsView({ data, compact }: { data: TeamStatsData; compact?: boolean }) {
  const { t, lang } = useI18n();
  const f1 = (n: number | null) => (n === null ? '?' : fmtNumber(round1(n), lang));
  const used = data.formations.filter((f) => f.count > 0);
  const block = (label: string, b: StandingsBlock | null) =>
    b ? [label, b.played, b.won, b.drawn, b.lost, b.goalsFor, b.goalsAgainst, b.goalsDiff, b.points].map((v) => (typeof v === 'number' ? fmtNumber(v, lang) : v)) : null;
  const rows = [block(t('statsHome'), data.home), block(t('statsAway'), data.away), block(t('statsTotal'), data.total)].filter((r): r is string[] => r !== null);

  return (
    <div className="stack" data-testid="team-stats">
      <StackedBar
        title={t('statsWdlTitle')}
        desc={t('statsWdlDesc', { w: `${data.winPct}%`, d: `${data.drawPct}%`, l: `${data.lossPct}%` })}
        suffix="%"
        segments={[
          { label: t('win'), value: data.winPct, tone: 'win' },
          { label: t('draw'), value: data.drawPct, tone: 'draw' },
          { label: t('loss'), value: data.lossPct, tone: 'loss' },
        ]}
      />
      {data.goalsPerMatch !== null && data.goalsAgainstPerMatch !== null && (
        <BarChart
          title={t('statsGoalsPerMatch')}
          desc={t('statsGoalsPerMatchDesc', { a: f1(data.goalsPerMatch), b: f1(data.goalsAgainstPerMatch) })}
          series={[t('statsGoalsPerMatch')]}
          decimals={2}
          items={[
            { label: t('statsScored'), values: [data.goalsPerMatch] },
            { label: t('statsConceded'), values: [data.goalsAgainstPerMatch] },
          ]}
        />
      )}
      {!compact && (
        <>
          {used.length > 0 && (
            <BarChart
              title={t('statsFormations')}
              desc={t('statsFormationsDesc', { n: used.length })}
              series={[t('statsMatches')]}
              items={used.map((f) => ({ label: `${f.name} (${f1(f.pct)}%)`, values: [f.count] }))}
            />
          )}
          {data.goals.length > 0 && (
            <BarChart
              title={t('statsGoalKinds')}
              desc={t('statsGoalKindsDesc')}
              series={[t('statsScored'), t('statsConceded')]}
              items={data.goals.map((g) => ({ label: g.name, values: [g.scored, g.conceded] }))}
            />
          )}
          {rows.length > 0 && (
            <section className="stack" aria-labelledby="st-ha">
              <h3 id="st-ha">{t('statsHomeAway')}</h3>
              <div className="table-wrap">
                <table className="league" aria-label={t('statsHomeAway')}>
                  <thead>
                    <tr>
                      <th scope="col">{t('colTeam')}</th>
                      <th scope="col">{t('colP')}</th>
                      <th scope="col">{t('colW')}</th>
                      <th scope="col">{t('colD')}</th>
                      <th scope="col">{t('colL')}</th>
                      <th scope="col">{t('goalsForShort')}</th>
                      <th scope="col">{t('goalsAgainstShort')}</th>
                      <th scope="col">{t('colDiff')}</th>
                      <th scope="col">{t('colPts')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r[0]}>
                        {r.map((c, i) => (i === 0 ? (
                          <th key={i} scope="row">
                            {c}
                          </th>
                        ) : (
                          <td key={i}>{c}</td>
                        )))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {[
                [t('statsHome'), data.home],
                [t('statsAway'), data.away],
              ].map(([label, b]) =>
                b && typeof label === 'string' ? (
                  <StackedBar
                    key={label}
                    title={label}
                    desc={t('statsWdlDesc', { w: (b as StandingsBlock).won, d: (b as StandingsBlock).drawn, l: (b as StandingsBlock).lost })}
                    segments={[
                      { label: t('win'), value: (b as StandingsBlock).won, tone: 'win' },
                      { label: t('draw'), value: (b as StandingsBlock).drawn, tone: 'draw' },
                      { label: t('loss'), value: (b as StandingsBlock).lost, tone: 'loss' },
                    ]}
                  />
                ) : null,
              )}
            </section>
          )}
          {(data.favourite || data.worst) && (
            <section className="stack" aria-labelledby="st-opp">
              <h3 id="st-opp">{t('statsOpponents')}</h3>
              {data.favourite && (
                <div className="row between">
                  <span className="muted">{t('statsFavourite')}</span>
                  <TeamChip id={data.favourite.id} name={data.favourite.name} />
                </div>
              )}
              {data.worst && (
                <div className="row between">
                  <span className="muted">{t('statsWorst')}</span>
                  <TeamChip id={data.worst.id} name={data.worst.name} />
                </div>
              )}
              <p className="muted">{t('statsOpponentsNote')}</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}

/** Estatísticas > A minha equipa. Locked card when the Analyst is not hired (e.g. after the trial ends). */
export function MyTeamStats() {
  const { t } = useI18n();
  const { session } = useSession();
  const id = session.activeTeamId ?? 0;
  const q = useAsync(async () => api.teamStats(id), [id]);
  if (q.loading && !q.data) return <Skeleton rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (isLocked(q.data)) return <LockedCard what={t('statsTeamTab')} staff={q.data.requiredStaff} />;
  const data = parseTeamStats(q.data);
  if (!data) return <Notice>{t('dataNotShown', { what: t('statsTeamTab') })}</Notice>;
  return (
    <section className="card" aria-labelledby="mts-h">
      <h2 id="mts-h">{t('statsTeamTitle')}</h2>
      <TeamStatsView data={data} />
    </section>
  );
}

type Board = 1 | 2 | 3;

/** The three scorer boards are named like in the original app (BRIEF 15 / C4): Goals, Assists and "X11" (the name is kept as is; what it counts is not verified). */
const SCORER_BOARD_LABEL: Record<Board, Key> = { 1: 'r16_boardGoals', 2: 'r16_boardAssists', 3: 'r16_boardX11' };
const LEAGUE_BOARDS: Board[] = [1, 2, 3];

/** The league tables: names and order of the original app, checked against its code and the live data (1 strongest team = skill, 2 richest team, 3 highest form, 4 best coach (human managers only), 5 squad value). */
const STAT_BOARDS = [1, 2, 3, 4, 5];
const STAT_LABEL: Record<number, Key> = { 1: 'lb_1', 2: 'lb_2', 3: 'lb_3', 4: 'lb_4', 5: 'lb_5' };

/**
 * Scorers table (leaguePlayerStats?type=1..3): 1 = Goals, 2 = Assists, 3 = X11 (names from the original app).
 * Empty at the start of a season: calm empty state. Columns follow the game's scoring model
 * (rank, name, age, position, team, rankValue).
 */
export function ScorersView() {
  const { t, lang } = useI18n();
  const { session } = useSession();
  const myId = session.activeTeamId ?? 0;
  const [board, setBoard] = useState<Board>(1);
  const q = useAsync(async () => api.leaguePlayerStats(board), [session.activeTeamId, board]);
  let body: ReactNode;
  if (q.loading && !q.data) body = <Skeleton rows={2} />;
  else if (q.error) body = <ErrorState error={q.error} onRetry={q.reload} />;
  else if (isLocked(q.data)) body = <LockedCard what={t('tabScorers')} staff={q.data.requiredStaff} />;
  else {
    const data = parseScorers(q.data);
    if (!data) body = <Notice>{t('dataNotShown', { what: t('tabScorers') })}</Notice>;
    else if (data.rows.length === 0) body = <EmptyState title={t('scorersEmptyTitle')} help={t('scorersEmptyHelp')} />;
    else
      body = (
        <div className="table-wrap">
          <table className="league" data-testid="scorers-table">
            <caption className="vh">{t('scorersCaption', { n: board })}</caption>
            <thead>
              <tr>
                <th scope="col">{t('colRank')}</th>
                <th scope="col">{t('colPlayer')}</th>
                <th scope="col">{t('age')}</th>
                <th scope="col">{t('colTeam')}</th>
                <th scope="col">{t('colValue')}</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r, i) => (
                <tr key={`${r.playerId ?? r.name}-${i}`} className={r.team?.id === myId ? 'mine' : ''}>
                  <td>{r.rank ?? i + 1}</td>
                  <th scope="row" className="plain">
                    <span className="row">
                      {r.posId !== null && <PosChip id={r.posId} size="sm" />}
                      <span>{r.name}</span>
                    </span>
                  </th>
                  <td>{r.age ?? '–'}</td>
                  <td>{r.team ? <TeamChip id={r.team.id} name={r.team.name} size={20} mine={r.team.id === myId} /> : '–'}</td>
                  <td>
                    <b>{fmtNumber(r.value, lang)}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
  return (
    <section className="card" aria-labelledby="scx-h">
      <h2 id="scx-h">{t('tabScorers')}</h2>
      <Segmented<Board>
        legend={t('scorersBoards')}
        value={board}
        onChange={setBoard}
        options={LEAGUE_BOARDS.map((n) => ({ value: n, label: t(SCORER_BOARD_LABEL[n]) }))}
      />
      {body}
    </section>
  );
}

/**
 * Estatísticas > Liga: the ranking tables (the game does not say what each type measures: "Quadro N") + the scorers table.
 * BRIEF 15 / C4: the three boards are read together and a board whose values are all 0 is not offered at all.
 */
export function LeagueStatsView() {
  const { t, lang } = useI18n();
  const { session } = useSession();
  const myId = session.activeTeamId ?? 0;
  const [picked, setPicked] = useState<number>(1);
  const q = useAsync(async () => Promise.all(STAT_BOARDS.map((n) => api.leagueStats(n).catch(() => null))), [myId]);
  const parsed = q.data ? q.data.map((raw) => (raw === null ? null : parseLeagueStats(raw))) : [];
  const boards = STAT_BOARDS.filter((n) => {
    const d = parsed[n - 1];
    return !!d && d.rows.length > 0 && !d.allZero;
  });
  const board: number = boards.includes(picked) ? picked : (boards[0] ?? picked);
  const data = parsed[board - 1] ?? null;
  const locked = q.data?.find((raw) => raw !== null && isLocked(raw));

  let body: ReactNode;
  if (q.loading && !q.data) body = <Skeleton rows={3} />;
  else if (q.error) body = <ErrorState error={q.error} onRetry={q.reload} />;
  else if (locked && isLocked(locked)) body = <LockedCard what={t('statsLeagueTab')} staff={locked.requiredStaff} />;
  else {
    if (parsed.every((d) => !d)) body = <Notice>{t('dataNotShown', { what: t('statsLeagueTab') })}</Notice>;
    else if (boards.length === 0 || !data) body = parsed.every((d) => !d || d.rows.length === 0) ? <EmptyState title={t('noTable')} /> : <Notice>{t('r16_boardsAllZero')}</Notice>;
    else
      body = (
        <>
          <div className="table-wrap">
            <table className="league" aria-label={t(STAT_LABEL[board] ?? 'leagueBoard', { n: board })}>
              <thead>
                <tr>
                  <th scope="col">{t('colPos')}</th>
                  <th scope="col">{t('colTeam')}</th>
                  <th scope="col">{t('colManager')}</th>
                  <th scope="col">{t('colValue')}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r, i) => (
                  <tr key={r.team.id} className={r.team.id === myId ? 'mine' : ''} aria-current={r.team.id === myId ? 'true' : undefined}>
                    <td>{i + 1}</td>
                    <td>
                      <TeamChip id={r.team.id} name={r.team.name} size={22} mine={r.team.id === myId} />
                    </td>
                    <td className="muted">{r.manager ?? '–'}</td>
                    <td>
                      <b>{fmtNumber(r.value, lang)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.rows.length > 1 && (
            <BarChart
              title={t(STAT_LABEL[board] ?? 'leagueBoard', { n: board })}
              desc={t('leagueBoardDesc', { n: data.rows.length })}
              series={[t('colValue')]}
              items={data.rows.map((r) => ({ label: r.team.name, values: [r.value] }))}
            />
          )}
        </>
      );
  }

  return (
    <>
      <section className="card" aria-labelledby="lg-h">
        <h2 id="lg-h">{t('statsLeagueTitle')}</h2>
        {boards.length > 1 && <Segmented<number> legend={t('leagueBoards')} value={board} onChange={setPicked} options={boards.map((n) => ({ value: n, label: t(STAT_LABEL[n]) }))} />}
        <p className="muted">{t('lb_note')}</p>
        {body}
      </section>
      <ScorersView />
    </>
  );
}
