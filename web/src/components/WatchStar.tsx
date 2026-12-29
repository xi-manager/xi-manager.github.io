import { isWatched, type WatchItem } from '../domain/watchlist';
import { useI18n } from '../i18n';
import { toggleWatched, useWatchlist } from '../state/watchlist';
import { useToast } from './ui';

/** Toggles one market listing in the watchlist. */
function useToggle(item: WatchItem) {
  const { t } = useI18n();
  const toast = useToast();
  const { items } = useWatchlist();
  const watched = isWatched(items, item.transferId);
  const toggle = () => {
    const r = toggleWatched(item);
    if (r.full) toast.show(t('y_watchFull'), 'bad');
    else toast.show(r.watched ? t('y_watchAdded') : t('y_watchRemoved'));
  };
  return { watched, toggle };
}

/**
 * The star on a market card: 48 px target, `aria-pressed`, the label does NOT repeat the player name (the card next to it already says it);
 * the name is the description (aria-description), read after the label.
 */
export function WatchStar({ item }: { item: WatchItem }) {
  const { t } = useI18n();
  const { watched, toggle } = useToggle(item);
  // the player is the DESCRIPTION (aria-description: no extra text node next to the card, so the name is not found twice on the page)
  const description = { 'aria-description': item.name };
  return (
    <button type="button" className="watchstar" aria-pressed={watched} aria-label={t('y_watchLabel')} {...description} onClick={toggle}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" fill={watched ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

/** Text version for the bid sheet. */
export function WatchToggle({ item }: { item: WatchItem }) {
  const { t } = useI18n();
  const { watched, toggle } = useToggle(item);
  return (
    <button type="button" className="btn" aria-pressed={watched} onClick={toggle}>
      <span aria-hidden="true">{watched ? '★' : '☆'}</span> {t('y_watchLabel')}
    </button>
  );
}
