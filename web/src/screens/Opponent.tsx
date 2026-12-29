import { useMemo, useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, type RosterPlayer } from '../api';
import { fmtDate, fmtDateTime, fmtNumber, type Outcome } from '../domain/format';
import { marketHref } from '../domain/marketLink';
import { barWidths, compareLines, compareRows, expectedXI, headToHead, opponentOfNext, playersToWatch, skillOf, weakestLine, type CompareKey } from '../domain/opponent';
import { isLocked } from '../domain/profile';
import { formationText, parseLastFive, parseTeamStats, type LastFiveData } from '../domain/insights';
import { useI18n, type Key } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';
import { Crest, EmptyState, ErrorState, Icon, Notice, Segmented, Sheet, Skeleton } from '../components/ui';
import { LockedCard } from '../components/Locked';
import { BarChart } from '../components/charts';
import { PitchBoard, PlayerToken } from '../components/PitchBoard';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { PlayerCard, PosChip } from '../components/PlayerCard';
import { SkillLegend, SkillList } from '../components/SkillIcon';
import { TeamChip } from '../components/TeamChip';
import { TeamStatsView } from './Stats';
import { BuyReportSheet, ReportSummaryView, ReportTable, type BuyTarget } from '../components/TacticsReports';
import { TACTICS_REPORT_PRICE, summarizeReports, type GameReports } from '../domain/tacticsReport';
import { markOpponentSeen } from '../domain/opponentSeen';

const SHORT: Record<number, Key> = { 1: 'shortGK', 2: 'shortD', 3: 'shortMF', 4: 'shortF' };
const LONG: Record<number, Key> = { 1: 'slotGK', 2: 'slotD', 3: 'slotMF', 4: 'slotF' };
const CMP_LABEL: Record<CompareKey, Key> = { averageSkill: 'cmpSkill', averageForm: 'cmpForm', squadValue: 'cmpValue', averageAge: 'cmpAge', econ: 'cmpEcon', managerRating: 'cmpManager' };
type SortKey = 'skill' | 'age' | 'name';

