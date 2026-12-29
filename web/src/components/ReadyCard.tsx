import { Link } from 'react-router-dom';
import { api, type Player } from '../api';
import { validateLineup } from '../domain/lineup';
import { wasOpponentSeen } from '../domain/opponentSeen';
import { ROUTE, allReady, missing, readiness, unknown, type ReadyItem } from '../domain/readiness';
import { parseSubs } from '../domain/subs';
import { useI18n } from '../i18n';
import { useAsync } from '../state/hooks';
import { Skeleton } from './ui';

/**
 * "Ready for the match?": the next game in four lines (valid XI, tactics, planned substitutions, opponent looked at).
 * Every line is a link to the screen where it is fixed. Uses what Home already loaded, plus ONE read of the planned substitutions.
 */
export function ReadyCard({ gameId, opponentId, players, tacticsDefault }: { gameId: number; opponentId: number; players: Player[]; tacticsDefault: boolean | null }) {
  const { t } = useI18n();
  const subs = useAsync<number | null>(async () => {
    try {
      const m = parseSubs(await api.substitutions(gameId));
      return m ? m.subs.length : null;
    } catch {
      return null;
    }
  }, [gameId]);
  const items = readiness({ lineupIssues: validateLineup(players).length, tacticsDefault, subsPlanned: subs.data ?? null, opponentSeen: wasOpponentSeen(opponentId) });
  const text = (it: ReadyItem): string => {
    if (it.ok === null) return t('rd_loading');
    switch (it.id) {
      case 'lineup':
        return it.ok ? t('rd_lineupOk') : t('rd_lineupBad');
      case 'tactics':
        return it.ok ? t('rd_tacticsOk') : t('rd_tacticsBad');
      case 'subs':
        return it.ok ? (subs.data === 1 ? t('rd_subsOne') : t('rd_subsOk', { n: subs.data ?? 0 })) : t('rd_subsBad');
      default:
        return it.ok ? t('rd_oppOk') : t('rd_oppBad');
    }
  };
  const to = (it: ReadyItem): string => (it.id === 'opponent' ? `/opponent/${opponentId}` : ROUTE[it.id]);
  const n = missing(items);
  return (
    <section className="ready" aria-labelledby="rd-h" data-testid="ready-card">
      <div className="row between">
        <h3 id="rd-h">{t('rd_title')}</h3>
        {subs.loading && !subs.data && unknown(items) > 0 ? <Skeleton rows={1} /> : allReady(items) ? <span className="chip ok">{t('rd_allReady')}</span> : <span className="chip warn">{t(n === 1 ? 'rd_missing' : 'rd_missingMany', { n })}</span>}
      </div>
      <ul className="readylist">
        {items.map((it) => (
          <li key={it.id}>
            <Link to={to(it)} className="readyrow" data-ok={String(it.ok)}>
              <span className="readymark" aria-hidden="true">
                {it.ok === true ? '✓' : it.ok === false ? '!' : '…'}
              </span>
              <span className="readytext">{text(it)}</span>
              <span className="muted readygo">{it.ok === true ? t('rd_view') : t('rd_fix')} ›</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
