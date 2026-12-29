import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type MarketPlayer } from '../api';
import { BidSheet, DEFAULT_FILTER } from './Market';
import { PosChip } from '../components/PlayerCard';
import { EmptyState, Notice, Sheet, errorMessage, useToast } from '../components/ui';
import { fmtDateTime, fmtNumber } from '../domain/format';
import { NOTE_MAX, REMIND_WINDOW_MS, leftParts, msLeft, priceStatus, refreshFromMarket, sortWatch, type WatchItem } from '../domain/watchlist';
import { useI18n } from '../i18n';
import { useAsync, useNow } from '../state/hooks';
import { useSession } from '../state/session';
import { getWatchItems, patchWatch, replaceWatchlist, syncWatchlist, unwatch, useWatchlist } from '../state/watchlist';

const MAX_ROWS = 100;

/** The market page shows at most this many pages when refreshing the prices of the watched auctions (3 x 30 listings). */
const REFRESH_PAGES = 3;

function toMarketPlayer(i: WatchItem): MarketPlayer {
  return {
    transferId: i.transferId,
    playerId: 0,
    name: { fullName: i.name },
    age: i.age ?? 0,
    skill: i.skill ?? 0,
    price: i.price ?? 0,
    deadline: i.deadline,
    specialSkills: [],
    prefPlayPosition: { id: i.pos ?? 0 },
  };
}

function Left({ item, now }: { item: WatchItem; now: number }) {
  const { t } = useI18n();
  const p = leftParts(item, now);
  if (p.unknown) return <span className="chip">{t('y_wlNoDate')}</span>;
  if (p.done) return <span className="chip">{t('y_wlEnded')}</span>;
  const soon = msLeft(item, now) < REMIND_WINDOW_MS;
  const text = p.days > 0 ? t('y_wlLeftDays', { d: p.days, h: p.hours }) : p.hours > 0 ? t('y_wlLeftHours', { h: p.hours, m: p.minutes }) : t('y_wlLeftMinutes', { m: Math.max(1, p.minutes) });
  return (
    <span className={`chip ${soon ? 'warn' : ''}`} data-testid="wl-left">
      {soon && <span aria-hidden="true">⏰ </span>}
      {text}
    </span>
  );
}

function EditSheet({ item, onClose }: { item: WatchItem | null; onClose: () => void }) {
  const { t } = useI18n();
  const [max, setMax] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (item) {
      setMax(item.maxBid !== undefined ? String(item.maxBid) : '');
      setNote(item.note ?? '');
    }
  }, [item]);
  if (!item) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
  const digits = /^\d+$/.test(max.trim()) ? Number(max.trim()) : null;
  const bad = max.trim() !== '' && (digits === null || digits <= 0);
  return (
    <Sheet
      open
      onClose={onClose}
      title={item.name}
      footer={
        <button
          type="button"
          className="btn primary block"
          disabled={bad}
          onClick={() => {
            patchWatch(item.transferId, { maxBid: max.trim() === '' ? null : digits, note });
            onClose();
          }}
        >
          {t('save')}
        </button>
      }
    >
      <div className="field">
        <label htmlFor="wl-max">{t('y_wlMaxLabel')}</label>
        <input id="wl-max" className="input" inputMode="numeric" pattern="[0-9]*" value={max} aria-invalid={bad} aria-describedby="wl-max-help" onChange={(e) => setMax(e.target.value)} />
        <span id="wl-max-help" className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
          {bad ? t('y_wlMaxBad') : t('y_wlMaxHelp')}
        </span>
      </div>
      <div className="field">
        <label htmlFor="wl-note">{t('y_wlNoteLabel')}</label>
        <input id="wl-note" className="input" maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
        <span className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
          {note.length}/{NOTE_MAX}
        </span>
      </div>
    </Sheet>
  );
}

