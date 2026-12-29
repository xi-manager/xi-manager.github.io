// Escritório > Finanças (economy) and Patrocínio (checkSponsorActivity). Lazy-loaded by the routes.
import { useEffect, useId, useMemo, useState } from 'react';
import { api, type EconomyModel } from '../api';
import { BarChart, LineChart } from '../components/charts';
import { EmptyState, ErrorState, Notice, Skeleton, errorMessage, useToast } from '../components/ui';
import { countdown, fmtDateTime, fmtNumber, fmtTime, localeOf, localZoneName } from '../domain/format';
import { dailyBalance, filterByType, groupByDay, normaliseEvents, reconstructBalance, totalsByType } from '../domain/finance';
import { SPONSOR_WRITE_VERIFIED, canCollect, collectState, parseSponsor, readCollect, sponsorBody } from '../domain/sponsor';
import { useI18n } from '../i18n';
import { useAsync, useNow } from '../state/hooks';
import { useSession } from '../state/session';

const dayLabel = (day: string, lang: string): string => {
  if (!day) return '?';
  const d = new Date(`${day}T12:00:00`);
  if (Number.isNaN(d.getTime())) return day;
  return new Intl.DateTimeFormat(localeOf(lang), { weekday: 'short', day: '2-digit', month: 'short' }).format(d);
};

