import { memo, type ReactNode } from 'react';
import type { Rgb } from '../domain/face';
import { shirtText, trendArrow } from '../domain/profile';
import { useI18n, type Key } from '../i18n';
import { PlayerAvatar } from './PlayerAvatar';
import { SkillBadges } from './SkillIcon';

/** Everything a card can show; every player type of the API (squad, roster, market, bids, lineup) fits it. */
export interface CardPlayer {
  playerId: number;
  name: { fullName: string; lastName?: string };
  age?: number;
  skill?: number;
  form?: number;
  formTrend?: number;
  shirtNumber?: number;
  prefPlayPosition?: { id: number };
  lineupPosition?: { id: number };
  specialSkills: number[];
  status?: { text?: string; type: number };
  roles?: { captain: boolean; freeKicker: boolean; penaltyTaker: boolean; playMaker: boolean };
  isOnTransfer?: boolean;
}

export type CardVariant = 'row' | 'tile' | 'token' | 'compact';

/* ------------------------- position colour language ------------------------- */

const POS: Record<number, { cls: string; short: Key; long: Key }> = {
  1: { cls: 'gk', short: 'shortGK', long: 'slotGK' },
  2: { cls: 'd', short: 'shortD', long: 'slotD' },
  3: { cls: 'mf', short: 'shortMF', long: 'slotMF' },
  4: { cls: 'f', short: 'shortF', long: 'slotF' },
  5: { cls: 'r', short: 'shortR', long: 'slotR' },
};

/** Position chip: colour (GK amber, D blue, MF green, F red) AND short text, never colour alone. Decorative: the text is read elsewhere. */
export function PosChip({ id, size = 'md' }: { id: number | undefined; size?: 'sm' | 'md' }) {
  const { t } = useI18n();
  const p = id !== undefined ? POS[id] : undefined;
  return (
    <span className={`poschip pos-${p?.cls ?? 'o'} ${size}`} aria-hidden="true" data-pos={id ?? 0}>
      {t(p?.short ?? 'shortO')}
    </span>
  );
}

/** Long name of a position id, for accessible labels. */
export function usePosName(): (id: number | undefined) => string {
  const { t } = useI18n();
  return (id) => t(((id !== undefined ? POS[id]?.long : undefined) ?? 'slotO') as Key);
}

/* ------------------------------ skill meter ------------------------------ */

/** Skill levels seen so far are 1-10 (market filter assumes up to 99, UNVERIFIED): the bar is clamped, the NUMBER is the truth. */
export const SKILL_METER_MAX = 10;
export const meterPercent = (value: number | undefined, max = SKILL_METER_MAX): number => (typeof value === 'number' && value > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0);

export function SkillMeter({ value, max = SKILL_METER_MAX }: { value: number | undefined; max?: number }) {
  return (
    <span className="meter" aria-hidden="true">
      <i style={{ width: `${meterPercent(value, max)}%` }} />
    </span>
  );
}

/* --------------------------------- roles --------------------------------- */

const ROLE_CHIPS: { key: 'captain' | 'freeKicker' | 'penaltyTaker' | 'playMaker'; short: string; label: Key }[] = [
  { key: 'captain', short: 'C', label: 'captain' },
  { key: 'freeKicker', short: 'FK', label: 'roleFreeKicker' },
  { key: 'penaltyTaker', short: 'PK', label: 'rolePenaltyTaker' },
  { key: 'playMaker', short: 'PM', label: 'rolePlayMaker' },
];

function RoleChips({ roles }: { roles: CardPlayer['roles'] }) {
  const { t } = useI18n();
  if (!roles) return null;
  return (
    <>
      {ROLE_CHIPS.filter((r) => roles[r.key]).map((r) => (
        <span key={r.key} className="chip role" role="img" aria-label={t(r.label)}>
          {r.short}
        </span>
      ))}
    </>
  );
}

export const lastNameOf = (p: { name: { fullName: string; lastName?: string } }): string => p.name.lastName || p.name.fullName.split(' ').slice(-1)[0] || p.name.fullName;

/* --------------------------------- card --------------------------------- */

export interface PlayerCardProps {
  player: CardPlayer;
  variant: CardVariant;
  /** Accessible name of the whole button (row: omit to use the content). */
  label?: string;
  onClick?: () => void;
  changed?: boolean;
  pressed?: boolean;
  teamColor?: Rgb;
  /** Key of the generated face when the player id is 0 (transfer id, name...). */
  faceKey?: string | number;
  /** Position shown on the chip (default: the preferred position). */
  posId?: number;
  /** Right-hand slot of a row (price, button...). */
  end?: ReactNode;
  /** Extra line under the stats of a row. */
  extra?: ReactNode;
  /** Extra chips after the name of a row. */
  badges?: ReactNode;
  /** token only: a mark on the token (e.g. "marked"). */
  mark?: ReactNode;
  className?: string;
  /** row: hide shirt number / form / age (e.g. market items that do not have them). */
  compactStats?: boolean;
}

/**
 * THE way a player is drawn, everywhere (squad, tactics strip, pitch, market, bids, opponent, scorers, lineups):
 * avatar (own SVG face), shirt number, name, position chip, skill number + meter, form arrow, age, status chip,
 * special-skill icons and role badges. Variants: row (lists), tile (grids), token (pitch), compact (strip).
 * With `onClick` the card is a button that opens the player sheet; without, a plain block.
 */
