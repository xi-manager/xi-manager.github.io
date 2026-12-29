// Match report panels "Equipas" (lineups, ratings, man of the match, referee, tactics) and "Estatísticas" (chances, possession, goal types).
import { useState } from 'react';
import type { GameFull, GameLineups } from '../api';
import { fmtNumber } from '../domain/format';
import { formationFromLineup, goalKinds, lineupsOf, manOfTheMatch, possessionSeries, refereeOf, shotCounts, tacticsOf, type LineupRow, type Side, type TeamLineup, type TacticsReport } from '../domain/matchPanels';
import { useI18n } from '../i18n';
import { BarChart, LineChart } from './charts';
import { PlayerCard, type CardPlayer } from './PlayerCard';
import { TeamChip } from './TeamChip';
import { Notice, StatRow } from './ui';

function cardOf(r: LineupRow): CardPlayer {
  const p = r.player;
  return { playerId: p.playerId, name: p.name, skill: p.skill, shirtNumber: p.shirtNumber, prefPlayPosition: p.prefPlayPosition, lineupPosition: p.lineupPosition, specialSkills: [] };
}

/** One small event mark: icon + minute, with the full text for screen readers. */
function Mark({ kind, text }: { kind: 'goal' | 'assist' | 'yellow' | 'red' | 'injury' | 'on' | 'off'; text: string }) {
  const svg = { width: 16, height: 16, viewBox: '0 0 24 24', 'aria-hidden': true, focusable: false } as const;
  return (
    <span className={`mark mark-${kind}`} role="img" aria-label={text} title={text}>
      {kind === 'goal' && (
        <svg {...svg} fill="none" stroke="var(--accent)" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8l3.5 2.5-1.3 4h-4.4l-1.3-4z" fill="var(--accent)" />
        </svg>
      )}
      {kind === 'assist' && (
        <svg {...svg} fill="none" stroke="var(--info)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 18l6-6 4 4 6-8M15 8h5v5" />
        </svg>
      )}
      {(kind === 'yellow' || kind === 'red') && (
        <svg {...svg}>
          <rect x="7" y="3" width="10" height="18" rx="2" fill={kind === 'red' ? '#e5322d' : '#f7d117'} stroke="#000" strokeOpacity="0.4" />
        </svg>
      )}
      {kind === 'injury' && (
        <svg {...svg} stroke="#ff5a5a" strokeWidth="3.5" strokeLinecap="round">
          <path d="M12 5v14M5 12h14" />
        </svg>
      )}
      {kind === 'on' && (
        <svg {...svg} fill="none" stroke="#35d07f" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 19V6M6 11l6-6 6 6" />
        </svg>
      )}
      {kind === 'off' && (
        <svg {...svg} fill="none" stroke="#ff5a5a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 5v13M6 13l6 6 6-6" />
        </svg>
      )}
    </span>
  );
}

function LineupList({ tl, teamName }: { tl: TeamLineup; teamName: string }) {
  const { t, lang } = useI18n();
  const [showUnused, setShowUnused] = useState(false);
  const row = (r: LineupRow) => {
    const marks: { kind: Parameters<typeof Mark>[0]['kind']; text: string; m: number }[] = [
      ...r.goals.map((m) => ({ kind: 'goal' as const, text: t('mpGoalAt', { m }), m })),
      ...r.assists.map((m) => ({ kind: 'assist' as const, text: t('mpAssistAt', { m }), m })),
      ...(r.yellow ? [{ kind: 'yellow' as const, text: t('mpYellowAt', { m: r.yellow }), m: r.yellow }] : []),
      ...(r.red ? [{ kind: 'red' as const, text: t('mpRedAt', { m: r.red }), m: r.red }] : []),
      ...(r.injury ? [{ kind: 'injury' as const, text: t('mpInjuryAt', { m: r.injury }), m: r.injury }] : []),
      ...(r.cameOn ? [{ kind: 'on' as const, text: t('mpCameOn', { m: r.cameOn }), m: r.cameOn }] : []),
      ...(r.wentOff ? [{ kind: 'off' as const, text: t('mpWentOff', { m: r.wentOff }), m: r.wentOff }] : []),
    ].sort((a, b) => a.m - b.m);
    const p = r.player;
    return (
      <li key={p.playerId} className="lineuprow">
        <PlayerCard
          variant="row"
          compactStats
          player={cardOf(r)}
          posId={r.pos >= 1 && r.pos <= 4 ? r.pos : p.prefPlayPosition?.id}
          badges={typeof p.shirtNumber === 'number' && p.shirtNumber > 0 ? <span className="chip">{t('shirtNo')} {p.shirtNumber}</span> : undefined}
          extra={
            marks.length > 0 ? (
              <span className="marks">
                {marks.map((mk, i) => (
                  <span key={i} className="markitem">
                    <Mark kind={mk.kind} text={mk.text} />
                    <span aria-hidden="true">{mk.m}′</span>
                  </span>
                ))}
              </span>
            ) : undefined
          }
          end={
            r.rating !== null ? (
              <span className="rating" aria-label={`${t('rating')} ${fmtNumber(r.rating, lang)}`}>
                <b>{fmtNumber(r.rating, lang)}</b>
              </span>
            ) : undefined
          }
        />
      </li>
    );
  };
  const starters = tl.used.filter((r) => r.started);
  const subs = tl.used.filter((r) => !r.started);
  return (
    <div className="stack">
      <h4>{t('mpStarters')}</h4>
      <ul className="plainlist" aria-label={`${teamName}: ${t('mpStarters')}`}>
        {starters.map(row)}
      </ul>
      {subs.length > 0 && (
        <>
          <h4>{t('mpSubsOn')}</h4>
          <ul className="plainlist" aria-label={`${teamName}: ${t('mpSubsOn')}`}>
            {subs.map(row)}
          </ul>
        </>
      )}
      {tl.unused.length > 0 && (
        <>
          <button type="button" className="btn ghost" aria-expanded={showUnused} onClick={() => setShowUnused((v) => !v)}>
            {t('mpUnused', { n: tl.unused.length })}
          </button>
          {showUnused && <ul className="plainlist">{tl.unused.map(row)}</ul>}
        </>
      )}
    </div>
  );
}

