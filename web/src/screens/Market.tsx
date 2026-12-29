import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { api, type MarketFilter, type MarketPlayer, type Player } from '../api';
import { parseBidsModel, type PendingBid } from '../domain/bids';
import { fmtDateTime, fmtNumber } from '../domain/format';
import { MIN_SQUAD } from '../domain/lineup';
import { filterFromSearch } from '../domain/marketLink';
import { clampPrice, isLocked, sellRange, sellability } from '../domain/profile';
import { EvaluatePanel } from '../components/EvaluatePanel';
import { PlayerCard, usePosName } from '../components/PlayerCard';
import { PlayerSheet } from '../components/PlayerSheet';
import { SkillBadges, SkillLegend } from '../components/SkillIcon';
import { WatchStar, WatchToggle } from '../components/WatchStar';
import { itemFromMarket, refreshFromMarket } from '../domain/watchlist';
import { replaceWatchlist, syncWatchlist, useWatchlist } from '../state/watchlist';
import { useI18n, type Key } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';
import { EmptyState, ErrorState, Notice, Segmented, Sheet, Skeleton, errorMessage, useToast } from '../components/ui';

type Tab = 'buy' | 'sell';

/** Cards drawn per step; "Load more" shows 30 more (and fetches the next server page when the loaded ones are used up). */
export const PAGE_SIZE = 30;

/** Assumed "no limit" defaults (UNVERIFIED upstream; see SPEC §8). `orderBy`: 1 default, 2 skill, 3 price. */
export const DEFAULT_FILTER: MarketFilter = {
  noSpecialSkills: false,
  minAge: 15,
  maxAge: 50,
  minSkill: 0,
  maxSkill: 99,
  minPrice: 0,
  maxPrice: 2_000_000_000,
  orderBy: 1,
  orderByDescending: false,
  specialSkills: [0],
  pageIndex: 0,
  position: { id: 0 },
};

const POS_LONG: Record<number, Key> = { 1: 'slotGK', 2: 'slotD', 3: 'slotMF', 4: 'slotF' };

/** One market item. Memoised: the list has 1 700+ items and must not re-render when only the sheet state changes. */
const MarketRow = memo(function MarketRow({ p, onPick }: { p: MarketPlayer; onPick: (p: MarketPlayer) => void }) {
  const { t, lang } = useI18n();
  const posName = usePosName();
  return (
    <div className="watchwrap">
      <PlayerCard
        variant="row"
        className="mcard"
        player={p}
        compactStats
        faceKey={p.transferId}
        label={`${p.name.fullName}, ${posName(p.prefPlayPosition.id)}, ${t('skill')} ${p.skill}, ${t('price')} ${fmtNumber(p.price, lang)}`}
        onClick={() => onPick(p)}
        end={<span className="price">{fmtNumber(p.price, lang)}</span>}
      />
      <WatchStar item={itemFromMarket(p)} />
    </div>
  );
});

const digits = (s: string): number | null => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : null);

/** One line of "my pending bids" / "my players for sale". Deadlines are shown in the device's local time. */
const POS_BY_SHORT: Record<string, number> = { GK: 1, D: 2, MF: 3, F: 4 };

function BidRow({ b }: { b: PendingBid }) {
  const { t, lang } = useI18n();
  const shown = b.price ?? b.amount;
  return (
    <li className="bidrow">
      <PlayerCard
        variant="row"
        compactStats
        player={{ playerId: 0, name: { fullName: b.name }, age: b.age, skill: b.skill, specialSkills: [], prefPlayPosition: b.position && POS_BY_SHORT[b.position] ? { id: POS_BY_SHORT[b.position] } : undefined }}
        faceKey={b.transferId ?? b.name}
        extra={
          b.deadline ? (
            <span className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
              {t('deadline')}: {fmtDateTime(b.deadline, lang)}
            </span>
          ) : undefined
        }
        end={
          <span className="price">
            {shown !== undefined ? fmtNumber(shown, lang) : ''}
            {b.bidLimit !== undefined && b.bidLimit > 0 && b.bidLimit !== shown && (
              <small>
                {t('bidLimit')} {fmtNumber(b.bidLimit, lang)}
              </small>
            )}
          </span>
        }
      />
    </li>
  );
}

