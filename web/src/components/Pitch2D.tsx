import { memo } from 'react';
import type React from 'react';
import { PITCH_H, PITCH_W, inkFor, type Frame } from '../domain/pitch';
import type { TeamColor } from '../api';
import { useI18n } from '../i18n';

interface Props {
  frame: Frame;
  homeCss: string;
  awayCss: string;
  homeColor?: TeamColor;
  awayColor?: TeamColor;
  tickMs: number;
  still: boolean; // prefers-reduced-motion: no transitions
  label: string;
  phaseResult: boolean;
}

const LINE = { stroke: 'var(--pitch-line)', strokeWidth: 0.35, fill: 'none' } as const;

/** Grass stripes and markings never change: memoised so a match minute only re-renders the dots. */
export const PitchField = memo(function PitchField() {
  return (
    <>
      <rect x={-4} y={-4} width={PITCH_W + 8} height={PITCH_H + 8} fill="var(--pitch-a)" />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <rect key={i} x={(i * PITCH_W) / 7} y={0} width={PITCH_W / 7} height={PITCH_H} fill={i % 2 ? 'var(--pitch-b)' : 'var(--pitch-a)'} />
      ))}
      <rect x={0} y={0} width={PITCH_W} height={PITCH_H} {...LINE} />
      <line x1={PITCH_W / 2} y1={0} x2={PITCH_W / 2} y2={PITCH_H} {...LINE} />
      <circle cx={PITCH_W / 2} cy={PITCH_H / 2} r={9.15} {...LINE} />
      <rect x={0} y={13.85} width={16.5} height={40.3} {...LINE} />
      <rect x={PITCH_W - 16.5} y={13.85} width={16.5} height={40.3} {...LINE} />
      <rect x={0} y={24.85} width={5.5} height={18.3} {...LINE} />
      <rect x={PITCH_W - 5.5} y={24.85} width={5.5} height={18.3} {...LINE} />
      {/* both goals drawn heavier (net + posts) so they read on a phone */}
      <rect x={-2.4} y={30.3} width={2.4} height={7.4} {...GOAL} />
      <rect x={PITCH_W} y={30.3} width={2.4} height={7.4} {...GOAL} />
      <path d={`M-2.4 32.8H0M-2.4 35.2H0M-1.2 30.3v7.4`} {...LINE} />
      <path d={`M${PITCH_W} 32.8h2.4M${PITCH_W} 35.2h2.4M${PITCH_W + 1.2} 30.3v7.4`} {...LINE} />
    </>
  );
});

const GOAL = { stroke: '#fff', strokeWidth: 0.7, fill: 'rgba(255,255,255,0.28)' } as const;

/** Which way each team attacks in this half: home to the right in period 1, the ends swap at half-time. */
export const Direction = memo(function Direction({ period, home, away }: { period: number; home: string; away: string }) {
  const swapped = period >= 2;
  const text = { fontSize: 3, fontWeight: 800, fill: '#fff', stroke: 'rgba(0,0,0,0.7)', strokeWidth: 0.6, paintOrder: 'stroke', fontFamily: 'system-ui, sans-serif' } as const;
  const leftIsHome = !swapped;
  return (
    <g aria-hidden="true">
      <text x={3} y={4.2} textAnchor="start" {...text}>
        {leftIsHome ? `${home} →` : `${away} →`}
      </text>
      <text x={PITCH_W - 3} y={4.2} textAnchor="end" {...text}>
        {leftIsHome ? `← ${away}` : `← ${home}`}
      </text>
    </g>
  );
});

export const FONT = 'system-ui, sans-serif';

/**
 * Schematic pitch: SVG dots moved with CSS transforms + transitions (no per-frame JS, cheap on phones).
 * Sized for a ~360 px wide phone (about 3.2 px per pitch metre): dots are 23 px across with a 10-11 px shirt
 * number, and every state marker (goal, card, injury, substitute) is at least ~6 px so it can be read.
 */
export function Pitch2D({ frame, homeCss, awayCss, homeColor, awayColor, tickMs, still, label, phaseResult }: Props) {
  const { t } = useI18n();
  const inkHome = homeColor ? inkFor(homeColor) : '#10241a';
  const inkAway = awayColor ? inkFor(awayColor) : '#ffffff';
  return (
    <svg className={`pitch2d ${still ? 'still' : ''}`} viewBox={`-4 -4 ${PITCH_W + 8} ${PITCH_H + 8}`} role="img" aria-label={label} style={{ '--tick': `${tickMs}ms` } as React.CSSProperties}>
      <PitchField />
      <Direction period={frame.period} home={t('homeAway')} away={t('awayAway')} />

      {frame.dots.map((d) => (
        <g key={`${d.side}-${d.id}`} className="dot" style={{ transform: `translate(${d.x.toFixed(2)}px, ${d.y.toFixed(2)}px)` }}>
          {d.active && <circle r={5.4} fill="none" stroke="var(--accent)" strokeWidth={0.7} />}
          {d.active && phaseResult && frame.goal?.scorerId === d.id && !still && <circle className="pulse" r={4} fill="none" stroke="var(--accent)" strokeWidth={0.8} />}
          <circle r={4.05} fill="rgba(0,0,0,0.4)" />
          <circle r={3.65} fill={d.side === 'home' ? homeCss : awayCss} stroke="#fff" strokeWidth={0.5} />
          <text y={1.15} textAnchor="middle" fontSize={d.label.length > 2 ? 2.8 : 3.3} fontWeight={800} fill={d.side === 'home' ? inkHome : inkAway} fontFamily={FONT}>
            {d.label}
          </text>
          {d.card && <rect x={2.3} y={-6.7} width={2.3} height={3.3} rx={0.3} fill={d.card === 'red' ? '#e5322d' : '#f7d117'} stroke="#000" strokeWidth={0.2} />}
          {d.injured && (
            <>
              <circle cx={-3.2} cy={-3.2} r={1.9} fill="#e5322d" stroke="#fff" strokeWidth={0.3} />
              <path d="M-3.2 -4.3v2.2M-4.3 -3.2h2.2" stroke="#fff" strokeWidth={0.65} strokeLinecap="round" />
            </>
          )}
          {d.goals !== undefined && d.goals > 0 && (
            <>
              <circle cx={-3.2} cy={3.2} r={2} fill="#fff" stroke="#10241a" strokeWidth={0.3} />
              <circle cx={-3.2} cy={3.2} r={0.8} fill="#10241a" />
            </>
          )}
          {d.sub && (
            <>
              <circle cx={3.2} cy={3.2} r={2} fill="#35d07f" stroke="#04140b" strokeWidth={0.3} />
              <path d="M3.2 4.2V2.2M2.2 3.2l1-1 1 1" fill="none" stroke="#04140b" strokeWidth={0.55} strokeLinecap="round" strokeLinejoin="round" />
            </>
          )}
        </g>
      ))}

      <g className="ball" style={{ transform: `translate(${frame.ball.x.toFixed(2)}px, ${frame.ball.y.toFixed(2)}px)` }}>
        <circle r={1.6} fill="#fff" stroke="#10241a" strokeWidth={0.35} />
        <circle r={0.55} fill="#10241a" />
      </g>
    </svg>
  );
}