/** Watched auctions: deadline countdown, price now against the owner's ceiling, a bid shortcut into the normal bid sheet. */
export function Watchlist() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const { session } = useSession();
  const watch = useWatchlist();
  const now = useNow(30_000);
  const eco = useAsync(() => api.economy(), [session.activeTeamId]);
  const [bidFor, setBidFor] = useState<WatchItem | null>(null);
  const [editFor, setEditFor] = useState<WatchItem | null>(null);
  const [busy, setBusy] = useState(false);
  const didAuto = useRef(false);

  useEffect(() => {
    void syncWatchlist();
  }, []);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const found: { transferId: number; price: number; deadline: string }[] = [];
      for (let page = 0; page < REFRESH_PAGES; page++) {
        const res = await api.transferList({ ...DEFAULT_FILTER, pageIndex: page });
        found.push(...res.playerList);
        if (!res.hasMore) break;
      }
      replaceWatchlist(refreshFromMarket(getWatchItems(), found)); // the list as it is NOW (it may have changed while the pages loaded)
      toast.show(t('y_wlRefreshed'));
    } catch (e) {
      toast.show(errorMessage(e, t), 'bad');
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // once per visit, when the server copy has been read and there is something to refresh
  useEffect(() => {
    if (watch.synced && watch.items.length > 0 && !didAuto.current) {
      didAuto.current = true;
      void refresh();
    }
  }, [watch.synced, watch.items.length, refresh]);

  const all = sortWatch(watch.items, now);
  const items = all.slice(0, MAX_ROWS); // the list holds up to 200; the screen draws at most 100 rows

  return (
    <>
      <p className="muted">{t('y_wlIntro')}</p>
      {watch.offline && <Notice tone="warn">{t('y_wlOffline')}</Notice>}
      {items.length === 0 ? (
        <EmptyState
          title={t('y_wlEmpty')}
          help={t('y_wlEmptyHelp')}
          action={
            <Link to="/market" className="btn primary">
              {t('openMarket')}
            </Link>
          }
        />
      ) : (
        <>
          <div className="row between">
            <span className="muted">{t('y_wlCount', { n: all.length })}</span>
            <button type="button" className="btn" disabled={busy} onClick={() => void refresh()}>
              {busy ? t('loading') : t('y_wlRefresh')}
            </button>
          </div>
          <ul className="plist wl-list" style={{ listStyle: 'none', margin: 0, padding: 0 }} aria-label={t('y_wlTitle')}>
            {items.map((i) => {
              const st = priceStatus(i);
              const over = st === 'over';
              const ended = msLeft(i, now) <= 0;
              return (
                <li key={i.transferId} className="card wl-item" data-testid={`wl-${i.transferId}`}>
                  <div className="row between wrap">
                    <span className="row">
                      <PosChip id={i.pos} />
                      <b>{i.name}</b>
                    </span>
                    <Left item={i} now={now} />
                  </div>
                  <div className="stats">
                    {i.skill !== undefined && (
                      <span>
                        {t('skill')} <b>{i.skill}</b>
                      </span>
                    )}
                    {i.age !== undefined && <span>{t('ageYears', { n: i.age })}</span>}
                    {i.deadline && <span className="muted">{fmtDateTime(i.deadline, lang)}</span>}
                  </div>
                  <dl className="facts">
                    <dt>{t('y_wlPriceNow')}</dt>
                    <dd data-testid="wl-price">{i.price !== undefined ? fmtNumber(i.price, lang) : '?'}</dd>
                    <dt>{t('y_wlMax')}</dt>
                    <dd data-testid="wl-max">{i.maxBid !== undefined ? fmtNumber(i.maxBid, lang) : '—'}</dd>
                  </dl>
                  {st === 'below' && <span className="chip ok">{t('y_wlBelow')}</span>}
                  {st === 'atMax' && <span className="chip warn">{t('y_wlAtMax')}</span>}
                  {over && <span className="chip bad">{t('y_wlOver')}</span>}
                  {i.note && <p className="muted">{i.note}</p>}
                  <div className="row wrap">
                    <button type="button" className="btn primary" disabled={ended || i.price === undefined} aria-haspopup="dialog" onClick={() => setBidFor(i)} aria-label={`${t('y_wlBid')}: ${i.name}`}>
                      {t('y_wlBid')}
                    </button>
                    <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setEditFor(i)} aria-label={`${t('y_wlEdit')}: ${i.name}`}>
                      {t('y_wlEdit')}
                    </button>
                    <button
                      type="button"
                      className="btn ghost"
                      onClick={() => {
                        unwatch(i.transferId);
                        toast.show(t('y_watchRemoved'));
                      }}
                      aria-label={`${t('y_wlRemove')}: ${i.name}`}
                    >
                      {t('y_wlRemove')}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          {all.length > items.length && <p className="muted">{t('y_wlCut', { n: items.length, total: all.length })}</p>}
        </>
      )}
      <BidSheet
        target={bidFor ? toMarketPlayer(bidFor) : null}
        balance={eco.data?.balance ?? 0}
        open={bidFor !== null}
        onClose={() => setBidFor(null)}
        onDone={() => {
          setBidFor(null);
          eco.reload();
        }}
        onEvaluated={() => eco.reload()}
      />
      <EditSheet item={editFor} onClose={() => setEditFor(null)} />
    </>
  );
}
