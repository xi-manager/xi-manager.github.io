import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { TeamColor } from '../api';
import { PerfMeter, perfText } from '../domain/perfMeter';
import { PITCH_H, PITCH_W, inkFor } from '../domain/pitch';
import { REST, RUN_MAX, ballTrail, createFrame, markersAt, sampleFrame, type Motion, type PassMode, type SampleOpts } from '../domain/pitchMotion';
import { JumpSmoother, cancelFrame, requestFrame, type ReplayClock } from '../domain/replayClock';
import { useI18n } from '../i18n';
import { pitchText } from '../domain/pitchText';
import { Direction, FONT, PitchField } from './Pitch2D';
import '../theme/pitchmotion.css';

interface Props {
  /** Prebuilt by prepareMotion (domain/pitchMotion.ts): this component never builds anything. */
  motion: Motion;
  /** The ONE game clock of the replay (owned by MatchReport, see domain/replayClock.ts). */
  clock: ReplayClock;
  /** Published report minute: only used to repaint a paused / still picture, never to move anything. */
  cursor: number;
  still: boolean; // prefers-reduced-motion: a static picture per minute
  trail: boolean;
  passes: PassMode;
  perf: boolean;
  homeCss: string;
  awayCss: string;
  homeColor?: TeamColor;
  awayColor?: TeamColor;
  label: string;
}

type Els = Record<string, SVGElement | null>;
const show = (el: SVGElement | null | undefined, on: boolean) => {
  if (el) el.style.display = on ? '' : 'none';
};
const shortName = (name: string) => name.split(/\s+/).filter(Boolean).slice(-1)[0] ?? '';
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const FADE_MS = 350;
/** The key pass line fades out in about this many REAL milliseconds, at any replay speed. */
const PASS_FADE_MS = 800;

interface SceneRefs {
  g: RefObject<SVGGElement>;
  ball: RefObject<SVGGElement>;
  ref: RefObject<SVGGElement>;
  physio: RefObject<SVGGElement>;
  pass: RefObject<SVGLineElement>;
  offside: RefObject<SVGLineElement>;
  trail: RefObject<SVGPolylineElement>;
  reg: (i: number, k: string) => (el: SVGElement | null) => void;
}

/**
 * Everything that is moved by the loop. It is rendered ONCE per motion / colours (the element is memoised by the
 * parent and every ref callback is stable), so a React render caused by a new minute never touches these ~250 nodes.
 */
function Scene({ motion, homeCss, awayCss, inkHome, inkAway, refs }: { motion: Motion; homeCss: string; awayCss: string; inkHome: string; inkAway: string; refs: SceneRefs }) {
  const { reg } = refs;
  return (
    <>
      <polyline ref={refs.trail} className="trail" points="" style={{ display: 'none' }} aria-hidden="true" />
      <line ref={refs.offside} className="offside" x1={0} y1={0} x2={0} y2={PITCH_H} style={{ display: 'none' }} aria-hidden="true" />
      <line ref={refs.pass} className="passline" style={{ display: 'none' }} aria-hidden="true" />
      <g ref={refs.g}>
        <g ref={refs.ref} className="ref" aria-hidden="true">
          <circle r={2.7} fill="#1b1b1b" stroke="#f7d117" strokeWidth={0.6} />
        </g>
        <g ref={refs.physio} className="physio" style={{ display: 'none' }} aria-hidden="true">
          <circle r={2.7} fill="#fff" stroke="#10241a" strokeWidth={0.35} />
          <path d="M0 -1.5v3M-1.5 0h3" stroke="#e5322d" strokeWidth={0.9} strokeLinecap="round" />
        </g>
        {motion.actors.map((a) => (
          <g key={a.key} ref={reg(a.idx, 'dot')} className="dot nat" style={{ display: 'none' }}>
            <circle ref={reg(a.idx, 'ring')} r={5.4} fill="none" stroke="var(--accent)" strokeWidth={0.7} style={{ display: 'none' }} />
            <circle ref={reg(a.idx, 'pulse')} className="pulse" r={4} fill="none" stroke="var(--accent)" strokeWidth={0.8} style={{ display: 'none' }} />
            <circle r={4.05} fill="rgba(0,0,0,0.4)" />
            <circle r={3.65} fill={a.side === 'home' ? homeCss : awayCss} stroke="#fff" strokeWidth={0.5} />
            <text y={1.15} textAnchor="middle" fontSize={a.label.length > 2 ? 2.8 : 3.3} fontWeight={800} fill={a.side === 'home' ? inkHome : inkAway} fontFamily={FONT}>
              {a.label}
            </text>
            <rect ref={reg(a.idx, 'card')} x={2.3} y={-6.7} width={2.3} height={3.3} rx={0.3} fill="#f7d117" stroke="#000" strokeWidth={0.2} style={{ display: 'none' }} />
            <g ref={reg(a.idx, 'inj')} style={{ display: 'none' }}>
              <circle cx={-3.2} cy={-3.2} r={1.9} fill="#e5322d" stroke="#fff" strokeWidth={0.3} />
              <path d="M-3.2 -4.3v2.2M-4.3 -3.2h2.2" stroke="#fff" strokeWidth={0.65} strokeLinecap="round" />
            </g>
            <g ref={reg(a.idx, 'goal')} style={{ display: 'none' }}>
              <circle cx={-3.2} cy={3.2} r={2} fill="#fff" stroke="#10241a" strokeWidth={0.3} />
              <circle cx={-3.2} cy={3.2} r={0.8} fill="#10241a" />
            </g>
            <g ref={reg(a.idx, 'sub')} style={{ display: 'none' }}>
              <circle cx={3.2} cy={3.2} r={2} fill="#35d07f" stroke="#04140b" strokeWidth={0.3} />
              <path d="M3.2 4.2V2.2M2.2 3.2l1-1 1 1" fill="none" stroke="#04140b" strokeWidth={0.55} strokeLinecap="round" strokeLinejoin="round" />
            </g>
            <text ref={reg(a.idx, 'lbl')} className="nlabel" y={-6.6} textAnchor="middle" fontSize={3} fontWeight={800} fontFamily={FONT} style={{ display: 'none' }}>
              {shortName(a.name)}
            </text>
          </g>
        ))}
        <g ref={refs.ball} className="ball">
          <circle r={1.6} fill="#fff" stroke="#10241a" strokeWidth={0.35} />
          <circle r={0.55} fill="#10241a" />
        </g>
      </g>
    </>
  );
}