export function Market() {
  const { t, lang } = useI18n();
  const { session } = useSession();
  const [tab, setTab] = useState<Tab>('buy');
  const eco = useAsync(() => api.economy(), [session.activeTeamId]);
  const bids = useAsync(() => api.bids(), [session.activeTeamId]);
  const model = useMemo(() => parseBidsModel(bids.data), [bids.data]);
  const pending = model.bids;
  // the watchlist is read from the server once per visit of the market (Home and the bell only use the local mirror)
  useEffect(() => {
    void syncWatchlist();
  }, []);
  // /market#bids (from the "Mais" hub): jump to the pending bids once they are loaded
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#bids' && bids.data !== undefined) document.getElementById('bids')?.scrollIntoView?.({ block: 'start' });
  }, [bids.data]);

  return (
    <>
      <section className="card">
        <div className="row between">
          <span className="muted">{t('balance')}</span>
          <b style={{ fontSize: 'var(--fs-lg)' }}>{eco.data ? fmtNumber(eco.data.balance, lang) : '…'}</b>
        </div>
        <div className="row between">
          <span className="muted">{t('reserved')}</span>
          <b>{eco.data ? fmtNumber(eco.data.bids, lang) : '…'}</b>
        </div>
      </section>

      <Segmented<Tab>
        legend={t('marketTitle')}
        hideLegend
        value={tab}
        onChange={setTab}
        options={[
          { value: 'buy', label: t('buy') },
          { value: 'sell', label: t('sell') },
        ]}
      />

      <div className="row">
        <SkillLegend />
      </div>

      {tab === 'buy' ? (
        <Buy
          balance={eco.data?.balance ?? 0}
          onBid={() => {
            eco.reload();
            bids.reload();
          }}
          onEvaluated={() => eco.reload()}
        />
      ) : (
        <Sell forSale={bids.data !== undefined ? model.forSale : null} onListed={() => bids.reload()} />
      )}

      <section className="card" id="bids" aria-labelledby="bids-h">
        <div className="row between">
          <h2 id="bids-h">{t('bidsTitle')}</h2>
          <button type="button" className="btn ghost" onClick={() => bids.reload()}>
            {t('refresh')}
          </button>
        </div>
        {bids.loading && !bids.data ? (
          <Skeleton rows={1} />
        ) : bids.error ? (
          <ErrorState error={bids.error} onRetry={bids.reload} />
        ) : pending.length > 0 ? (
          <>
            <ul className="plist" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {pending.map((b, i) => (
                <BidRow key={`${b.transferId ?? i}`} b={b} />
              ))}
            </ul>
            <Notice>{t('bidsServerNote')}</Notice>
          </>
        ) : eco.data && eco.data.bids > 0 ? (
          <>
            <Notice tone="warn">{t('bidsUnparsed', { n: fmtNumber(eco.data.bids, lang) })}</Notice>
            <Notice>{t('bidsServerNote')}</Notice>
          </>
        ) : (
          <p className="muted">{t('noBids')}</p>
        )}
      </section>
    </>
  );
}

/* ------------------------------ Buy ------------------------------ */

