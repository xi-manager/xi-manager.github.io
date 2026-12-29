import { Link } from 'react-router-dom';
import type { Player } from '../api';
import { hintOpen, readHint } from '../domain/bets';
import { todayTasks, unfitInXI, xiForm } from '../domain/dashboard';
import { fmtNumber } from '../domain/format';
import { validateLineup } from '../domain/lineup';
import { useI18n } from '../i18n';
import { useWatchDue } from '../state/watchlist';
import { TodayList } from './TodayList';

/**
 * Home card of the season dashboard. Uses ONLY what Home has already loaded (squad, funds) and the local watchlist mirror, so it adds
 * no api call (the request budget guard counts them). The "bet this round" task comes from a light localStorage hint that the bets screen leaves. The heavy parts (table, fixtures, trends, sponsor, youth, bids) are on /season.
 */
export function HomeToday({ players, balance, reserved, teamId }: { players: Player[]; balance: number; reserved?: number; teamId?: number }) {
  const { t, lang } = useI18n();
  const due = useWatchDue();
  const form = xiForm(players);
  const tasks = todayTasks({ lineupIssues: validateLineup(players).length, unfitInXI: unfitInXI(players), watchDue: due.length, betsOpen: hintOpen(readHint(), teamId, Date.now()) });
  return (
    <section className="card" aria-labelledby="ht-h" data-testid="home-today">
      <div className="row between">
        <h2 id="ht-h">{t('y_homeTodayTitle')}</h2>
        <Link to="/season" className="btn ghost">
          {t('y_homeTodayOpen')}
        </Link>
      </div>
      <div className="row wrap">
        <span className="chip">
          {t('balance')}: {fmtNumber(balance, lang)}
        </span>
        {reserved !== undefined && reserved > 0 && (
          <span className="chip">
            {t('reserved')}: {fmtNumber(reserved, lang)}
          </span>
        )}
        {form.avg !== null && <span className="chip">{t('y_seFormAvg', { n: form.avg })}</span>}
      </div>
      <TodayList tasks={tasks} />
    </section>
  );
}