/**
 * Natural 2D movement. React renders the SVG structure ONCE; a single requestAnimationFrame loop moves everything
 * with `style.transform` (no React re-render, no layout read, no node created or removed per frame).
 *
 * Time: the playhead is NOT computed here. It is the ONE ReplayClock of MatchReport (accumulated game time, each
 * frame clamped to 50 ms, paused while the tab is hidden), so there is no second clock that can drift away from it.
 * Positions come from domain/pitchMotion.ts, a pure function of the playhead, so scrubbing is exact.
 */
export function Pitch2DNatural({ motion, clock, cursor, still, trail, passes, perf, homeCss, awayCss, homeColor, awayColor, label }: Props) {
  const { t, lang } = useI18n();
  const frame = useMemo(() => createFrame(motion), [motion]);
  const inkHome = homeColor ? inkFor(homeColor) : '#10241a';
  const inkAway = awayColor ? inkFor(awayColor) : '#ffffff';
  const [period, setPeriod] = useState(1);

  const els = useRef<Els[]>([]);
  const gRef = useRef<SVGGElement>(null);
  const ballRef = useRef<SVGGElement>(null);
  const refRef = useRef<SVGGElement>(null);
  const physioRef = useRef<SVGGElement>(null);
  const passRef = useRef<SVGLineElement>(null);
  const offsideRef = useRef<SVGLineElement>(null);
  const trailRef = useRef<SVGPolylineElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const perfRef = useRef<HTMLDivElement>(null);
  const regs = useRef(new Map<string, (el: SVGElement | null) => void>());
  const reg = useMemo(
    () => (i: number, k: string) => {
      const key = `${i}:${k}`;
      let fn = regs.current.get(key);
      if (!fn) {
        fn = (el: SVGElement | null) => {
          const e = (els.current[i] ??= {});
          e[k] = el;
        };
        regs.current.set(key, fn);
      }
      return fn;
    },
    [],
  );
  const refs = useMemo<SceneRefs>(() => ({ g: gRef, ball: ballRef, ref: refRef, physio: physioRef, pass: passRef, offside: offsideRef, trail: trailRef, reg }), [reg]);
  // The memoised element: while its inputs are the same object, React skips the whole subtree on every re-render.
  const scene = useMemo(() => <Scene motion={motion} homeCss={homeCss} awayCss={awayCss} inkHome={inkHome} inkAway={inkAway} refs={refs} />, [motion, homeCss, awayCss, inkHome, inkAway, refs]);

  const meter = useRef(new PerfMeter()).current;
  const live = useRef({
    still,
    trail,
    passes,
    perf,
    lang,
    mt: -1,
    minute: -999,
    period: 0,
    fadeAt: -1e9,
    fading: false,
    activeSig: '',
    pulse: -2,
    flash: '',
    opacity: '',
    motion: null as Motion | null,
    seek: -1,
    raf: 0,
    perfAt: 0,
    passSig: '',
    offTf: '',
    tf: [] as string[],
    op: [] as string[],
    disp: [] as number[],
    opts: { passes: 'key', fade: 0.8 } as SampleOpts,
    so: new JumpSmoother(),
  });
  const L = live.current;
  L.still = still;
  L.trail = trail;
  L.passes = passes;
  L.perf = perf;
  L.lang = lang;
  const goalWord = t('goalBang');

  const applyMarks = (minute: number) => {
    const marks = markersAt(motion, minute);
    for (const a of motion.actors) {
      const e = els.current[a.idx];
      const m = marks[a.idx];
      if (!e || !m) continue;
      show(e.card, !!m.card);
      if (m.card) e.card?.setAttribute('fill', m.card === 'red' ? '#e5322d' : '#f7d117');
      show(e.inj, m.injured);
      show(e.goal, m.goals > 0);
      show(e.sub, m.sub);
    }
  };

  const resetSmoothers = () => {
    L.so.reset();
  };

  /**
   * Writes one picture. `advance` = called by the loop (the clock moves on); otherwise it only repaints the playhead where it is.
   * Returns true while the half-time fade is still running (the loop must go on).
   */
  const draw = (now: number, advance: boolean): boolean => {
    const run = clock.running && !L.still;
    const head = advance && run ? clock.tick(now) : clock.head;
    const dt = advance && run ? clock.lastDt : 0;
    const mt = clamp(L.still ? Math.floor(head) + REST : head, 0, motion.end);
    L.mt = mt;
    if (L.motion !== motion) {
      L.motion = motion;
      L.minute = -999;
      L.activeSig = '';
      L.pulse = -2;
      L.tf = [];
      L.op = [];
      L.disp = [];
      L.passSig = '';
      L.offTf = '';
      L.period = 0;
      resetSmoothers();
    }
    if (L.seek !== clock.seekCount) {
      L.seek = clock.seekCount;
      resetSmoothers();
    }
    L.opts.passes = L.passes;
    L.opts.fade = clock.tickMs > 0 ? PASS_FADE_MS / clock.tickMs : 0.8;
    const F = sampleFrame(motion, mt, frame, L.opts);
    if (F.period !== L.period) {
      if (L.period !== 0 && !L.still) L.fadeAt = now; // half-time swap of ends: the only cut, hidden by a short fade
      L.period = F.period;
      resetSmoothers();
      setPeriod(F.period);
    }
    const fade = clamp((now - L.fadeAt) / FADE_MS, 0, 1);
    const op = fade >= 1 ? '' : fade.toFixed(2);
    if (L.opacity !== op && gRef.current) {
      gRef.current.style.opacity = op;
      L.opacity = op;
    }
    const minute = Math.floor(mt);
    if (minute !== L.minute) {
      L.minute = minute;
      applyMarks(minute);
    }
    // dots: only a property whose value changed is written
    for (const d of F.dots) {
      const g = els.current[d.idx]?.dot;
      if (!g) continue;
      if (d.on) {
        if (L.disp[d.idx] !== 1) {
          g.style.display = '';
          L.disp[d.idx] = 1;
        }
        const tf = `translate(${d.x.toFixed(2)}px, ${d.y.toFixed(2)}px)`;
        if (L.tf[d.idx] !== tf) {
          g.style.transform = tf;
          L.tf[d.idx] = tf;
        }
        const o = d.alpha < 1 ? d.alpha.toFixed(2) : '';
        if (L.op[d.idx] !== o) {
          g.style.opacity = o;
          L.op[d.idx] = o;
        }
      } else if (L.disp[d.idx] !== 0) {
        g.style.display = 'none';
        L.disp[d.idx] = 0;
      }
    }
    const sig = F.active.join(',');
    if (sig !== L.activeSig) {
      L.activeSig = sig;
      for (const a of motion.actors) {
        const on = F.active.includes(a.idx);
        const e = els.current[a.idx];
        show(e?.ring, on);
        show(e?.lbl, on);
      }
    }
    if (F.pulse !== L.pulse) {
      if (L.pulse >= 0) show(els.current[L.pulse]?.pulse, false);
      if (F.pulse >= 0) show(els.current[F.pulse]?.pulse, true);
      L.pulse = F.pulse;
    }
    const txt = F.goal ? `${goalWord} ${F.goal.scorer}` : '';
    if (txt !== L.flash && flashRef.current) {
      flashRef.current.textContent = txt;
      L.flash = txt;
    }
    if (ballRef.current) ballRef.current.style.transform = `translate(${F.ball.x.toFixed(2)}px, ${F.ball.y.toFixed(2)}px)`;
    // (no ring around the ball carrier: the ball itself already shows who has it, and a ring needed its own smoothing, so it lagged)
    const maxStep = clock.tickMs > 0 ? (RUN_MAX * dt) / clock.tickMs : 0;
    if (refRef.current) refRef.current.style.transform = `translate(${F.ref.x.toFixed(2)}px, ${F.ref.y.toFixed(2)}px)`;
    if (physioRef.current) {
      show(physioRef.current, F.physio.on);
      if (F.physio.on) physioRef.current.style.transform = `translate(${F.physio.x.toFixed(2)}px, ${F.physio.y.toFixed(2)}px)`;
    }
    const pl = passRef.current;
    if (pl) {
      if (F.pass.alpha > 0.02 && !L.still && L.passes !== 'never') {
        const sigP = `${F.pass.x0.toFixed(2)},${F.pass.y0.toFixed(2)},${F.pass.x1.toFixed(2)},${F.pass.y1.toFixed(2)}`;
        if (sigP !== L.passSig) {
          L.passSig = sigP;
          pl.setAttribute('x1', F.pass.x0.toFixed(2));
          pl.setAttribute('y1', F.pass.y0.toFixed(2));
          pl.setAttribute('x2', F.pass.x1.toFixed(2));
          pl.setAttribute('y2', F.pass.y1.toFixed(2));
        }
        pl.style.display = '';
        pl.style.opacity = F.pass.alpha.toFixed(2);
      } else pl.style.display = 'none';
    }
    const ol = offsideRef.current;
    if (ol) {
      show(ol, F.offside.on);
      if (F.offside.on) {
        const tf = `translateX(${(dt > 0 ? L.so.step(F.offside.x, maxStep, dt) : F.offside.x).toFixed(2)}px)`;
        if (tf !== L.offTf) {
          ol.style.transform = tf;
          L.offTf = tf;
        }
      } else L.so.reset();
    }
    const tr = trailRef.current;
    if (tr) {
      if (L.trail) {
        tr.style.display = '';
        tr.setAttribute('points', ballTrail(motion, mt).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
      } else tr.style.display = 'none';
    }
    L.fading = now - L.fadeAt < FADE_MS;
    return L.fading;
  };

  const drawRef = useRef(draw);
  drawRef.current = draw;

  const showPerf = (now: number) => {
    const el = perfRef.current;
    if (el && L.perf) el.textContent = perfText(meter.snapshot(), L.lang);
    L.perfAt = now;
  };

  /** The loop: ONE requestAnimationFrame callback that re-arms itself only while something moves. */
  const loopRef = useRef<(now: number) => void>(() => undefined);
  const frameCb = useRef((n: number) => loopRef.current(n)).current;
  loopRef.current = (now) => {
    L.raf = 0;
    const t0 = performance.now();
    const fading = drawRef.current(now, true);
    const work = performance.now() - t0;
    const go = fading || (clock.running && !L.still);
    if (L.perf) {
      meter.frame(now, work);
      if (now - L.perfAt > 500 || !go) showPerf(now);
    }
    if (go) L.raf = requestFrame(frameCb);
    else meter.restart();
  };
  const ensureLoop = () => {
    if (!L.raf) L.raf = requestFrame(frameCb);
  };
  const ensureLoopRef = useRef(ensureLoop);
  ensureLoopRef.current = ensureLoop;

  // After a render that changed what is on screen: repaint once at the playhead where it is (the loop, if running, goes on).
  useLayoutEffect(() => {
    drawRef.current(performance.now(), false);
    if ((clock.running && !still) || L.fading) ensureLoopRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion, cursor, still, trail, passes]);

  // The clock told us it was moved (scrub, restart) or started / stopped / changed speed.
  useEffect(
    () =>
      clock.subscribe(() => {
        drawRef.current(performance.now(), false);
        if ((clock.running && !L.still) || L.fading) ensureLoopRef.current();
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clock],
  );

  useEffect(() => {
    meter.reset();
    if (perfRef.current) perfRef.current.textContent = '';
  }, [perf, meter]);

  useEffect(
    () => () => {
      if (L.raf) cancelFrame(L.raf);
      L.raf = 0;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <>
      <svg className={`pitch2d natural ${still ? 'still' : ''}`} viewBox={`-4 -4 ${PITCH_W + 8} ${PITCH_H + 8}`} role="img" aria-label={label} data-natural="true">
        <PitchField />
        <Direction period={period} home={t('homeAway')} away={t('awayAway')} />
        {scene}
      </svg>
      <div ref={flashRef} className="goalflash" aria-hidden="true" />
      {perf && <div ref={perfRef} className="perf-overlay" role="group" aria-label={pitchText(lang).perf} data-testid="perf-overlay" />}
    </>
  );
}

export type { Props as Pitch2DNaturalProps };
