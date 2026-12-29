import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, type GameFull, type GameLineups } from '../api';
import { fmtDateTime } from '../domain/format';
import { eventKind, eventText, type EventKind } from '../domain/matchText';
import { PITCH_H, PITCH_W, frameAt, playerLines, teamColors, type Phase } from '../domain/pitch';
import { REST, statePeriod, type PassMode } from '../domain/pitchMotion';
import { resolveMotionMode, saveMotionMode, savePassMode, savePerf, saveTrail, storedPassMode, storedPerf, storedTrail, type MotionMode } from '../domain/pitchPrefs';
import { pitchText } from '../domain/pitchText';
import { saveMatchView, resolveMatchView, type MatchView } from '../domain/prefs';
import { SPEED_MS, lastMinute, replayItems, scoreAt, type ReplayItem, type Speed } from '../domain/replay';
import { isSeen } from '../domain/seen';
import { useI18n, type Key } from '../i18n';
import { useAsync, usePrefersReducedMotion } from '../state/hooks';
import { useSession } from '../state/session';
import { useMotion } from '../state/useMotion';
import { useReplayClock } from '../state/useReplayClock';
import { useMatchWatch } from '../state/watch';
import { useImmersive } from '../state/immersive';
import { Crest, ErrorState, Icon, Notice, Segmented, Skeleton, StatRow, Switch, useBarHeight } from '../components/ui';
import { Pitch2D } from '../components/Pitch2D';
import { Pitch2DNatural } from '../components/Pitch2DNatural';
import { StatsPanel, TeamsPanel } from '../components/MatchPanels';
import { ShareCardButton } from '../components/ShareCard';

/** The report has five tabs: the three replay views (saved as the default view) and the two panels. */
type Panel = 'teams' | 'stats';
type ReportTab = MatchView | Panel;

const KIND_LABEL: Record<EventKind, Key> = { goal: 'kindGoal', chance: 'kindChance', setpiece: 'kindSetpiece', save: 'kindSave', miss: 'kindMiss', yellow: 'kindYellow', red: 'kindRed', injury: 'kindInjury', other: 'kindOther' };