function Buy({ balance, onBid, onEvaluated }: { balance: number; onBid: () => void; onEvaluated?: () => void }) {
  const { t, lang } = useI18n();
  const { session } = useSession();
  // /market?pos=2&skill=6 (from the opponent screen) pre-selects the position and the minimum skill
  const [initial] = useState<MarketFilter>(() => filterFromSearch(typeof window !== 'undefined' ? window.location.search : '', DEFAULT_FILTER));
  const [filter, setFilter] = useState<MarketFilter>(initial);
  const presetActive = JSON.stringify(initial) !== JSON.stringify(DEFAULT_FILTER) && JSON.stringify(initial) === JSON.stringify(filter);
  const [sheet, setSheet] = useState(false);
  const [extra, setExtra] = useState<MarketPlayer[]>([]);
  const [page, setPage] = useState(0);
  const [moreBusy, setMoreBusy] = useState(false);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [target, setTarget] = useState<MarketPlayer | null>(null);
  const pick = useCallback((p: MarketPlayer) => setTarget(p), []);
  const key = JSON.stringify(filter);
  const q = useAsync(() => api.transferList({ ...filter, pageIndex: 0 }), [key, session.activeTeamId]);

  useEffect(() => {
    setExtra([]);
    setPage(0);
    setShown(PAGE_SIZE);
  }, [key]);

  const list = [...(q.data?.playerList ?? []), ...extra];
  const watch = useWatchlist();
  // watched auctions that show up in the loaded pages get today's price and deadline
  useEffect(() => {
    if (q.data) replaceWatchlist(refreshFromMarket(watch.items, list));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data, extra.length]);
  const activeCount = (Object.keys(DEFAULT_FILTER) as (keyof MarketFilter)[]).filter((k) => k !== 'pageIndex' && JSON.stringify(filter[k]) !== JSON.stringify(DEFAULT_FILTER[k])).length;

  async function more() {
    // first show what is already loaded; only then ask the server for the next page
    if (shown < list.length) {
      setShown(shown + PAGE_SIZE);
      return;
    }
    setMoreBusy(true);
    try {
      const next = await api.transferList({ ...filter, pageIndex: page + 1 });
      setExtra((e) => [...e, ...next.playerList]);
      setPage(page + 1);
      setShown(shown + PAGE_SIZE);
    } finally {
      setMoreBusy(false);
    }
  }
  const canMore = shown < list.length || !!q.data?.hasMore;

  return (
    <>
      <div className="row sticky-filters">
        <div className="grow">
          <Segmented<number>
            legend={t('position')}
            hideLegend
            value={filter.position.id}
            onChange={(id) => setFilter({ ...filter, position: { id } })}
            options={[
              { value: 0, label: t('anyPosition') },
              { value: 1, label: t('shortGK') },
              { value: 2, label: t('shortD') },
              { value: 3, label: t('shortMF') },
              { value: 4, label: t('shortF') },
            ]}
          />
        </div>
        <button type="button" className="btn" onClick={() => setSheet(true)}>
          {t('filters')}
          {activeCount > 0 ? ` (${activeCount})` : ''}
        </button>
      </div>

      {presetActive && <Notice>{t('marketPreset')}</Notice>}
      {q.data && q.data.open === false && <Notice tone="warn">{t('windowClosed')}</Notice>}
      {q.data?.status && (
        <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
          {t('windowStatus')}: {q.data.status}
        </p>
      )}

      {q.loading && !q.data ? (
        <Skeleton rows={4} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.reload} />
      ) : list.length === 0 ? (
        <EmptyState title={t('noMarketResults')} action={<button type="button" className="btn" onClick={() => setFilter(DEFAULT_FILTER)}>{t('reset')}</button>} />
      ) : (
        <>
          <p className="muted">{t('results', { n: q.data?.count ?? list.length })}</p>
          <div className="plist">
            {list.slice(0, shown).map((p) => (
              <MarketRow key={p.transferId} p={p} onPick={pick} />
            ))}
          </div>
          {canMore && (
            <button type="button" className="btn block" onClick={() => void more()} disabled={moreBusy}>
              {moreBusy ? t('loading') : t('loadMore')}
            </button>
          )}
        </>
      )}

      <FilterSheet open={sheet} onClose={() => setSheet(false)} filter={filter} onApply={(f) => { setFilter(f); setSheet(false); }} />
      <BidSheet target={target} balance={balance} open={target !== null} onClose={() => setTarget(null)} onDone={() => { setTarget(null); onBid(); }} onEvaluated={onEvaluated} />
    </>
  );
}

