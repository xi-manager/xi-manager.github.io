import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { MOCK, api } from '../api';
import { parseNotificationCounts, totalNotifications } from '../domain/feed';
import { PRIMARY_TABS, hasPane, primaryOf, titleKeyFor } from '../domain/nav';
import { needsTeam } from '../domain/start';
import { lastTab } from '../domain/uiPrefs';
import { useI18n } from '../i18n';
import { hasUnsaved } from '../state/dirty';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';
import { useWatchDue } from '../state/watchlist';
import { MatchWatchProvider, useMatchWatch } from '../state/watch';
import { BellPanel } from './BellPanel';
import { Crest, DetailSlotCtx, Icon, Sheet, BuildFooter } from './ui';

const RAIL_EXTRA = [
  { to: '/opponent', key: 'opponentTitle', icon: 'opponent', prefix: '/opponent' },
  { to: '/league', key: 'leagueTitle', icon: 'league', prefix: '/league' },
  { to: '/stats', key: 'statsTitle', icon: 'stats', prefix: '/stats' },
  { to: '/office', key: 'officeTitle', icon: 'office', prefix: '/office' },
] as const;

/** Pull down from the top of the page by this many px (thumb drag) to refresh. */
const PULL_AT = 90;
/** Gestures that start inside these must not pull-to-refresh. */
const NO_PULL = 'dialog, .pane-content, input, select, textarea, [role="slider"], .chart';

/** Authenticated shell: header (team switcher, bell, account), page bar (title, "updated at", refresh), bottom tabs (left rail from 840 px) and the detail pane of master/detail screens. */
export function Layout() {
  const { session } = useSession();
  return (
    // no team = nothing to poll (the game answers 401 to team calls of such an account, which would look like a logout)
    <MatchWatchProvider teamId={session.activeTeamId ?? 0} enabled={session.teams.length > 0}>
      <Shell />
    </MatchWatchProvider>
  );
}