function TacticsList({ tac, fallbackFormation }: { tac: TacticsReport | null; fallbackFormation: string | null }) {
  const { t } = useI18n();
  if (!tac) return <p className="muted">{t('mpTacticsNone')}</p>;
  const yn = (v: boolean | null): string => (v === null ? '–' : v ? t('yes') : t('no'));
  const lvl = (v: number | null): string => (v === null ? '–' : String(v));
  const rows: [string, string][] = [
    [t('mpFormation'), tac.formation ?? fallbackFormation ?? '–'],
    [t('playStyle'), lvl(tac.playStyle)],
    [t('aggression'), lvl(tac.aggression)],
    [t('offence'), lvl(tac.offence)],
    [t('defence'), lvl(tac.defence)],
    [t('pressure'), yn(tac.pressure)],
    [t('longball'), yn(tac.longball)],
    [t('offsideTrap'), yn(tac.offsideTrap)],
    [t('injurySubs'), yn(tac.injurySubs)],
    [t('assistantSubs'), yn(tac.assistantSubs)],
    [t('winMoney'), lvl(tac.winMoney)],
    [t('captain'), tac.captain ?? '–'],
    [t('rolePlayMaker'), tac.playMaker ?? '–'],
  ];
  return (
    <div className="stack">
      <p className={`cheatflag${tac.cheat ? ' on' : ''}`} data-testid="cheat-flag">
        {tac.cheat === null ? t('mpCheatUnknown') : tac.cheat ? t('mpCheatYes') : t('mpCheatNo')}
      </p>
      <dl className="kv">
        {rows.map(([k, v]) => (
          <div key={k} className="kvrow">
            <dt className="muted">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Equipas: both line-ups with ratings and events, man of the match, referee and the tactics of each side (incl. the dirty-tricks flag). */
export function TeamsPanel({ report, lineups }: { report: GameFull; lineups: GameLineups | null }) {
  const { t, lang } = useI18n();
  const sides = lineupsOf(lineups, report);
  const motm = manOfTheMatch(report, sides);
  const ref = refereeOf(report);
  const both = sides.home.used.length + sides.away.used.length;
  const teams: { side: Side; team: GameFull['homeTeam'] }[] = [
    { side: 'home', team: report.homeTeam },
    { side: 'away', team: report.awayTeam },
  ];
  const motmRow = motm ? [...sides.home.used, ...sides.away.used].find((r) => r.player.playerId === motm.playerId) : undefined;
  return (
    <>
      <Notice>{t('mpFinalNote')}</Notice>
      {(motm || ref) && (
        <section className="card" aria-labelledby="mp-h">
          <h2 id="mp-h" className="vh">
            {t('mpManOfMatch')}
          </h2>
          {motm && (
            <div className="stack" data-testid="motm">
              <h3>{motm.derived ? t('mpBestRating') : t('mpManOfMatch')}</h3>
              {motmRow ? <PlayerCard variant="row" compactStats player={cardOf(motmRow)} end={motm.rating !== null ? <b>{fmtNumber(motm.rating, lang)}</b> : undefined} /> : <b>{motm.name}</b>}
              {motm.derived && <p className="muted">{t('mpBestRatingNote')}</p>}
            </div>
          )}
          {ref && (
            <div className="stack" data-testid="referee">
              <h3>{t('mpReferee')}</h3>
              <p>
                <b>{ref.name || '?'}</b>
                {ref.skill !== null && <span className="chip">{t('mpRefSkill', { n: ref.skill })}</span>}
                {ref.hardness !== null && <span className="chip">{t('mpRefHard', { n: ref.hardness })}</span>}
              </p>
            </div>
          )}
        </section>
      )}
      {teams.map(({ side, team }) => {
        const tl = sides[side];
        const tac = tacticsOf(report, side);
        return (
          <section key={side} className="card" aria-labelledby={`tp-${side}`} data-testid={`team-panel-${side}`}>
            <h2 id={`tp-${side}`} className="row">
              <TeamChip id={team.id} name={team.name} size={28} plain />
              <span className="chip">{tac?.formation ?? formationFromLineup(tl) ?? '–'}</span>
            </h2>
            {both === 0 ? <p className="muted">{t('mpNoLineups')}</p> : <LineupList tl={tl} teamName={team.name} />}
            <h3>{t('mpTactics')}</h3>
            <TacticsList tac={tac} fallbackFormation={formationFromLineup(tl)} />
          </section>
        );
      })}
    </>
  );
}

/** Estatísticas: half-time and full-time bars, chances and how they ended, goal types and the possession line. */
export function StatsPanel({ report }: { report: GameFull }) {
  const { t } = useI18n();
  const h = report.game.homeTeamScore;
  const a = report.game.awayTeamScore;
  const shots = shotCounts(report);
  const kinds = goalKinds(report);
  const poss = possessionSeries(report);
  const hn = report.homeTeam.name;
  const an = report.awayTeam.name;
  return (
    <>
      <section className="card" aria-labelledby="sp-h">
        <h2 id="sp-h">{t('stats')}</h2>
        <div className="plist">
          <h3>{t('statHalf')}</h3>
          <StatRow label={t('statGoals')} home={h.HalftimeScore} away={a.HalftimeScore} />
          <StatRow label={t('statChances')} home={h.HalftimeChance} away={a.HalftimeChance} />
          <StatRow label={t('statPossession')} home={h.HalftimePossession} away={a.HalftimePossession} percent />
        </div>
        <div className="plist">
          <h3>{t('statFull')}</h3>
          <StatRow label={t('statGoals')} home={h.FulltimeScore} away={a.FulltimeScore} />
          <StatRow label={t('statChances')} home={h.FulltimeChance} away={a.FulltimeChance} />
          <StatRow label={t('statPossession')} home={h.FulltimePossession} away={a.FulltimePossession} percent />
        </div>
      </section>

      <section className="card" aria-labelledby="sp-sh">
        <h2 id="sp-sh" className="vh">
          {t('mpShots')}
        </h2>
        <BarChart
          title={t('mpShots')}
          desc={t('mpShotsDesc')}
          series={[hn, an]}
          items={[
            { label: t('mpChances'), values: [shots.home.chances, shots.away.chances] },
            { label: t('mpDefended'), values: [shots.home.defended, shots.away.defended] },
            { label: t('mpOffTarget'), values: [shots.home.offTarget, shots.away.offTarget] },
            { label: t('mpGoals'), values: [shots.home.goals, shots.away.goals] },
            { label: t('kindYellow'), values: [shots.home.yellow, shots.away.yellow] },
            { label: t('kindRed'), values: [shots.home.red, shots.away.red] },
          ]}
        />
      </section>

      {kinds.length > 0 && (
        <section className="card" aria-labelledby="sp-gk">
          <h2 id="sp-gk" className="vh">
            {t('mpGoalKinds')}
          </h2>
          <BarChart title={t('mpGoalKinds')} desc={t('mpGoalKindsDesc')} series={[hn, an]} items={kinds.map((k) => ({ label: k.kind, values: [k.home, k.away] }))} />
        </section>
      )}

      <section className="card" aria-labelledby="sp-po">
        <h2 id="sp-po" className="vh">
          {t('mpPossessionChart')}
        </h2>
        {poss.length >= 2 ? (
          <>
            <LineChart
              title={t('mpPossessionChart')}
              desc={t('mpPossessionDesc')}
              labels={poss.map((p) => `${p.minute}′`)}
              series={[
                { name: hn, values: poss.map((p) => p.home) },
                { name: an, values: poss.map((p) => p.away) },
              ]}
              yMin={0}
              yMax={100}
            />
            <p className="muted">{t('mpPossessionNote')}</p>
          </>
        ) : (
          <p className="muted">{t('mpNoStats')}</p>
        )}
      </section>
    </>
  );
}