/** "Adversário": everything the game tells about another team WITHOUT staff (teamSquad, compareTeams, tactics.opponentPlayers). */
export function Opponent() {
  const { t, lang } = useI18n();
  const { session } = useSession();
  const { teamId: param } = useParams();
  const myId = session.activeTeamId ?? 0;

  const base = useAsync(async () => {
    const [tactics, squad] = await Promise.all([api.tactics().catch(() => null), api.squad()]);
    return { tactics, squad };
  }, [myId]);
  const next = opponentOfNext(base.data?.tactics);
  const oppId = param ? Number(param) : (next?.id ?? 0);
  const isNext = next !== null && next.id === oppId;
  useEffect(() => {
    if (oppId > 0 && oppId !== myId) markOpponentSeen(oppId); // feeds the "Ready for the match?" card on Home
  }, [oppId, myId]);

  const data = useAsync(async () => {
    if (!oppId || oppId === myId) return null;
    const [squad, cmp] = await Promise.all([api.teamSquad(oppId), api.compareTeams(myId, oppId)]);
    return { squad, cmp };
  }, [oppId, myId]);
  const staff = useAsync(async () => {
    if (!oppId || oppId === myId) return null;
    const [five, stats] = await Promise.all([api.lastFive(oppId).catch(() => null), api.teamStats(oppId).catch(() => null)]);
    return { five, stats };
  }, [oppId, myId]);

  const [pos, setPos] = useState(0);
  const [sort, setSort] = useState<SortKey>('skill');
  const [look, setLook] = useState<RosterPlayer | null>(null);

  const roster = data.data?.squad.playerList ?? [];
  const shown = useMemo(() => {
    const list = pos === 0 ? [...roster] : roster.filter((p) => p.prefPlayPosition.id === pos);
    return list.sort((a, b) => (sort === 'age' ? a.age - b.age : sort === 'name' ? a.name.fullName.localeCompare(b.name.fullName) : (skillOf(b) ?? -1) - (skillOf(a) ?? -1)) || a.name.fullName.localeCompare(b.name.fullName));
  }, [roster, pos, sort]);

  if (base.loading && !base.data) return <Skeleton rows={4} />;
  if (base.error) return <ErrorState error={base.error} onRetry={base.reload} />;
  if (!oppId) return <EmptyState title={t('opponentNone')} help={t('opponentNoneHelp')} action={<Link to="/games" className="btn">{t('navMatches')}</Link>} />;
  if (oppId === myId) return <Notice>{t('opponentIsMine')}</Notice>;
  if (data.loading && !data.data) return <Skeleton rows={4} />;
  if (data.error) return <ErrorState error={data.error} onRetry={data.reload} />;
  if (!data.data) return null;

  const { squad, cmp } = data.data;
  const mine = base.data?.squad.playerList ?? [];
  const h2h = headToHead(cmp, myId);
  const rows = compareRows(cmp, myId);
  const lines = compareLines(mine, roster);
  const weak = weakestLine(lines);
  const them = h2h.mineIs === 'team1' ? cmp.team2 : cmp.team1;
  const oppName = them?.name ?? squad.team.name;
  const xi = isNext ? expectedXI(base.data?.tactics?.opponentPlayers) : [];
  const watch = playersToWatch(roster, 3);
  const total = h2h.wins + h2h.draws + h2h.losses;
  const fmt1 = (n: number) => fmtNumber(Math.round(n * 10) / 10, lang);
  const val = (key: CompareKey, n: number | null): string => (n === null ? '?' : key === 'averageSkill' || key === 'averageForm' || key === 'averageAge' ? fmt1(n) : fmtNumber(n, lang));
  const outcomeLabel = (o: Outcome | null) => (o === 'W' ? t('win') : o === 'L' ? t('loss') : t('draw'));
  const letter = (o: Outcome | null) => t(o === 'W' ? 'wdlW' : o === 'L' ? 'wdlL' : 'wdlD'); // pt: V/E/D, en: W/D/L (the class names stay W/D/L)
  const gameDate = isNext ? base.data?.tactics?.game?.date : undefined;
  const five = staff.data?.five;
  const teamStats = staff.data?.stats;
  const lastFive = parseLastFive(five);
  const oppStats = parseTeamStats(teamStats);

  return (
    <>
      {/* (b) header */}
      <section className="card" aria-labelledby="opp-title">
        <div className="row">
          <Crest id={oppId} name={oppName} size={56} />
          <div className="grow stack">
            <h2 id="opp-title">{oppName}</h2>
            <span className="muted">
              {t('managerLabel', { name: them?.manager?.name?.fullName ?? '?' })} {them?.manager?.ai || them?.ai ? <span className="chip">{t('aiTeam')}</span> : null}
            </span>
            {gameDate && <span className="muted">{t('opponentNext', { date: fmtDateTime(gameDate, lang) })}</span>}
          </div>
        </div>
        <div className="row">
          {isNext && (
            <Link to="/tactics" className="btn">
              <Icon name="tactics" /> {t('openTactics')}
            </Link>
          )}
          <SkillLegend />
        </div>
      </section>

      {/* (b) head to head, from MY point of view */}
      <section className="card" aria-labelledby="h2h-h">
        <h2 id="h2h-h">{t('h2hTitle')}</h2>
        {total === 0 ? (
          <p className="muted">{t('h2hNone')}</p>
        ) : (
          <>
            <div className="h2hbar" role="img" aria-label={t('h2hSummary', { w: h2h.wins, d: h2h.draws, l: h2h.losses })}>
              <i className="w" style={{ width: `${(h2h.wins / total) * 100}%` }} />
              <i className="d" style={{ width: `${(h2h.draws / total) * 100}%` }} />
              <i className="l" style={{ width: `${(h2h.losses / total) * 100}%` }} />
            </div>
            <div className="h2hnums">
              <span>
                <b>{h2h.wins}</b> {t('h2hWins')}
              </span>
              <span>
                <b>{h2h.draws}</b> {t('h2hDraws')}
              </span>
              <span>
                <b>{h2h.losses}</b> {t('h2hLosses')}
              </span>
            </div>
            {h2h.goalsFor !== null && h2h.goalsAgainst !== null && <p className="muted">{t('h2hGoals', { a: h2h.goalsFor, b: h2h.goalsAgainst })}</p>}
          </>
        )}
        {h2h.last5.length > 0 && (
          <div className="row">
            <span className="muted">{t('h2hLast5')}</span>
            {h2h.last5.map((o, i) => (
              <span key={i} className={`wdl ${o}`} title={outcomeLabel(o)}>
                {letter(o)}
                <span className="vh"> {outcomeLabel(o)}</span>
              </span>
            ))}
          </div>
        )}
        {h2h.meetings.length > 0 && (
          <>
            <h3>{t('h2hMeetings', { n: h2h.meetings.length })}</h3>
            <ul className="plist" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {h2h.meetings.map((m) => (
                <li key={m.gameId}>
                  <Link className="result" to={`/match/${m.gameId}`} aria-label={`${outcomeLabel(m.outcome)}: ${t('openMatchReport', { home: m.homeName, away: m.awayName })}`}>
                    <span className={`wdl ${m.outcome ?? ''}`} aria-hidden="true">
                      {letter(m.outcome)}
                    </span>
                    <span className="grow">
                      {m.homeName} <b>{m.homeGoals} - {m.awayGoals}</b> {m.awayName}
                    </span>
                    <span className="muted">{fmtDate(m.date, lang)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {/* (c) team comparison */}
      <section className="card" aria-labelledby="cmp-h">
        <h2 id="cmp-h">{t('compareTitle')}</h2>
        <table className="cmp">
          <thead>
            <tr>
              <th scope="col" className="vh">
                {t('compareTitle')}
              </th>
              <th scope="col">{t('cmpMe')}</th>
              <th scope="col">{t('cmpThem')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const w = barWidths(r.mine, r.theirs);
              const better = r.higherIsBetter && r.mine !== null && r.theirs !== null && r.mine !== r.theirs ? (r.mine > r.theirs ? 'mine' : 'theirs') : null;
              return (
                <tr key={r.key} data-better={better ?? undefined}>
                  <th scope="row">{t(CMP_LABEL[r.key])}</th>
                  <td className={better === 'mine' ? 'best' : ''}>
                    <b>{val(r.key, r.mine)}</b>
                    {better === 'mine' && <span className="vh"> ({t('cmpBetter')})</span>}
                    <span className="bar" aria-hidden="true">
                      <i style={{ width: `${w.mine}%` }} />
                    </span>
                  </td>
                  <td className={better === 'theirs' ? 'best' : ''}>
                    <b>{val(r.key, r.theirs)}</b>
                    {better === 'theirs' && <span className="vh"> ({t('cmpBetter')})</span>}
                    <span className="bar them" aria-hidden="true">
                      <i style={{ width: `${w.theirs}%` }} />
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
          {t('cmpNeutralNote')}
        </p>
      </section>

      {/* (d)+(f) line by line, with "build the team" */}
      <section className="card" aria-labelledby="lines-h">
        <h2 id="lines-h">{t('linesTitle')}</h2>
        <p className="muted">{t('linesHelp')}</p>
        {weak && weak.diff !== null ? (
          <Notice tone="warn">{Math.abs(weak.diff) === 1 ? t('weakLineOne', { line: t(LONG[weak.line]) }) : t('weakLine', { line: t(LONG[weak.line]), n: fmt1(Math.abs(weak.diff)) })}</Notice>
        ) : (
          <p className="muted">{t('lineNoWeak')}</p>
        )}
        <ul className="plist" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {lines.map((l) => (
            <li key={l.line} className={`linerow${weak?.line === l.line ? ' weak' : ''}`}>
              <span className="pos" aria-hidden="true">
                {t(SHORT[l.line])}
              </span>
              <span className="stack">
                <b>{t(LONG[l.line])}</b>
                <span className="stats">
                  <span>
                    {t('cmpMe')} <b>{l.mine === null ? '?' : fmt1(l.mine)}</b>
                  </span>
                  <span>
                    {t('cmpThem')} <b>{l.theirs === null ? '?' : fmt1(l.theirs)}</b>
                  </span>
                  <span>
                    {t('lineDiff')} <b>{l.diff === null ? '?' : `${l.diff > 0 ? '+' : ''}${fmt1(l.diff)}`}</b>
                  </span>
                </span>
              </span>
              <Link to={marketHref(l.line, l.theirs)} className="btn" aria-label={`${t('lineSearchMarket')}: ${t(LONG[l.line])}`}>
                {t('lineSearchMarket')}
              </Link>
            </li>
          ))}
        </ul>
        <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
          {t('lineTopN')}
        </p>
        {lines.every((l) => l.mine !== null && l.theirs !== null) && (
          <BarChart
            title={t('linesChartTitle')}
            desc={t('linesChartDesc')}
            orientation="vertical"
            series={[t('cmpMe'), t('cmpThem')]}
            decimals={1}
            items={lines.map((l) => ({ label: t(SHORT[l.line]), values: [l.mine ?? 0, l.theirs ?? 0] }))}
          />
        )}
      </section>

      <section className="card" aria-labelledby="watch-h">
        <h2 id="watch-h">{t('watchTitle')}</h2>
        <p className="muted">{t('watchHelp')}</p>
        <ul className="plist" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {watch.map((p) => (
            <li key={p.playerId}>
              <PlayerCard variant="row" player={p} compactStats onClick={() => setLook(p)} end={<span aria-hidden="true" className="muted">›</span>} />
            </li>
          ))}
        </ul>
      </section>

      {/* (e) expected XI on the pitch (mirrored: they attack the other way) */}
      <section className="card" aria-labelledby="xi-h">
        <h2 id="xi-h">{t('expectedTitle')}</h2>
        {isNext && xi.length > 0 ? (
          <>
            <p className="muted">{t('expectedCount', { n: xi.length })}</p>
            <PitchBoard
              ariaLabel={t('expectedTitle')}
              topLabel={t('goalTheirs')}
              bottomLabel={t('goalOwn')}
              arrowLabel={t('theyAttackDown')}
              arrowDir="down"
              rows={[1, 2, 3, 4].map((slot) =>
                xi
                  .filter((p) => p.lineupPosition?.id === slot)
                  .map((p) => <PlayerToken key={p.playerId} player={p} label={`${p.name.fullName}, ${t(LONG[slot])}, ${t('skill')} ${skillOf(p) ?? '?'}`} onClick={() => setLook(p)} />),
              )}
            />
            <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
              {t('expectedHelp')}
            </p>
          </>
        ) : (
          <p className="muted">{isNext ? t('opponentNoData') : t('expectedOnlyNext')}</p>
        )}
      </section>

      {/* (e) roster by position */}
      <section className="card" aria-labelledby="roster-h">
        <h2 id="roster-h">{t('rosterTitle')}</h2>
        <Segmented<number>
          legend={t('position')}
          value={pos}
          onChange={setPos}
          options={[
            { value: 0, label: t('anyPosition') },
            { value: 1, label: t('shortGK') },
            { value: 2, label: t('shortD') },
            { value: 3, label: t('shortMF') },
            { value: 4, label: t('shortF') },
          ]}
        />
        <Segmented<SortKey>
          legend={t('sortBy')}
          value={sort}
          onChange={setSort}
          options={[
            { value: 'skill', label: t('sortSkill') },
            { value: 'age', label: t('sortAge') },
            { value: 'name', label: t('sortName') },
          ]}
        />
        {shown.length === 0 ? (
          <p className="muted">{t('noRoster')}</p>
        ) : (
          <ul className="plist" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {shown.map((p) => (
              <li key={p.playerId}>
                <PlayerCard variant="row" player={p} compactStats onClick={() => setLook(p)} end={<span aria-hidden="true" className="muted">›</span>} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* staff-gated: calm locked cards, never errors */}
      <section className="card" aria-labelledby="five-h">
        <h2 id="five-h">{t('lockedLastFive')}</h2>
        {staff.loading && !staff.data ? (
          <Skeleton rows={1} />
        ) : isLocked(five) ? (
          <LockedCard what={t('lockedLastFive')} staff={five.requiredStaff} />
        ) : lastFive ? (
          <LastFiveCard data={lastFive} onReload={staff.reload} />
        ) : five ? (
          <p className="muted">{t('dataNotShown', { what: t('lockedLastFive') })}</p>
        ) : (
          <p className="muted">{t('statsUnavailable')}</p>
        )}
      </section>

      {(staff.loading && !staff.data) || isLocked(teamStats) || teamStats ? (
        <section className="card" aria-labelledby="ostats-h">
          <h2 id="ostats-h">{t('lockedTeamStats')}</h2>
          {staff.loading && !staff.data ? (
            <Skeleton rows={1} />
          ) : isLocked(teamStats) ? (
            <LockedCard what={t('lockedTeamStats')} staff={teamStats.requiredStaff} />
          ) : oppStats ? (
            <TeamStatsView data={oppStats} compact />
          ) : (
            <p className="muted">{t('dataNotShown', { what: t('lockedTeamStats') })}</p>
          )}
        </section>
      ) : null}


      <Sheet
        open={look !== null}
        onClose={() => setLook(null)}
        title={look?.name.fullName ?? ''}
        pane
      >
        {look && (
          <>
            <div className="ps-hero">
              <PlayerAvatar playerId={look.playerId} name={look.name.fullName} size={72} />
              <div className="stack">
                <span className="ps-big" aria-hidden="true">
                  {skillOf(look) ?? '?'}
                </span>
                <PosChip id={look.prefPlayPosition.id} />
              </div>
            </div>
            <div className="stats">
              <span className="chip">{t(LONG[look.prefPlayPosition.id] ?? 'slotO')}</span>
              <span>
                {t('skill')} <b>{skillOf(look) ?? '?'}</b>
              </span>
              <span>{t('ageYears', { n: look.age })}</span>
            </div>
            <SkillList ids={look.specialSkills} />
          </>
        )}
      </Sheet>
    </>
  );
}

/**
 * Team spy data: the opponent's last five games with formation and result chips (result derived from the scores).
 * Round 6e: each game can get its tactics report (35 000 game money, confirmation sheet); bought games say "Comprado" and show both sides.
 */
function LastFiveCard({ data, onReload }: { data: LastFiveData; onReload: () => void }) {
  const { t, lang } = useI18n();
  const [bought, setBought] = useState<Record<number, GameReports>>({}); // answers of purchases made in this session (the list may not carry them yet)
  const [target, setTarget] = useState<BuyTarget | null>(null);
  const [shown, setShown] = useState<number | null>(null);
  if (data.games.length === 0) return <p className="muted">{t('lastFiveNone')}</p>;
  const label = (o: Outcome | null) => (o === 'W' ? t('win') : o === 'L' ? t('loss') : t('draw'));
  const letter = (o: Outcome | null) => t(o === 'W' ? 'wdlW' : o === 'L' ? 'wdlL' : 'wdlD');
  const most = data.mostUsedFormation;
  const teamName = data.team?.name ?? '?';
  const games = data.games.map((g) => ({ ...g, reports: g.reports ?? bought[g.gameId] ?? null }));
  const summary = summarizeReports(games);
  const names = (g: (typeof games)[number]) => ({ home: g.atHome ? teamName : (g.opponent?.name ?? '?'), away: g.atHome ? (g.opponent?.name ?? '?') : teamName });
  return (
    <>
      <div className="row" role="group" aria-label={t('lastFiveRecord', { w: data.record.w, d: data.record.d, l: data.record.l })}>
        {games.map((g) => (
          <span key={g.gameId} className={`wdl ${g.outcome ?? ''}`}>
            {letter(g.outcome)}
            <span className="vh"> {label(g.outcome)}</span>
          </span>
        ))}
      </div>
      <ul className="plist" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {games.map((g) => {
          const n = names(g);
          return (
            <li key={g.gameId} className="x-lf-item">
              <div className="lf-row">
                <span className={`wdl ${g.outcome ?? ''}`} aria-hidden="true">
                  {letter(g.outcome)}
                </span>
                <span className="chip" title={t('formationChip')}>
                  {g.formation ?? '?'}
                </span>
                <span className="grow">
                  {g.opponent && <TeamChip id={g.opponent.id} name={g.opponent.name} size={22} />} <span className="muted">{g.atHome ? t('homeAway') : t('awayAway')}</span>
                </span>
                <Link className="lf-score" to={`/match/${g.gameId}`} aria-label={`${label(g.outcome)}: ${g.opponent?.name ?? ''}, ${fmtDate(g.date, lang)}`}>
                  {g.goalsFor ?? '-'} - {g.goalsAgainst ?? '-'}
                </Link>
              </div>
              <div className="row wrap x-lf-report">
                {g.reports ? (
                  <>
                    <span className="chip ok">{t('x_tqBought')}</span>
                    <button type="button" className="btn ghost" aria-expanded={shown === g.gameId} onClick={() => setShown(shown === g.gameId ? null : g.gameId)}>
                      {shown === g.gameId ? t('x_tqHide') : t('x_tqShow')}
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setTarget({ gameId: g.gameId, homeName: n.home, awayName: n.away })}>
                    {t('x_tqBuy')} ({fmtNumber(TACTICS_REPORT_PRICE, lang)})
                  </button>
                )}
              </div>
              {g.reports && shown === g.gameId && <ReportTable reports={g.reports} homeName={n.home} awayName={n.away} />}
            </li>
          );
        })}
      </ul>
      {most && <p>{t('lastFiveFormation', { f: most.formation, n: most.count, total: data.games.length })}</p>}
      <p className="muted">{t('lastFiveGoals', { a: data.goalsFor, b: data.goalsAgainst })}</p>
      <ReportSummaryView summary={summary} teamName={teamName} />
      <p className="muted">{t('x_tqLevelsNote')}</p>
      <BuyReportSheet
        target={target}
        onClose={() => setTarget(null)}
        onBought={(gameId, reports) => {
          if (reports) setBought((b) => ({ ...b, [gameId]: reports }));
          setTarget(null);
          setShown(gameId);
          onReload();
        }}
      />
    </>
  );
}