function FilterSheet({ open, onClose, filter, onApply }: { open: boolean; onClose: () => void; filter: MarketFilter; onApply: (f: MarketFilter) => void }) {
  const { t } = useI18n();
  const [f, setF] = useState<Record<string, string>>({});
  const [order, setOrder] = useState(filter.orderBy);
  const [desc, setDesc] = useState(filter.orderByDescending);
  useEffect(() => {
    if (!open) return;
    const show = (v: number, d: number) => (v === d ? '' : String(v));
    setF({
      minAge: show(filter.minAge, DEFAULT_FILTER.minAge),
      maxAge: show(filter.maxAge, DEFAULT_FILTER.maxAge),
      minSkill: show(filter.minSkill, DEFAULT_FILTER.minSkill),
      maxSkill: show(filter.maxSkill, DEFAULT_FILTER.maxSkill),
      minPrice: show(filter.minPrice, DEFAULT_FILTER.minPrice),
      maxPrice: show(filter.maxPrice, DEFAULT_FILTER.maxPrice),
    });
    setOrder(filter.orderBy);
    setDesc(filter.orderByDescending);
  }, [open, filter]);

  const field = (name: string, label: string) => (
    <div className="field">
      <label htmlFor={`f-${name}`}>{label}</label>
      <input id={`f-${name}`} className="input" inputMode="numeric" pattern="[0-9]*" value={f[name] ?? ''} onChange={(e) => setF({ ...f, [name]: e.target.value })} />
    </div>
  );
  const pick = (name: keyof typeof DEFAULT_FILTER & string, fallback: number): number => digits(f[name] ?? '') ?? fallback;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('filters')}
      footer={
        <div className="row">
          <button
            type="button"
            className="btn primary grow"
            onClick={() =>
              onApply({
                ...filter,
                minAge: pick('minAge', DEFAULT_FILTER.minAge),
                maxAge: pick('maxAge', DEFAULT_FILTER.maxAge),
                minSkill: pick('minSkill', DEFAULT_FILTER.minSkill),
                maxSkill: pick('maxSkill', DEFAULT_FILTER.maxSkill),
                minPrice: pick('minPrice', DEFAULT_FILTER.minPrice),
                maxPrice: pick('maxPrice', DEFAULT_FILTER.maxPrice),
                orderBy: order,
                orderByDescending: desc,
                pageIndex: 0,
              })
            }
          >
            {t('apply')}
          </button>
          <button type="button" className="btn" onClick={() => onApply({ ...DEFAULT_FILTER, position: filter.position })}>
            {t('reset')}
          </button>
        </div>
      }
    >
      <div className="range">
        {field('minAge', `${t('ageRange')} · ${t('min')}`)}
        {field('maxAge', `${t('ageRange')} · ${t('max')}`)}
        {field('minSkill', `${t('skillRange')} · ${t('min')}`)}
        {field('maxSkill', `${t('skillRange')} · ${t('max')}`)}
        {field('minPrice', `${t('priceRange')} · ${t('min')}`)}
        {field('maxPrice', `${t('priceRange')} · ${t('max')}`)}
      </div>
      <Segmented<number>
        legend={t('orderBy')}
        value={order}
        onChange={setOrder}
        options={[
          { value: 1, label: t('orderDefault') },
          { value: 2, label: t('orderSkill') },
          { value: 3, label: t('orderPrice') },
        ]}
      />
      <label className="row" style={{ minHeight: 48 }}>
        <input type="checkbox" checked={desc} onChange={(e) => setDesc(e.target.checked)} style={{ width: 24, height: 24 }} />
        {t('descending')}
      </label>
    </Sheet>
  );
}