function Shell() {
  const { t } = useI18n();
  const { session, activeTeam, switchTeam } = useSession();
  const watch = useMatchWatch();
  const loc = useLocation();
  const [teamsOpen, setTeamsOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [confirmRefresh, setConfirmRefresh] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [pull, setPull] = useState(0);
  const pullStart = useRef<number | null>(null);
  const primary = primaryOf(loc.pathname);
  const pane = hasPane(loc.pathname);
  // alert counts of the game (teamMenuItems.notifications); a failing call just means "no counts"
  const hasTeam = session.teams.length > 0;
  const alerts = useAsync<Record<number, number>>(async () => (hasTeam ? parseNotificationCounts(await api.teamMenuItems().catch(() => null)) : {}), [session.activeTeamId, refreshKey, watch.version, hasTeam]);
  const counts = alerts.data ?? {};
  const due = useWatchDue(); // watched auctions ending in < 1 h (local mirror: no api call)
  const bellTotal = watch.unseen.length + totalNotifications(counts) + due.length;

  const doRefresh = useCallback(() => {
    setRefreshKey((k) => k + 1); // remounts the routed screen: every data call runs again
    void watch.pollNow();
  }, [watch]);
  const refresh = useCallback(() => {
    if (hasUnsaved()) setConfirmRefresh(true);
    else doRefresh();
  }, [doRefresh]);

  // pull-to-refresh (touch): only from the very top of the page, vertical, one finger
  const onTouchStart = (e: TouchEvent) => {
    const target = e.target as Element | null;
    pullStart.current = window.scrollY <= 0 && e.touches.length === 1 && !target?.closest(NO_PULL) ? e.touches[0].clientY : null;
  };
  const onTouchMove = (e: TouchEvent) => {
    if (pullStart.current === null) return;
    const dy = e.touches[0].clientY - pullStart.current;
    setPull(dy > 0 ? Math.min(dy, PULL_AT + 30) : 0);
  };
  const onTouchEnd = () => {
    const done = pull >= PULL_AT;
    pullStart.current = null;
    setPull(0);
    if (done) refresh();
  };

  useEffect(() => {
    window.scrollTo?.(0, 0);
  }, [loc.pathname]);

  const tabTarget = (id: string, to: string): string => (id === 'squad' ? (lastTab('squad') ?? to) : id === 'market' ? (lastTab('market') ?? to) : to);
  const unseen = watch.unseen;
  const renderTab = (tab: (typeof PRIMARY_TABS)[number]) => (
    <Link key={tab.id} to={tabTarget(tab.id, tab.to)} className="tab" aria-current={primary === tab.id ? 'page' : undefined}>
      <Icon name={tab.icon} />
      <span>{t(tab.key)}</span>
    </Link>
  );

  return (
    <DetailSlotCtx.Provider value={slot}>
      <div className={`app${pane ? ' has-pane' : ''}`}>
        <a className="skip" href="#main">
          {t('skipToContent')}
        </a>
        <header className="topbar">
          <button type="button" className="teamswitch" aria-haspopup="dialog" onClick={() => setTeamsOpen(true)} aria-label={`${t('switchTeamTitle')}: ${activeTeam?.name ?? ''}`}>
            {activeTeam ? <Crest id={activeTeam.id} name={activeTeam.name} size={32} /> : <img src={`${import.meta.env.BASE_URL}icons/icon.svg`} width={32} height={32} alt="" aria-hidden="true" />}
            <span className="ts-text">
              <b>{activeTeam?.name ?? t('appName')}</b>
              <span className="muted">{activeTeam?.leagueName ?? ''}</span>
            </span>
          </button>
          {MOCK && <span className="chip warn">{t('mockBadge')}</span>}
          <button type="button" className="btn ghost bellbtn" onClick={() => setBellOpen(true)} aria-haspopup="dialog" aria-label={bellTotal > 0 ? t('bellCount', { n: bellTotal }) : t('bell')}>
            <Icon name="bell" className="tab-icon" />
            {bellTotal > 0 && (
              <span className="badge" aria-hidden="true">
                {bellTotal}
              </span>
            )}
          </button>
          <Link to="/account" className="btn ghost" aria-label={t('account')}>
            <Icon name="user" className="tab-icon" />
          </Link>
        </header>

        <div className="content">
          <main id="main" className="main" tabIndex={-1} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
            {pull > 0 && (
              <div className="pullhint" style={{ height: Math.min(pull, PULL_AT) / 2 }} aria-hidden="true">
                {pull >= PULL_AT ? t('pullRelease') : t('pullDown')}
              </div>
            )}
            <div className="pagebar">
              <h1>{t(titleKeyFor(loc.pathname))}</h1>
            </div>
            {needsTeam(loc.pathname, session.teams.length, session.upstreamError) ? (
              <div className="card" data-testid="need-team">
                <h3>{t('y_needTeamTitle')}</h3>
                <p className="muted">{t('y_needTeamHelp')}</p>
                <Link to="/start" className="btn primary block">
                  {t('y_startHomeBtn')}
                </Link>
              </div>
            ) : (
              <Outlet key={refreshKey} />
            )}
            <BuildFooter />
          </main>
          {pane && (
            <aside ref={setSlot} id="detail-pane" className="detailpane" aria-label={t('detailPane')}>
              <p className="pane-empty muted">{t('detailEmpty')}</p>
            </aside>
          )}
        </div>

        <nav className="tabbar" aria-label={t('navMain')}>
          {/* L11: on the rail "Mais" comes last (the extras are hidden on a phone, so the bottom bar keeps its five tabs) */}
          {PRIMARY_TABS.filter((tab) => tab.id !== 'more').map(renderTab)}
          {RAIL_EXTRA.map((x) => (
            <Link key={x.to} to={x.to} className="tab rail-only" aria-current={loc.pathname.startsWith(x.prefix) ? 'page' : undefined}>
              <Icon name={x.icon} />
              <span>{t(x.key)}</span>
            </Link>
          ))}
          {PRIMARY_TABS.filter((tab) => tab.id === 'more').map(renderTab)}
        </nav>

        <Sheet open={teamsOpen} onClose={() => setTeamsOpen(false)} title={t('switchTeamTitle')}>
          <ul className="hublist">
            {session.teams.map((tm) => {
              const active = tm.id === session.activeTeamId;
              return (
                <li key={tm.id}>
                  <button
                    type="button"
                    className="hubcard"
                    aria-pressed={active}
                    onClick={() => {
                      if (!active) void switchTeam(tm.id);
                      setTeamsOpen(false);
                    }}
                  >
                    <Crest id={tm.id} name={tm.name} size={36} />
                    <span className="stack">
                      <b>{tm.name}</b>
                      <span className="muted">{tm.leagueName}</span>
                    </span>
                    {active && <span className="chip ok">{t('activeTeam')}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </Sheet>

        <Sheet open={bellOpen} onClose={() => setBellOpen(false)} title={t('bell')}>
          <BellPanel unseen={unseen} counts={counts} due={due} onClose={() => setBellOpen(false)} onChanged={alerts.reload} />
        </Sheet>

        <Sheet
          open={confirmRefresh}
          onClose={() => setConfirmRefresh(false)}
          title={t('refreshDiscardTitle')}
          footer={
            <>
              <button
                type="button"
                className="btn primary block"
                onClick={() => {
                  setConfirmRefresh(false);
                  doRefresh();
                }}
              >
                {t('refreshDiscard')}
              </button>
              <button type="button" className="btn block" onClick={() => setConfirmRefresh(false)}>
                {t('cancel')}
              </button>
            </>
          }
        >
          <p>{t('refreshDiscardBody')}</p>
        </Sheet>
      </div>
    </DetailSlotCtx.Provider>
  );
}
