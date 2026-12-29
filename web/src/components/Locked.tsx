import { useI18n } from '../i18n';
import type { RequiredStaff } from '../api';
import { staffTitle } from '../domain/profile';
import { Icon } from './ui';

/**
 * Calm card for staff-gated data ({requiredStaff:{...}}): "Requires hiring <title> (not available in XI Manager)".
 * Never an error: hiring staff costs X-Coins and the app does not do purchases.
 */
export function LockedCard({ what, staff }: { what: string; staff?: RequiredStaff }) {
  const { t, lang } = useI18n();
  return (
    <div className="notice locked" role="note" data-testid="locked-card">
      <Icon name="lock" className="lock-icon" />
      <span className="stack">
        <b>{what}</b>
        <span className="muted">{t('lockedStaff', { title: staffTitle(staff, lang) })}</span>
      </span>
    </div>
  );
}