/** Quick amounts: the asking price and +5 / +10 / +25 %, rounded up to 100, without duplicates. */
export function quickAmounts(price: number): { value: number; pct: number }[] {
  const out: { value: number; pct: number }[] = [{ value: price, pct: 0 }];
  for (const pct of [5, 10, 25]) {
    const value = Math.ceil((price * (100 + pct)) / 100 / 100) * 100;
    if (!out.some((o) => o.value === value)) out.push({ value, pct });
  }
  return out;
}

export function BidSheet({ target, balance, open, onClose, onDone, onEvaluated }: { target: MarketPlayer | null; balance: number; open: boolean; onClose: () => void; onDone: () => void; onEvaluated?: () => void }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (target) setAmount(String(target.price)); // defaults to the asking price
    setErr(null);
  }, [target]);
  if (!target) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;

  const value = digits(amount);
  const min = target.price;
  const valid = value !== null && value >= min;
  const after = balance - (value ?? 0);
  const insufficient = value !== null && after < 0;

  async function submit() {
    if (!target || value === null) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await api.placeBid(target.transferId, value);
      if (res.success) {
        toast.show(t('bidSent'));
        onDone();
      } else {
        const msg = res.errorMessage ?? t('errorGeneric'); // verbatim
        setErr(msg); // inline: a modal sheet sits above the toast layer
        toast.show(msg, 'bad');
      }
    } catch (e) {
      const msg = errorMessage(e, t);
      setErr(msg);
      toast.show(msg, 'bad');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={target.name.fullName}
      footer={
        <>
          {err && (
            <Notice tone="bad">
              <span>{err}</span>
            </Notice>
          )}
          <button type="button" className="btn primary block" disabled={!valid || insufficient || busy} onClick={() => void submit()}>
            {busy ? t('r16_bidding') : `${t('placeBid')}${value !== null ? ` · ${fmtNumber(value, lang)}` : ''}`}
          </button>
        </>
      }
    >
      <div className="stats">
        <span className="chip">{t(POS_LONG[target.prefPlayPosition.id] ?? 'slotO')}</span>
        <span>
          {t('skill')} <b>{target.skill}</b>
        </span>
        <span>{t('ageYears', { n: target.age })}</span>
        <SkillBadges ids={target.specialSkills} size={20} />
      </div>
      <EvaluatePanel transferId={target.transferId} price={target.price} funds={balance} onSpent={onEvaluated} />
      <div className="row">
        <WatchToggle item={itemFromMarket(target)} />
      </div>
      <div className="row between">
        <span className="muted">{t('price')}</span>
        <b>{fmtNumber(target.price, lang)}</b>
      </div>
      <div className="row between">
        <span className="muted">{t('deadline')}</span>
        <b>{fmtDateTime(target.deadline, lang)}</b>
      </div>
      <div className="field">
        <label htmlFor="bid">{t('bidAmount')}</label>
        <input
          id="bid"
          className="input"
          inputMode="numeric"
          pattern="[0-9]*"
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
            setErr(null);
          }}
          aria-describedby="bid-help"
        />
        <span id="bid-help" className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
          {t('bidMin', { n: fmtNumber(min, lang) })}
        </span>
      </div>
      <div className="field" role="group" aria-labelledby="qa-l">
        <span id="qa-l" className="lbl">
          {t('quickBid')}
        </span>
        <div className="quick">
          {quickAmounts(target.price).map((o) => (
            <button
              key={o.value}
              type="button"
              className="btn"
              aria-pressed={value === o.value}
              onClick={() => {
                setAmount(String(o.value));
                setErr(null);
              }}
            >
              {o.pct === 0 ? `${t('askingPrice')} · ` : `+${o.pct}% · `}
              {fmtNumber(o.value, lang)}
            </button>
          ))}
        </div>
      </div>
      <div className="row between">
        <span className="muted">{t('fundsAvailable', { n: fmtNumber(balance, lang) })}</span>
        <b className={insufficient ? 'chip bad' : ''}>{t('fundsAfter', { n: fmtNumber(after, lang) })}</b>
      </div>
      {insufficient && <Notice tone="bad">{t('insufficientFunds')}</Notice>}
      <Notice tone="warn">{t('bidWarn')}</Notice>
    </Sheet>
  );
}