function KindIcon({ kind }: { kind: EventKind }) {
  const common = { viewBox: '0 0 24 24', 'aria-hidden': true, focusable: false } as const;
  if (kind === 'yellow' || kind === 'red') return (
    <svg {...common}>
      <rect x="7" y="3" width="10" height="18" rx="2" fill={kind === 'red' ? '#e5322d' : '#f7d117'} stroke="#000" strokeOpacity="0.4" />
    </svg>
  );
  if (kind === 'goal') return (
    <svg {...common} fill="none" stroke="var(--accent)" strokeWidth="2">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8l3.5 2.5-1.3 4h-4.4l-1.3-4z" fill="var(--accent)" />
    </svg>
  );
  if (kind === 'injury') return (
    <svg {...common} stroke="#ff5a5a" strokeWidth="3.5" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
  if (kind === 'save') return (
    <svg {...common} fill="none" stroke="var(--info)" strokeWidth="2">
      <path d="M5 19V9a2 2 0 014 0v4M9 13V6a2 2 0 014 0v7M13 13V7a2 2 0 014 0v8c0 3-2 5-5 5H9" />
    </svg>
  );
  return (
    <svg {...common} fill="none" stroke="var(--text-muted)" strokeWidth="2">
      <circle cx="12" cy="12" r="6" />
    </svg>
  );
}

function EventRow({ it }: { it: ReplayItem }) {
  const { t } = useI18n();
  const kind = eventKind(it.event);
  return (
    <li className={`ev ${it.side} ${kind === 'goal' ? 'goal' : ''}`}>
      <span className="min">{t('minute', { m: it.minute })}</span>
      <KindIcon kind={kind} />
      <span>
        <span className="vh">{t(KIND_LABEL[kind])}: </span>
        {eventText(it.event)}
      </span>
    </li>
  );
}

/** Legend for the dot markers drawn by Pitch2D (same shapes, text beside every icon). */
function MarkerLegend() {
  const { t } = useI18n();
  const svg = { width: 16, height: 16, viewBox: '-4 -4 8 8', 'aria-hidden': true, focusable: false } as const;
  return (
    <ul className="legend marks">
      <li>
        <svg {...svg}>
          <circle r={3} fill="#fff" stroke="#10241a" strokeWidth={0.5} />
          <circle r={1.2} fill="#10241a" />
        </svg>
        {t('kindGoal')}
      </li>
      <li>
        <svg {...svg}>
          <rect x={-1.6} y={-2.4} width={3.2} height={4.8} rx={0.5} fill="#f7d117" stroke="#000" strokeWidth={0.3} />
        </svg>
        {t('kindYellow')}
      </li>
      <li>
        <svg {...svg}>
          <rect x={-1.6} y={-2.4} width={3.2} height={4.8} rx={0.5} fill="#e5322d" stroke="#000" strokeWidth={0.3} />
        </svg>
        {t('kindRed')}
      </li>
      <li>
        <svg {...svg}>
          <circle r={3} fill="#e5322d" stroke="#fff" strokeWidth={0.4} />
          <path d="M0 -1.6v3.2M-1.6 0h3.2" stroke="#fff" strokeWidth={0.9} strokeLinecap="round" />
        </svg>
        {t('kindInjury')}
      </li>
      <li>
        <svg {...svg}>
          <circle r={3} fill="#35d07f" stroke="#04140b" strokeWidth={0.4} />
          <path d="M0 1.6v-3.2M-1.4 -0.2l1.4 -1.4 1.4 1.4" fill="none" stroke="#04140b" strokeWidth={0.8} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {t('mkSub')}
      </li>
    </ul>
  );
}

export function MatchReport() {
  const { t } = useI18n();
  const { gameId } = useParams();
  const id = Number(gameId);
  const q = useAsync<{ report: GameFull; lineups: GameLineups | null }>(async () => {
    const [report, lineups] = await Promise.all([api.gameFull(id), api.gameLineups(id).catch(() => null)]);
    return { report, lineups };
  }, [id]);

  if (q.loading && !q.data) return <Skeleton rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (!q.data) return <Notice tone="warn">{t('reportUnavailable')}</Notice>;
  return <Replay key={id} report={q.data.report} lineups={q.data.lineups} />;
}

function Replay({ report, lineups }: { report: GameFull; lineups: GameLineups | null }) {
  const { t, lang } = useI18n();
  const { session } = useSession();
  const watch = useMatchWatch();
  const reduced = usePrefersReducedMotion();
  const teamId = session.activeTeamId ?? 0;
  const gid = report.game.gameId;
  const barRef = useRef<HTMLDivElement>(null);
  useBarHeight(barRef);
  const imm = useImmersive();

  const items = useMemo(() => replayItems(report), [report]);
  const last = useMemo(() => lastMinute(report), [report]);
  const alreadySeen = useMemo(() => isSeen(teamId, gid), [teamId, gid]);

  const [view, setViewState] = useState<MatchView>(() => resolveMatchView(reduced));
  const [panel, setPanel] = useState<Panel | null>(null); // Equipas / Estatísticas: like Resultado, they show the final data (no replay clock)
  const [cursor, setCursor] = useState(() => (alreadySeen || resolveMatchView(reduced) === 'result' ? last : 0));
  const [playing, setPlaying] = useState(() => !alreadySeen && resolveMatchView(reduced) !== 'result' && last > 0);
  const [speed, setSpeed] = useState<Speed>('4x');
  const [phase, setPhase] = useState<Phase>('result');
  // 2D movement: Natural (individual players, passing chains) or Simples (the previous rigid rows); saved on the device
  const [motionMode, setMotionModeState] = useState<MotionMode>(() => resolveMotionMode(reduced));
  const [trail, setTrailState] = useState(storedTrail);
  const [passes, setPassesState] = useState<PassMode>(storedPassMode);
  const [perf, setPerfState] = useState(storedPerf);
  const pt = pitchText(lang);
  const finished = cursor >= last;
  const tickMs = speed === 'instant' ? 0 : SPEED_MS[speed];

  // The natural-movement plan is prepared in idle slices as soon as it is wanted (never inside a render or a frame).
  const motion = useMotion(report, lineups, motionMode === 'natural');
  const naturalShown = panel === null && view === 'pitch' && motionMode === 'natural';

  // ONE game clock (requestAnimationFrame, delta clamped, paused while the tab is hidden). React only hears the integer
  // minute, a few times per second at most. Nothing runs in the Result view, in the panels, or while the 2D plan is prepared.
  const head0 = useRef(cursor >= last && last > 0 ? last + REST : playing ? cursor : cursor + REST).current;
  const { clock: replayClock, seek } = useReplayClock(head0, {
    playing,
    enabled: panel === null && view !== 'result' && !(naturalShown && !motion),
    tickMs,
    last,
    onMinute: setCursor,
    onEnd: () => setPlaying(false),
  });

  // "Instant": jump to the end.
  useEffect(() => {
    if (!playing || speed !== 'instant' || view === 'result' || panel !== null) return;
    seek(last);
    setCursor(last);
    setPlaying(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, speed, view, panel, last]);

  // Report counts as seen at full time, when skipped to the result, or when opened in the Result view.
  useEffect(() => {
    if (finished || view === 'result' || panel !== null) watch.markSeen(gid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, view, panel, gid]);

  // Pitch animation phases inside one match minute: build-up -> strike -> outcome.
  // Reduced motion: no intermediate phases, every minute jumps straight to its outcome.
  useEffect(() => {
    // (the natural movement has its own clock: no phases here)
    if (reduced || !playing || view !== 'pitch' || panel !== null || tickMs === 0 || motionMode !== 'simple') {
      setPhase('result');
      return;
    }
    setPhase('build');
    const a = setTimeout(() => setPhase('strike'), tickMs * 0.33);
    const b = setTimeout(() => setPhase('result'), tickMs * 0.66);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [cursor, playing, view, panel, tickMs, reduced, motionMode]);

  const setMotionMode = (m: MotionMode) => {
    setMotionModeState(m);
    saveMotionMode(m);
  };
  const setTrail = (on: boolean) => {
    setTrailState(on);
    saveTrail(on);
  };
  const setPasses = (m: PassMode) => {
    setPassesState(m);
    savePassMode(m);
  };
  const setPerf = (on: boolean) => {
    setPerfState(on);
    savePerf(on);
  };

  const setView = (v: MatchView) => {
    setViewState(v);
    saveMatchView(v);
  };
  const setTab = (v: ReportTab) => {
    if (v === 'teams' || v === 'stats') setPanel(v);
    else {
      setPanel(null);
      setView(v);
    }
  };
  const rv: MatchView | null = panel === null ? view : null; // the replay view on screen (null while a panel is shown)
  const isFinal = finished || panel !== null;

  const shown = items.filter((i) => i.minute <= cursor);
  const live = scoreAt(items, cursor);
  const g = report.game;
  const score = isFinal ? { home: g.homeTeamScore.FulltimeScore, away: g.awayTeamScore.FulltimeScore } : live;
  const colors = teamColors(report);
  const natural = rv === 'pitch' && motionMode === 'natural';
  const frame = rv === 'pitch' && !natural ? frameAt(report, lineups, items, cursor, phase) : null;
  const periodNow = rv === 'pitch' ? (frame ? frame.period : statePeriod(report, cursor)) : 1;
  const lastItem = shown[shown.length - 1];
  const goalNow = items.find((i) => i.event.type === 60 && i.minute === cursor);
  const keyEvents = items.filter((i) => ['goal', 'yellow', 'red', 'injury'].includes(eventKind(i.event)));
  const lines = playerLines(lineups);
  const clock = isFinal ? t('fulltime') : cursor === 45 ? t('halftime') : cursor === 0 ? '–' : t('minute', { m: cursor });
  const playLabel = finished ? t('restart') : playing ? t('pause') : t('play');
  const playIcon = finished ? 'restart' : playing ? 'pause' : 'play';

  return (
    <div className={`replay${imm.on ? ' immersive' : ''}`} style={{ ['--pitch-ar' as string]: String((PITCH_W + 8) / (PITCH_H + 8)) }}>
      <section className="card scorecard" aria-labelledby="sb-h">
        <button type="button" className="btn ghost icon fs-btn" onClick={imm.toggle} aria-pressed={imm.on} aria-label={imm.on ? t('f_fullscreenExit') : t('f_fullscreen')} title={imm.on ? t('f_fullscreenExit') : t('f_fullscreen')}>
          <Icon name={imm.on ? 'collapse' : 'expand'} className="tab-icon" />
        </button>
        <h2 id="sb-h" className="vh">
          {t('matchTitle')}
        </h2>
        <div className="scoreboard" role="group" aria-label={`${report.homeTeam.name} ${score.home} - ${score.away} ${report.awayTeam.name}`}>
          <div className="team">
            <Crest id={report.homeTeam.id} name={report.homeTeam.name} size={40} />
            <span>{report.homeTeam.name}</span>
          </div>
          <div>
            <div className="big" aria-hidden="true">
              {score.home} - {score.away}
            </div>
            <div className="clock">{clock}</div>
          </div>
          <div className="team">
            <Crest id={report.awayTeam.id} name={report.awayTeam.name} size={40} />
            <span>{report.awayTeam.name}</span>
          </div>
        </div>
        <p className="muted scoremeta">
          {fmtDateTime(g.date, lang)}
          {alreadySeen && <span className="chip">{t('seenBadge')}</span>}
        </p>
        {isFinal && (
          <div className="row" style={{ justifyContent: 'center' }}>
            <ShareCardButton game={g} teamId={teamId} />
          </div>
        )}
      </section>

      {/* L4: the five views sit at the top, under the scoreboard (they used to wrap into 2-3 rows of the bottom bar) */}
      <div className="rep-tabs">
        <Segmented<ReportTab>
          legend={t('viewLabel')}
          hideLegend
          value={panel ?? view}
          onChange={setTab}
          options={[
            { value: 'commentary', label: t('viewCommentary') },
            { value: 'pitch', label: t('viewPitch') },
            { value: 'result', label: t('viewResult') },
            { value: 'teams', label: t('viewTeams') },
            { value: 'stats', label: t('viewStats') },
          ]}
        />
      </div>

      <div className="vh" aria-live="polite" role="status">
        {goalNow ? t('goalAnnounce', { m: goalNow.minute, text: eventText(goalNow.event) }) : ''}
      </div>

      {panel === 'teams' && <TeamsPanel report={report} lineups={lineups} />}
      {panel === 'stats' && <StatsPanel report={report} />}

      {rv === 'commentary' && (
        <section className="card" aria-labelledby="tl-h">
          <h2 id="tl-h">{t('timeline')}</h2>
          {shown.length === 0 ? (
            <p className="muted">{t('noEvents')}</p>
          ) : (
            <ol className="timeline">
              {[...shown].reverse().map((it, i) => (
                <EventRow key={`${it.minute}-${i}-${it.event.type}`} it={it} />
              ))}
            </ol>
          )}
        </section>
      )}

      {rv === 'pitch' && (frame || natural) && (
        <section className="card pitchcard" aria-label={t('viewPitch')}>
          <div className="pitchwrap">
            {natural && !motion ? (
              <div className="pitch-prep" role="status" aria-busy="true" style={{ aspectRatio: `${PITCH_W + 8} / ${PITCH_H + 8}` }}>
                {pt.preparing}
              </div>
            ) : natural && motion ? (
              <Pitch2DNatural
                motion={motion}
                clock={replayClock}
                cursor={cursor}
                still={reduced}
                trail={trail}
                passes={passes}
                perf={perf}
                homeCss={colors.home}
                awayCss={colors.away}
                homeColor={report.homeTeam.color}
                awayColor={report.awayTeam.color}
                label={`${t('schematic')}: ${report.homeTeam.name} ${score.home} - ${score.away} ${report.awayTeam.name}, ${clock}`}
              />
            ) : (
              frame && (
                <>
                  <Pitch2D
                    frame={frame}
                    homeCss={colors.home}
                    awayCss={colors.away}
                    homeColor={report.homeTeam.color}
                    awayColor={report.awayTeam.color}
                    tickMs={tickMs || 1}
                    still={reduced}
                    phaseResult={phase === 'result'}
                    label={`${t('schematic')}: ${report.homeTeam.name} ${score.home} - ${score.away} ${report.awayTeam.name}, ${clock}`}
                  />
                  <div className="goalflash" aria-hidden="true">
                    {frame.goal && phase === 'result' ? `${t('goalBang')} ${frame.goal.scorer}` : ''}
                  </div>
                </>
              )
            )}
          </div>
          <div className="ev goal nowline" style={{ borderLeftColor: lastItem?.side === 'away' ? 'var(--away-dot)' : 'var(--home-dot)' }}>
            {lastItem ? (
              <>
                <span className="min">{t('minute', { m: lastItem.minute })}</span>
                <KindIcon kind={eventKind(lastItem.event)} />
                <span>
                  <span className="vh">{t('lastEvent')}: </span>
                  {eventText(lastItem.event)}
                </span>
              </>
            ) : (
              <span className="muted" style={{ gridColumn: '1 / -1' }}>
                {t('noEvents')}
              </span>
            )}
          </div>
          <p className="pitch-caption muted">{t('schematic')}</p>
          <div className="motion-settings">
            <Segmented<MotionMode>
              legend={pt.motion}
              value={motionMode}
              onChange={setMotionMode}
              options={[
                { value: 'natural', label: pt.natural },
                { value: 'simple', label: pt.simple },
              ]}
            />
            {natural && (
              <>
                <Segmented<PassMode>
                  legend={pt.passes}
                  value={passes}
                  onChange={setPasses}
                  options={[
                    { value: 'never', label: pt.passNever },
                    { value: 'key', label: pt.passKey },
                    { value: 'always', label: pt.passAlways },
                  ]}
                />
                <Switch label={pt.trail} checked={trail} onChange={setTrail} />
                <Switch label={pt.perf} checked={perf} onChange={setPerf} hint={pt.perfHint} />
              </>
            )}
          </div>
          <details className="pitch-more">
            <summary>{t('schematicMore')}</summary>
            <p className="muted">{t('schematicNote')}</p>
            <p className="muted">{t('f_fullscreenHint')}</p>
            <div className="legend">
              <span>
                <i style={{ background: colors.home, border: '1px solid #fff' }} />
                {report.homeTeam.name}
              </span>
              <span>
                <i style={{ background: colors.away, border: '1px solid #fff' }} />
                {report.awayTeam.name}
              </span>
            </div>
            <MarkerLegend />
            <p className="muted">{natural ? pt.hintNatural : pt.hintSimple}</p>
            {natural && <p className="muted">{pt.hintPasses}</p>}
            {periodNow >= 2 && <p className="muted">{t('endsSwap')}</p>}
            {reduced && <p className="muted">{t('reducedMotionHint')}</p>}
            {reduced && natural && <p className="muted">{pt.hintStill}</p>}
          </details>
        </section>
      )}

      {rv === 'result' && (
        <section className="card" aria-labelledby="ke-h">
          <h2 id="ke-h">{t('keyEvents')}</h2>
          {keyEvents.length === 0 ? (
            <p className="muted">{t('noKeyEvents')}</p>
          ) : (
            <ol className="timeline">
              {keyEvents.map((it, i) => (
                <EventRow key={`${it.minute}-${i}`} it={it} />
              ))}
            </ol>
          )}
        </section>
      )}

      {panel === null && (cursor >= 45 || view === 'result') && (
        <section className="card" aria-labelledby="st-h">
          <h2 id="st-h">{t('stats')}</h2>
          <StatsBlock report={report} half={cursor >= 45 || view === 'result'} full={finished || view === 'result'} />
        </section>
      )}

      {panel === null && (finished || view === 'result') && lines.length > 0 && (
        <section className="card" aria-labelledby="pl-h">
          <h2 id="pl-h">{t('playersTitle')}</h2>
          <details>
            <summary className="btn ghost">{t('showRatings')}</summary>
            {(['home', 'away'] as const).map((side) => (
              <div key={side} className="plist" style={{ marginTop: 12 }}>
                <h3>{side === 'home' ? report.homeTeam.name : report.awayTeam.name}</h3>
                {lines
                  .filter((l) => l.side === side)
                  .map((l) => (
                    <div key={l.id} className="row between" style={{ minHeight: 44 }}>
                      <span>
                        {l.name}
                        {l.goals > 0 && <span className="chip ok" style={{ marginLeft: 6 }}>{l.goals} {t('goalsShort')}</span>}
                        {l.assists > 0 && <span className="chip" style={{ marginLeft: 6 }}>{l.assists} {t('assistsShort')}</span>}
                        {l.yellow && <span className="chip warn" style={{ marginLeft: 6 }}>{t('kindYellow')}</span>}
                        {l.red && <span className="chip bad" style={{ marginLeft: 6 }}>{t('kindRed')}</span>}
                      </span>
                      <b aria-label={`${t('rating')} ${l.rating}`}>{l.rating}</b>
                    </div>
                  ))}
              </div>
            ))}
          </details>
        </section>
      )}

      <Link className="btn" to="/games">
        {t('back')}
      </Link>

      {/* Sticky controls: last child of a flex column (NOT a grid) so `position: sticky` really sticks above the tab bar. */}
      <div className="replaybar" ref={barRef} role="region" aria-label={t('replayControls')} hidden={view === 'result' || panel !== null}>
        {view !== 'result' && panel === null && (
          <>
            <div className="rb-row">
              <button
                type="button"
                className="btn primary icon"
                aria-label={playLabel}
                title={playLabel}
                onClick={() => (finished ? (seek(0, 'start'), setCursor(0), setPlaying(true)) : setPlaying((p) => !p))}
              >
                <Icon name={playIcon} className={playIcon === 'play' ? 'fill' : undefined} />
              </button>
              <label htmlFor="scrub" className="vh">
                {t('scrubLabel')}
              </label>
              <input
                id="scrub"
                className="scrub"
                type="range"
                min={0}
                max={last}
                value={cursor}
                aria-valuetext={t('scrubValue', { m: cursor, last })}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  seek(v);
                  setCursor(v);
                  setPlaying(false);
                }}
              />
              <span className="rb-min" aria-hidden="true">
                {t('minute', { m: cursor })}
              </span>
              <div className="rb-speed">
                <Segmented<Speed>
                  legend={t('speed')}
                  hideLegend
                  value={speed === 'instant' ? '4x' : speed}
                  onChange={setSpeed}
                  options={[
                    { value: '1x', label: t('speed1') },
                    { value: '4x', label: t('speed4') },
                  ]}
                />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function StatsBlock({ report, half, full }: { report: GameFull; half: boolean; full: boolean }) {
  const { t } = useI18n();
  const h = report.game.homeTeamScore;
  const a = report.game.awayTeamScore;
  return (
    <div className="plist">
      {half && (
        <div className="plist">
          <h3>{t('statHalf')}</h3>
          <StatRow label={t('statGoals')} home={h.HalftimeScore} away={a.HalftimeScore} />
          <StatRow label={t('statChances')} home={h.HalftimeChance} away={a.HalftimeChance} />
          <StatRow label={t('statPossession')} home={h.HalftimePossession} away={a.HalftimePossession} percent />
        </div>
      )}
      {full && (
        <div className="plist">
          <h3>{t('statFull')}</h3>
          <StatRow label={t('statGoals')} home={h.FulltimeScore} away={a.FulltimeScore} />
          <StatRow label={t('statChances')} home={h.FulltimeChance} away={a.FulltimeChance} />
          <StatRow label={t('statPossession')} home={h.FulltimePossession} away={a.FulltimePossession} percent />
        </div>
      )}
    </div>
  );
}
