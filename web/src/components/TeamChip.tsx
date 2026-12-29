import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Rgb } from '../domain/face';
import { useI18n } from '../i18n';
import { Crest } from './ui';

/**
 * Crest + team name: the one way a team is named. Tapping it opens the Opponent/Team screen
 * (not for my own team: `mine`, nor when `plain`). The crest uses the team's kit colour when known.
 */
export function TeamChip({ id, name, size = 24, color, mine, plain, suffix, className }: { id: number; name: string; size?: number; color?: Rgb; mine?: boolean; plain?: boolean; suffix?: ReactNode; className?: string }) {
  const { t } = useI18n();
  const inner = (
    <>
      <Crest id={id} name={name} size={size} color={color} />
      <span className="tc-name">{name}</span>
      {suffix}
    </>
  );
  if (mine || plain) {
    return (
      <span className={`team-cell teamchip${className ? ` ${className}` : ''}`}>
        {inner}
        {mine && <span className="vh">{t('myTeam')}</span>}
      </span>
    );
  }
  return (
    <Link to={`/opponent/${id}`} className={`team-cell team-link teamchip${className ? ` ${className}` : ''}`} aria-label={t('openOpponent', { name })}>
      {inner}
    </Link>
  );
}