/* ------------------------------ Sell ------------------------------ */

function Sell({ forSale, onListed }: { forSale: PendingBid[] | null; onListed: () => void }) {
  const { t } = useI18n();
  const { session } = useSession();
  const q = useAsync(() => api.squad(), [session.activeTeamId]);
  const [target, setTarget] = useState<Player | null>(null);
  const [look, setLook] = useState<number | null>(null); // player whose details are open (read only)

  if (q.loading && !q.data) return <Skeleton rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  const players = q.data?.playerList ?? [];
  if (players.length === 0) return <EmptyState title={t('emptySquad')} />;
  const low = players.length <= MIN_SQUAD;

  return (
    <>
      <section className="card" aria-labelledby="sale-h">
        <h2 id="sale-h">{t('forSaleTitle')}</h2>
        {forSale === null ? (
          <Skeleton rows={1} />
        ) : forSale.length > 0 ? (
          <ul className="plist" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {forSale.map((b, i) => (
              <BidRow key={`${b.transferId ?? i}`} b={b} />
            ))}
          </ul>
        ) : (
          <p className="muted">{t('noForSale')}</p>
        )}
      </section>
      <p className="muted">{t('squadSize', { n: players.length })}</p>
      {low && <Notice tone="warn">{t('sellWarn13', { n: players.length })}</Notice>}
      <div className="plist">
        {[...players]
          .sort((a, b) => b.skill - a.skill)
          .map((p) => (
            <PlayerCard
              key={p.playerId}
              variant="row"
              className="mcard"
              player={{ ...p, isOnTransfer: false }}
              end={
                <span className="stack end-actions">
                  <button type="button" className="btn ghost" aria-haspopup="dialog" onClick={() => setLook(p.playerId)} aria-label={`${t('details')}: ${p.name.fullName}`}>
                    {t('details')}
                  </button>
                  {p.isOnTransfer ? (
                    <span className="chip info">{t('listedAlready')}</span>
                  ) : (
                    <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setTarget(p)} aria-label={`${t('listForSale')}: ${p.name.fullName}`}>
                      {t('listForSale')}
                    </button>
                  )}
                </span>
              }
            />
          ))}
      </div>
      <PlayerSheet player={players.find((p) => p.playerId === look) ?? null} players={players} open={look !== null} onClose={() => setLook(null)} />
      <SellSheet
        player={target}
        squadSize={players.length}
        open={target !== null}
        onClose={() => setTarget(null)}
        onDone={() => {
          setTarget(null);
          q.reload();
          onListed();
        }}
      />
    </>
  );
}