/** Escritório > Finanças. */
export function Finance() {
  const { t, lang } = useI18n();
  const { session } = useSession();
  const q = useAsync<EconomyModel>(() => api.economy(), [session.activeTeamId]);
  const [typeId, setTypeId] = useState<number | null>(null);
  const selId = useId();
  const events = useMemo(() => normaliseEvents(q.data?.events), [q.data]);
  const totals = useMemo(() => totalsByType(events), [events]);
  const shown = useMemo(() => filterByType(events, typeId), [events, typeId]);
  const days = useMemo(() => groupByDay(shown), [shown]);
  const balance = q.data?.balance ?? 0;
  // the balance chart always uses ALL events (the filter only narrows the list)
  const series = useMemo(() => dailyBalance(balance, events), [balance, events]);
  const recon = useMemo(() => reconstructBalance(balance, events), [balance, events]);

  if (q.loading && !q.data) return <Skeleton rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (!q.data) return <EmptyState title={t('finEmpty')} help={t('finEmptyHelp')} />;
  const typeName = (id: number): string => {
    const tt = totals.find((x) => x.typeId === id);
    return tt?.sample ? `${t('finType', { n: id })} · ${tt.sample}` : t('finType', { n: id });
  };

  return (
    <>
      <section className="card" aria-labelledby="fin-h">
        <h2 id="fin-h">{t('finTitle')}</h2>
        <div className="bigstat">
          <span className="muted">{t('finBalance')}</span>
          <b className="num" data-testid="fin-balance">
            {fmtNumber(balance, lang)}
          </b>
        </div>
        <div className="row between">
          <span className="muted">{t('funds')}</span>
          <b>{fmtNumber(q.data.funds, lang)}</b>
        </div>
        {q.data.bids > 0 && <p className="muted">{t('finReservedNote', { n: fmtNumber(q.data.bids, lang) })}</p>}
      </section>

      {events.length === 0 ? (
        <EmptyState title={t('finEmpty')} help={t('finEmptyHelp')} />
      ) : (
        <>
          {series.length >= 1 && (
            <section className="card" aria-labelledby="fin-c1">
              <h2 id="fin-c1" className="vh">
                {t('finChartBalance')}
              </h2>
              <LineChart
                title={t('finChartBalance')}
                desc={t('finChartBalanceDesc', { from: fmtNumber(series[0].balance, lang), to: fmtNumber(series[series.length - 1].balance, lang) })}
                labels={series.map((s) => dayLabel(s.day, lang).split(',')[0])}
                series={[{ name: t('finBalance'), values: series.map((s) => s.balance) }]}
              />
              <p className="muted">{t('finReconNote')}</p>
              <p className="muted">{t('finOpening', { n: fmtNumber(recon.opening, lang) })}</p>
            </section>
          )}

          {totals.length > 0 && (
            <section className="card" aria-labelledby="fin-c2">
              <h2 id="fin-c2" className="vh">
                {t('finChartTypes')}
              </h2>
              <BarChart
                title={t('finChartTypes')}
                desc={t('finChartTypesDesc')}
                series={[t('finIncome'), t('finOutcome')]}
                items={totals.map((x) => ({ label: typeName(x.typeId), values: [x.income, x.outcome] }))}
              />
              <p className="muted">{t('finTypeNote')}</p>
            </section>
          )}

          <section className="card" aria-labelledby="fin-l">
            <h2 id="fin-l">{t('finDayList')}</h2>
            <div className="field">
              <label className="lbl" htmlFor={selId}>
                {t('finFilter')}
              </label>
              <select id={selId} className="r6-select" value={typeId === null ? '' : String(typeId)} onChange={(e) => setTypeId(e.target.value === '' ? null : Number(e.target.value))}>
                <option value="">{t('finAllTypes')}</option>
                {totals.map((x) => (
                  <option key={x.typeId} value={x.typeId}>
                    {typeName(x.typeId)} ({x.count})
                  </option>
                ))}
              </select>
            </div>
            <p className="muted" role="status">
              {t('finEvents', { n: shown.length })}
            </p>
            {days.map((d) => (
              <div key={d.day} className="finday">
                <div className="row between">
                  <h3>{dayLabel(d.day, lang)}</h3>
                  <span className="muted">
                    {t('finNet')}: <b>{d.income - d.outcome >= 0 ? '+' : '−'}{fmtNumber(Math.abs(d.income - d.outcome), lang)}</b>
                  </span>
                </div>
                <ul className="finlist">
                  {d.events.map((e, i) => (
                    <li key={`${e.transDate}-${i}`} className="finrow">
                      <span className="muted fin-time">{fmtTime(e.transDate, lang)}</span>
                      <span className="fin-text">{e.transText || typeName(e.transTypeId)}</span>
                      <span className="fin-amt">
                        {e.income > 0 && (
                          <b className="inc">
                            <span aria-hidden="true">+</span>
                            <span className="vh">{t('finIncome')} </span>
                            {fmtNumber(e.income, lang)}
                          </b>
                        )}
                        {e.outcome > 0 && (
                          <b className="out">
                            <span aria-hidden="true">−</span>
                            <span className="vh">{t('finOutcome')} </span>
                            {fmtNumber(e.outcome, lang)}
                          </b>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        </>
      )}
    </>
  );
}

/**
 * Escritório > Patrocínio. The collect write is VERIFIED (round 6d): POST sponsorActivity with the model as received, when the date has
 * passed or the pot is not empty. Too early -> the game answers success:false + "Next activity [DATE]": the date is shown. Afterwards the
 * sponsor card AND the economy (funds) are loaded again. Never claims that waiting gives a bigger pot.
 */
export function Sponsor() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const { session } = useSession();
  // V5: the clock ticks once a minute; only in the last hour before the date does it tick every second
  const [soon, setSoon] = useState(false);
  const now = useNow(soon ? 1000 : 60_000);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'warn' | 'bad'; text: string } | null>(null);
  const q = useAsync<unknown>(() => api.checkSponsorActivity(), [session.activeTeamId]);
  const nextIso = q.data ? parseSponsor(q.data)?.nextDate : null;
  useEffect(() => {
    const diff = nextIso ? new Date(nextIso).getTime() - now : Infinity;
    setSoon(diff > 0 && diff < 3_600_000);
  }, [now, nextIso]);
  const eco = useAsync<EconomyModel | null>(() => api.economy().catch(() => null), [session.activeTeamId]);
  if (q.loading && !q.data) return <Skeleton rows={2} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  const info = parseSponsor(q.data);
  if (!info) return <Notice>{t('dataNotShown', { what: t('spTitle') })}</Notice>;
  const state = collectState(info, now);
  const cd = info.nextDate ? countdown(info.nextDate, now) : null;
  const can = canCollect(info, now);
  const cdText = cd ? (cd.days === 0 && cd.hours === 0 ? t('spCountdown', { d: cd.days, h: cd.hours, m: cd.minutes, s: cd.seconds }) : t('r16_spCountdownLong', { d: cd.days, h: cd.hours, m: cd.minutes })) : '';
  const when = (iso: string) => `${fmtDateTime(iso, lang)} (${localZoneName(iso, lang) || t('localTime')})`;

  async function collect() {
    const body = sponsorBody(q.data);
    if (!body || !SPONSOR_WRITE_VERIFIED || !info) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.sponsorActivity(body);
      const r = readCollect(res);
      if (r.kind === 'ok') {
        const text = t('spCollectedAmount', { n: fmtNumber(info.econ, lang) });
        setMsg({ tone: 'ok', text });
        toast.show(text);
      } else if (r.kind === 'early') setMsg({ tone: 'warn', text: t('spEarly', { date: when(r.date) }) });
      else setMsg({ tone: 'bad', text: r.message || t('errorGeneric') }); // the game text, verbatim
      q.reload();
      eco.reload();
    } catch (e) {
      setMsg({ tone: 'bad', text: errorMessage(e, t) });
    } finally {
      setBusy(false);
    }
  }

  const whenText = info.nextDate ? when(info.nextDate) : '';
  const why = !can ? (state === 'waiting' ? t('spAvailableFrom', { date: whenText }) : info.econ <= 0 ? t('spEmptyPot') : '') : state === 'waiting' ? t('spTryNow') : '';
  return (
    <section className="card" aria-labelledby="sp-h">
      <h2 id="sp-h">{t('spTitle')}</h2>
      <div className="bigstat">
        <span className="muted">{t('spPot')}</span>
        <b className="num" data-testid="sp-pot">
          {fmtNumber(info.econ, lang)}
        </b>
      </div>
      <div className="row between">
        <span className="muted">{t('spLimit')}</span>
        <b data-testid="sp-max">{fmtNumber(info.maxEcon, lang)}</b>
      </div>
      <p className="muted">
        <span className={`chip ${info.gotStaff ? 'ok' : ''}`} data-testid="sp-staff">
          {info.gotStaff ? t('spStaffOn') : t('spStaffOff')}
        </span>{' '}
        {t('spLimitNote')}
      </p>
      {eco.data && (
        <div className="row between">
          <span className="muted">{t('spFunds')}</span>
          <b data-testid="sp-funds">{fmtNumber(eco.data.balance, lang)}</b>
        </div>
      )}
      <div className="row between">
        <span className="muted">{t('spNext')}</span>
        <b data-testid="sp-next">{whenText || '–'}</b>
      </div>
      {state === 'waiting' && cd && (
        <p className="countdown" role="timer" aria-label={cdText}>
          {cdText}
        </p>
      )}
      {state === 'unknown' && <Notice>{t('spUnknownDate')}</Notice>}
      {state === 'ready' && <Notice tone="ok">{t('spPassed')}</Notice>}
      <button type="button" className="btn primary block" disabled={!can || busy} aria-describedby="sp-why" onClick={() => void collect()}>
        {busy ? t('spCollecting') : t('spCollect')}
      </button>
      <p id="sp-why" className="muted" data-testid="sp-why">
        {why}
      </p>
      {msg && (
        <div role={msg.tone === 'bad' ? 'alert' : 'status'} className={`notice ${msg.tone === 'ok' ? 'ok' : msg.tone === 'warn' ? 'warn' : 'bad'}`} data-testid="sp-msg">
          {msg.text}
        </div>
      )}
      <p className="muted">{t('spWeekly')}</p>
      <p className="muted">{t('spNoAds')}</p>
    </section>
  );
}
