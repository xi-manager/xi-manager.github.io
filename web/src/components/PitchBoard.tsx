import type { ReactNode } from 'react';
import type { Rgb } from '../domain/face';
import { PlayerCard } from './PlayerCard';

/**
 * Pitch with both goals, penalty areas, centre circle and a direction arrow. Static SVG layer + HTML rows on top
 * (rows are given TOP to BOTTOM). Own goal at the bottom, the goal you attack at the top (its label carries the arrow); `mirrored`
 * flips the meaning for the opponent's pitch (their goal at the top, they attack downwards).
 */
export function PitchBoard({
  rows,
  topLabel,
  bottomLabel,
  arrowLabel,
  arrowDir = 'up',
  ariaLabel,
}: {
  rows: ReactNode[];
  topLabel: string;
  bottomLabel: string;
  /** Optional: only the mirrored (opponent) pitch still shows one. On my own pitch the top goal label says it ("Opponent's goal ↑"). */
  arrowLabel?: string;
  arrowDir?: 'up' | 'down';
  ariaLabel: string;
}) {
  return (
    <div className="pitch pitchboard" role="group" aria-label={ariaLabel}>
      <svg className="pitch-art" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <g fill="none" stroke="var(--pitch-line)" strokeWidth="0.5" vectorEffect="non-scaling-stroke">
          <rect x="1" y="4" width="98" height="92" vectorEffect="non-scaling-stroke" />
          <line x1="1" y1="50" x2="99" y2="50" vectorEffect="non-scaling-stroke" />
          <ellipse cx="50" cy="50" rx="14" ry="9" vectorEffect="non-scaling-stroke" />
          <rect x="22" y="4" width="56" height="16" vectorEffect="non-scaling-stroke" />
          <rect x="36" y="4" width="28" height="6.5" vectorEffect="non-scaling-stroke" />
          <rect x="22" y="80" width="56" height="16" vectorEffect="non-scaling-stroke" />
          <rect x="36" y="89.5" width="28" height="6.5" vectorEffect="non-scaling-stroke" />
        </g>
        <circle cx="50" cy="50" r="0.9" fill="var(--pitch-line)" />
        {/* goal mouths: outside the touch lines, drawn heavier with a net hatch so they read at 360 px */}
        <g stroke="var(--pitch-line)" fill="rgba(255,255,255,0.22)" strokeWidth="1.6" vectorEffect="non-scaling-stroke">
          <rect x="40" y="0.6" width="20" height="3.4" vectorEffect="non-scaling-stroke" />
          <rect x="40" y="96" width="20" height="3.4" vectorEffect="non-scaling-stroke" />
        </g>
      </svg>
      <span className="goal-label top">{topLabel}</span>
      <span className="goal-label bottom">{bottomLabel}</span>
      {arrowLabel && (
        <span className="attack-chip" data-dir={arrowDir}>
          {arrowLabel}
        </span>
      )}
      {rows.map((r, i) => (
        <div key={i} className="pitch-row">
          {r}
        </div>
      ))}
    </div>
  );
}

/** A player's shirt number badge: "-" when he has none. */
export const lastName = (p: { name: { fullName: string; lastName?: string } }): string => p.name.lastName || p.name.fullName.split(' ').slice(-1)[0] || p.name.fullName;

/**
 * Pitch token (button, >= 44 px tap target): face, shirt number, skill level, up to 3 skill icons, name below.
 * `label` is the full accessible name (the visible parts are decorative duplicates of it).
 * Thin wrapper: the drawing lives in <PlayerCard variant="token"> (the only way players are drawn).
 */
export function PlayerToken({
  player,
  label,
  onClick,
  changed,
  pressed,
  mark,
  teamColor,
}: {
  player: { playerId: number; name: { fullName: string; lastName?: string }; skill?: number; shirtNumber?: number; specialSkills: number[] };
  label: string;
  onClick?: () => void;
  changed?: boolean;
  pressed?: boolean;
  mark?: ReactNode;
  teamColor?: Rgb;
}) {
  return <PlayerCard variant="token" player={player} label={label} onClick={onClick} changed={changed} pressed={pressed} mark={mark} teamColor={teamColor} />;
}
