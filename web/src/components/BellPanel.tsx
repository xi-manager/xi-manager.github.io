import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Game } from '../api';
import { NOTIFICATION_GROUPS, READ_NOTIFICATIONS_VERIFIED, groupFeed, parseLog, readNotificationsBody, type NotificationGroup } from '../domain/feed';
import { fmtDate, fmtDateTime } from '../domain/format';
import { leftParts, type WatchItem } from '../domain/watchlist';
import { useI18n, type Key } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';
import { FeedText } from './FeedText';
import { EmptyState, ErrorState, Icon, Notice, Segmented, Skeleton, Switch, errorMessage, useToast } from './ui';

const GROUP_KEY: Record<NotificationGroup, Key> = { 500: 'nfGroup500', 700: 'nfGroup700', 310: 'nfGroup310', 1400: 'nfGroup1400' };

function GroupList({ group, count, onChanged, onlyUnread }: { group: NotificationGroup; count: number; onChanged: () => void; onlyUnread: boolean }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  // a sheet is a modal dialog above the toast: the game's answer must be shown INSIDE it
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const q = useAsync<unknown>(() => api.teamLog(group), [group, session.activeTeamId]);
  if (q.loading && !q.data) return <Skeleton rows={2} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  const entries = parseLog(q.data);
  if (!entries) return <Notice>{t('dataNotShown', { what: t(GROUP_KEY[group]) })}</Notice>;
  if (entries.length === 0) return <EmptyState title={t('nfEmpty')} />;
  const shown = onlyUnread ? entries.filter((e) => !e.read) : entries;
  const days = groupFeed(shown);

  const unread = count > 0 || entries.some((e) => !e.read);

  async function markRead() {
    if (!READ_NOTIFICATIONS_VERIFIED) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.readNotifications(readNotificationsBody(group)); // the BARE integer group id
      if (res.success) {
        setMsg({ tone: 'ok', text: t('nfMarkedRead') });
        toast.show(t('nfMarkedRead'));
        q.reload();
        onChanged(); // the bell counts are read again
      } else setMsg({ tone: 'bad', text: res.errorMessage || res.infoMessage || t('errorGeneric') });
    } catch (e) {
      setMsg({ tone: 'bad', text: errorMessage(e, t) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      {READ_NOTIFICATIONS_VERIFIED && (
        <>
          <button type="button" className="btn" disabled={busy || !unread} aria-describedby="nf-why" onClick={() => void markRead()}>
            {t('nfMarkRead')}
          </button>
          {!unread && (
            <p id="nf-why" className="muted">
              {t('nfNothingToMark')}
            </p>
          )}
          {msg && (
            <div role={msg.tone === 'bad' ? 'alert' : 'status'} className={`notice ${msg.tone === 'ok' ? 'ok' : 'bad'}`} data-testid="nf-msg">
              {msg.text}
            </div>
          )}
        </>
      )}
      {shown.length === 0 && <p className="muted">{t('y_nfNoUnread')}</p>}
      {days.map((d) => (
        <section key={d.day} className="stack" aria-label={d.entries[0]?.date ? fmtDate(d.entries[0].date, lang) : t('nfGroups')}>
          <h4 className="nf-day">{d.entries[0]?.date ? fmtDate(d.entries[0].date, lang) : '—'}</h4>
          <ul className="newslist">
            {d.entries.map((e, i) => (
              <li key={`${e.date}-${i}`} className="newsrow">
                <div className="row wrap">
                  {!e.read && <span className="chip info">{t('nfNew')}</span>}
                  <b>{e.header}</b>
                  <span className="muted">{e.date ? fmtDateTime(e.date, lang) : ''}</span>
                </div>
                <p>
                  <FeedText text={e.body} refs={e.refs} />
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Content of the bell sheet: finished games not watched yet + the game's alert groups (500 squad, 700 press, 310 market, 1400) in plain text. */
export function BellPanel({ unseen, counts, onClose, onChanged, due = [] }: { unseen: Game[]; counts: Record<number, number>; onClose: () => void; onChanged: () => void; due?: WatchItem[] }) {
  const { t } = useI18n();
  const toast = useToast();
  const [group, setGroup] = useState<NotificationGroup>(() => NOTIFICATION_GROUPS.find((g) => (counts[g] ?? 0) > 0) ?? 500);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [allBusy, setAllBusy] = useState(false);
  const [allMsg, setAllMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const listed = new Set<number>(NOTIFICATION_GROUPS);
  const others = Object.entries(counts).filter(([k]) => !listed.has(Number(k)));
  const unreadGroups = NOTIFICATION_GROUPS.filter((g) => (counts[g] ?? 0) > 0);

  /** One call per group with something unread (the game has no "all" call); stops at the first failure and says which. */
  async function markAll() {
    if (!READ_NOTIFICATIONS_VERIFIED) return;
    setAllBusy(true);
    setAllMsg(null);
    try {
      for (const g of unreadGroups) {
        const res = await api.readNotifications(readNotificationsBody(g));
        if (!res.success) {
          setAllMsg({ tone: 'bad', text: res.errorMessage || res.infoMessage || t('errorGeneric') });
          return;
        }
      }
      setAllMsg({ tone: 'ok', text: t('nfMarkedRead') });
      toast.show(t('nfMarkedRead'));
      setReloadKey((k) => k + 1);
      onChanged();
    } catch (e) {
      setAllMsg({ tone: 'bad', text: errorMessage(e, t) });
    } finally {
      setAllBusy(false);
    }
  }
  return (
    <>
      {due.length > 0 && (
        <section className="stack" aria-label={t('y_bellWatchTitle')} data-testid="bell-watch">
          <h3>{t('y_bellWatchTitle')}</h3>
          <ul className="hublist">
            {due.map((i) => {
              const p = leftParts(i, Date.now());
              return (
                <li key={i.transferId}>
                  <Link to="/market/watchlist" className="hubcard" onClick={onClose}>
                    <Icon name="star" className="hub-icon" />
                    <span className="stack">
                      <b>{i.name}</b>
                      <span className="muted">{t('y_bellWatchLeft', { m: Math.max(1, p.hours * 60 + p.minutes) })}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section className="stack" aria-label={t('nfGroupGames')}>
        <h3>{t('nfGroupGames')}</h3>
        {unseen.length === 0 ? (
          <p className="muted">{t('bellEmpty')}</p>
        ) : (
          <ul className="hublist">
            {unseen.map((g) => (
              <li key={g.gameId}>
                <Link to={`/match/${g.gameId}`} className="hubcard" onClick={onClose}>
                  <Icon name="ball" className="hub-icon" />
                  <span className="stack">
                    <b>{t('matchFinished')}</b>
                    <span className="muted">
                      {g.homeTeam.name} {g.homeTeamScore?.FulltimeScore ?? '-'} - {g.awayTeamScore?.FulltimeScore ?? '-'} {g.awayTeam.name}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="stack" aria-label={t('nfGroups')}>
        <h3>{t('nfGroups')}</h3>
        <p className="muted">{t('nfIntro')}</p>
        <Segmented<NotificationGroup>
          legend={t('nfGroups')}
          hideLegend
          value={group}
          onChange={setGroup}
          options={NOTIFICATION_GROUPS.map((g) => ({ value: g, label: `${t(GROUP_KEY[g])}${(counts[g] ?? 0) > 0 ? ` (${counts[g]})` : ''}` }))}
        />
        <div className="row between wrap">
          <Switch label={t('y_nfOnlyUnread')} checked={onlyUnread} onChange={setOnlyUnread} />
          {READ_NOTIFICATIONS_VERIFIED && (
            <button type="button" className="btn" disabled={allBusy || unreadGroups.length === 0} onClick={() => void markAll()}>
              {allBusy ? t('r16_marking') : t('y_nfMarkAll')}
            </button>
          )}
        </div>
        {allMsg && (
          <div role={allMsg.tone === 'bad' ? 'alert' : 'status'} className={`notice ${allMsg.tone === 'ok' ? 'ok' : 'bad'}`} data-testid="nf-all-msg">
            {allMsg.text}
          </div>
        )}
        <GroupList key={`${group}-${reloadKey}`} group={group} count={counts[group] ?? 0} onChanged={onChanged} onlyUnread={onlyUnread} />
        {others.length > 0 && <p className="muted">{t('nfOther', { list: others.map(([k, v]) => `${k}: ${v}`).join(', ') })}</p>}
      </section>
      <Notice>{t('bellSoon')}</Notice>
    </>
  );
}
