import { Link } from 'react-router-dom';
import { api } from '../api';
import { fmtDateTime } from '../domain/format';
import { collectState, parseSponsor } from '../domain/sponsor';
import { parseSubs } from '../domain/subs';
import { useI18n } from '../i18n';
import { useAsync, useNow } from '../state/hooks';

/** Home widget: planned substitutions of the next game and the next sponsor collection. Each part hides itself when its call fails. */
export function HomeSeason({ gameId, teamId }: { gameId: number | null; teamId: number }) {
  const { t, lang } = useI18n();
  const now = useNow(60_000);
  const subs = useAsync<number | null>(async () => {
    if (gameId === null) return null;
    const m = parseSubs(await api.substitutions(gameId).catch(() => null));
    return m ? m.subs.length : null;
  }, [gameId, teamId]);
  const sponsor = useAsync(async () => parseSponsor(await api.checkSponsorActivity().catch(() => null)), [teamId]);
  const info = sponsor.data;
  const state = info ? collectState(info, now) : 'unknown';
  const showSubs = subs.data !== undefined && subs.data !== null;
  const showSponsor = !!info && state !== 'unknown';
  if (!showSubs && !showSponsor) return null;
  return (
    <section className="card" aria-labelledby="hs-h" data-testid="home-season">
      <h2 id="hs-h">{t('homeSeasonTitle')}</h2>
      {showSubs && (
        <div className="row between">
          <span>{subs.data === 0 ? t('homeSubsNone') : t('homeSubsCount', { n: subs.data as number })}</span>
          <Link to="/squad/subs" className="btn ghost">
            {t('homeSubsOpen')}
          </Link>
        </div>
      )}
      {showSponsor && info && (
        <div className="row between">
          <span>{state === 'waiting' ? t('homeSponsorNext', { date: fmtDateTime(info.nextDate, lang) }) : t('homeSponsorPassed')}</span>
          <Link to="/office/sponsor" className="btn ghost">
            {t('homeSponsorOpen')}
          </Link>
        </div>
      )}
    </section>
  );
}