function SellSheet({ player, squadSize, open, onClose, onDone }: { player: Player | null; squadSize: number; open: boolean; onClose: () => void; onDone: () => void }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [refused, setRefused] = useState(false); // the server answered success:false (vs. a network/HTTP failure)
  // The profile tells whether the game lets this player be sold now (transferStatus) and the allowed price range.
  const prof = useAsync(async () => (player ? api.playerProfile(player.playerId) : null), [player?.playerId]);
  const profile = prof.data && !isLocked(prof.data) ? prof.data : null;
  const sale = profile ? sellability(profile) : null;
  const range = profile ? sellRange(profile) : null;
  const checking = prof.loading && !prof.data;
  useEffect(() => {
    if (player) setAmount('');
    setErr(null);
    setRefused(false);
  }, [player]);
  // default price: inside the allowed range (the player's value when possible); never overwrites what the owner typed
  useEffect(() => {
    const def = range?.defaultPrice;
    if (profile && sale?.ok && def !== null && def !== undefined) setAmount((a) => (a === '' ? String(def) : a));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prof.data]);
  if (!player) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
  const value = digits(amount);
  const eff = value !== null && range ? clampPrice(value, range) : value; // what is sent: the typed price clamped into min..max
  const outside = value !== null && eff !== value;
  const valid = eff !== null && eff > 0;
  const blocked = sale !== null && !sale.ok;
  const kick = profile?.kickableStatus;

  async function submit() {
    if (!player || eff === null || blocked) return;
    setBusy(true);
    setErr(null);
    setRefused(false);
    try {
      const res = await api.sellPlayer(player.playerId, eff);
      if (res.success) {
        toast.show(t('sellSent'));
        onDone();
      } else {
        const msg = res.errorMessage ?? t('errorGeneric'); // verbatim, e.g. the 13-player rule
        setErr(msg); // inline: a modal sheet sits above the toast layer
        setRefused(true);
        toast.show(msg, 'bad');
      }
    } catch (e) {
      const msg = errorMessage(e, t);
      setErr(msg);
      toast.show(msg, 'bad');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`${t('sellTitle')}: ${player.name.fullName}`}
      footer={
        <>
          {err && (
            <Notice tone="bad">
              <span className="stack">
                <span>{err}</span>
                {refused && <span className="muted">{t('sellRefusedHint')}</span>}
              </span>
            </Notice>
          )}
          <button type="button" className="btn primary block" disabled={!valid || busy || blocked || checking} onClick={() => void submit()}>
            {busy ? t('r16_listing') : t('listForSale')}
          </button>
          {blocked && <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>{t('sellDisabledWhy')}</p>}
          {checking && <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>{t('sellChecking')}</p>}
        </>
      }
    >
      <div className="stats">
        <span>
          {t('skill')} <b>{player.skill}</b>
        </span>
        <span>{t('ageYears', { n: player.age })}</span>
        <SkillBadges ids={player.specialSkills} size={18} />
        {profile && typeof profile.value === 'number' && (
          <span>
            {t('sellValue', { n: fmtNumber(profile.value, lang) })}
          </span>
        )}
      </div>
      {squadSize <= MIN_SQUAD && <Notice tone="warn">{t('sellWarn13', { n: squadSize })}</Notice>}
      {checking && <Skeleton rows={1} />}
      {prof.error && !prof.data && <Notice tone="warn">{t('sellProfileFailed')}</Notice>}
      {blocked && (
        <Notice tone="warn">
          <span className="stack">
            <b>{t('transferBlocked')}</b>
            {sale?.message && <span>{sale.message}</span>}
          </span>
        </Notice>
      )}
      {range && !blocked && (range.min !== null || range.max !== null) && (
        <p className="muted" data-testid="sell-range">
          {t('sellRange', { min: range.min !== null ? fmtNumber(range.min, lang) : '?', max: range.max !== null ? fmtNumber(range.max, lang) : '?' })}
        </p>
      )}
      {range?.invalid && !blocked && <Notice tone="warn">{t('sellRangeInvalid')}</Notice>}
      <div className="field">
        <label htmlFor="sell">{t('sellAmount')}</label>
        <input
          id="sell"
          className="input"
          inputMode="numeric"
          pattern="[0-9]*"
          value={amount}
          disabled={blocked}
          onChange={(e) => {
            setAmount(e.target.value);
            setErr(null);
            setRefused(false);
          }}
          onBlur={() => {
            if (outside && eff !== null) setAmount(String(eff)); // clamp into the allowed range
          }}
        />
        {amount !== '' && !valid && <span className="chip bad">{t('sellNeedsAmount')}</span>}
        {outside && eff !== null && <span className="chip warn">{t('sellClamped', { v: fmtNumber(eff, lang) })}</span>}
      </div>
      {kick && <p className="muted">{kick.success ? t('kickableYes') : t('kickableInfo', { msg: kick.errorMessage ?? kick.infoMessage ?? '' })}</p>}
    </Sheet>
  );
}