export const PlayerCard = memo(function PlayerCard(props: PlayerCardProps) {
  const { player: p, variant, label, onClick, changed, pressed, teamColor, faceKey, posId, end, extra, badges, mark, className, compactStats } = props;
  const { t } = useI18n();
  const pos = posId ?? p.prefPlayPosition?.id ?? p.lineupPosition?.id;
  const skillTxt = typeof p.skill === 'number' ? String(p.skill) : '?';
  const avatar = (size: number) => <PlayerAvatar playerId={p.playerId} name={p.name.fullName} fallbackKey={faceKey} size={size} shirt={teamColor} age={p.age} />;
  const popup = onClick ? ('dialog' as const) : undefined;

  if (variant === 'token') {
    return (
      <button type="button" className={`token${changed ? ' changed' : ''}${className ? ` ${className}` : ''}`} aria-haspopup={popup} aria-label={label} aria-pressed={pressed} onClick={onClick} disabled={!onClick}>
        <span className="tk-face" aria-hidden="true">
          {avatar(30)}
        </span>
        <span className="tk-top" aria-hidden="true">
          <span className="tk-num">{shirtText(p.shirtNumber)}</span>
          <b>{skillTxt}</b>
        </span>
        <span className="tk-icons" aria-hidden="true">
          <SkillBadges ids={p.specialSkills} max={3} size={14} />
        </span>
        <span className="nm" aria-hidden="true">
          {lastNameOf(p)}
        </span>
        {mark}
      </button>
    );
  }

  if (variant === 'compact') {
    return (
      <button type="button" className={`xichip${className ? ` ${className}` : ''}`} aria-haspopup={popup} aria-label={label} aria-pressed={pressed} onClick={onClick} disabled={!onClick}>
        <span className="xi-face" aria-hidden="true">
          {avatar(24)}
        </span>
        <span className="tk-top" aria-hidden="true">
          <span className="tk-num">{shirtText(p.shirtNumber)}</span>
          <b>{skillTxt}</b>
        </span>
        <span aria-hidden="true">
          <SkillBadges ids={p.specialSkills} max={2} size={13} />
        </span>
        <span className="nm" aria-hidden="true">
          {lastNameOf(p)}
        </span>
      </button>
    );
  }

  if (variant === 'tile') {
    const inner = (
      <>
        <span className="pt-face">
          {avatar(56)}
          <PosChip id={pos} size="sm" />
        </span>
        <b className="pt-name">{p.name.fullName}</b>
        <span className="pt-skill" aria-hidden="true">
          <b className="num">{skillTxt}</b>
          <SkillMeter value={p.skill} />
        </span>
        <span className="vh">
          {t('skill')} {skillTxt}
        </span>
        {typeof p.age === 'number' && <span className="muted pt-age">{t('ageYears', { n: p.age })}</span>}
        <SkillBadges ids={p.specialSkills} max={3} size={16} />
      </>
    );
    return onClick ? (
      <button type="button" className={`ptile${changed ? ' changed' : ''}${className ? ` ${className}` : ''}`} aria-haspopup={popup} aria-label={label} onClick={onClick}>
        {inner}
      </button>
    ) : (
      <div className={`ptile${className ? ` ${className}` : ''}`}>{inner}</div>
    );
  }

  // row
  const trend = trendArrow(p.formTrend);
  const showForm = !compactStats && typeof p.form === 'number';
  const body = (
    <>
      <span className="pc-face">
        {avatar(44)}
        <PosChip id={pos} />
      </span>
      <span className="stack pc-main">
        <span className="pc-name">
          <b>{p.name.fullName}</b>
          {changed && <span className="chip warn">{t('changedTag')}</span>}
          <RoleChips roles={p.roles} />
          {p.isOnTransfer && <span className="chip info">{t('onTransfer')}</span>}
          {badges}
        </span>
        <span className="stats">
          {!compactStats && typeof p.shirtNumber === 'number' && (
            <span>
              {t('shirtNo')} <b>{shirtText(p.shirtNumber)}</b>
            </span>
          )}
          {showForm && (
            <span>
              {t('form')}{' '}
              <b>
                {p.form}
                {trend && (
                  <>
                    {' '}
                    <span aria-hidden="true">{trend.glyph}</span>
                    <span className="vh"> {trend.kind === 'up' ? t('trendUp') : trend.kind === 'down' ? t('trendDown') : t('trendFlat')}</span>
                  </>
                )}
              </b>
            </span>
          )}
          {typeof p.age === 'number' && <span>{t('ageYears', { n: p.age })}</span>}
        </span>
        <SkillBadges ids={p.specialSkills} size={18} />
        {p.status && p.status.type !== 10 && p.status.text && <span className="chip warn">{p.status.text}</span>}
        {extra}
      </span>
      <span className="pc-side">
        <span className="pc-skill" aria-hidden="true">
          <b className="num">{skillTxt}</b>
          <SkillMeter value={p.skill} />
        </span>
        <span className="vh">
          {t('skill')} {skillTxt}
        </span>
        {end}
      </span>
    </>
  );
  const cls = `prow pcard${changed ? ' changed' : ''}${className ? ` ${className}` : ''}`;
  return onClick ? (
    <button type="button" className={cls} aria-haspopup={popup} aria-label={label} aria-pressed={pressed} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
});
