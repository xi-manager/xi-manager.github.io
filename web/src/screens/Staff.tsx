import { useState } from 'react';
import { api } from '../api';
import { EmptyState, ErrorState, Icon, Notice, Sheet, Skeleton, errorMessage, useToast } from '../components/ui';
import { fmtDateTime, localZoneName } from '../domain/format';
import { daysLeft, freeOptionOf, hireBody, kindOfType, paidOptionsOf, parseStaffList, parseStaffProfile, UNLOCK_TEXT, type StaffMember, type StaffOption, type StaffProfile } from '../domain/staff';
import { staffTitle } from '../domain/profile';
import { useI18n } from '../i18n';
import { useAsync, useNow } from '../state/hooks';
import { useWallet } from '../state/wallet';
import { SpendSheet } from '../components/SpendSheet';

/** Escritório > Pessoal: Economist, Analyst, Team spy. The cost-0 trial is hired directly; paid periods go through the shared spend sheet (opt-in switch, exact price, daily cap). */
export function Staff() {
  const { t } = useI18n();
  const q = useAsync(async () => parseStaffList(await api.staffList()), []);
  if (q.loading && !q.data) return <Skeleton rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  const list = q.data ?? [];
  if (list.length === 0) return <EmptyState title={t('staffEmpty')} help={t('staffEmptyHelp')} />;
  return (
    <>
      <Notice>{t('staffIntro')}</Notice>
      {list.map((m) => (
        <StaffCard key={m.id} m={m} onHired={q.reload} />
      ))}
    </>
  );
}

function StaffCard({ m, onHired }: { m: StaffMember; onHired: () => void }) {
  const { t, lang } = useI18n();
  const now = useNow(60_000);
  const kind = kindOfType(m.type);
  const title = staffTitle({ title: m.title }, lang);
  const left = m.hired ? daysLeft(m.validDate, now) : null;
  const { wallet } = useWallet();
  const paidOn = wallet?.paidActions === true;
  const [showBuy, setShowBuy] = useState(false);
  const [buy, setBuy] = useState<StaffOption | null>(null);
  // The profile (durations and costs) is only needed to offer a hire, or when the owner opens the paid purchases: no extra calls otherwise.
  const needProfile = !m.hired || showBuy;
  const prof = useAsync(async (): Promise<StaffProfile | null> => (needProfile ? parseStaffProfile(await api.staffProfile(m.id)) : null), [m.id, m.hired, needProfile]);
  const free = freeOptionOf(prof.data);
  const paid = paidOptionsOf(prof.data);
  const [confirm, setConfirm] = useState(false);

  return (
    <section className="card staffcard" aria-labelledby={`staff-${m.id}`}>
      <div className="row between">
        <h2 id={`staff-${m.id}`}>
          <Icon name="squad" className="tab-icon" /> {title}
        </h2>
        <span className={`chip ${m.hired ? 'ok' : ''}`}>{m.hired ? t('staffHired') : t('staffNotHired')}</span>
      </div>
      {kind && <p className="muted">{t(UNLOCK_TEXT[kind])}</p>}
      {m.hired && (
        <dl className="facts">
          {m.name && (
            <>
              <dt>{t('staffPerson')}</dt>
              <dd>{m.name}</dd>
            </>
          )}
          {m.validDate && (
            <>
              <dt>{t('staffValidUntil')}</dt>
              <dd>
                {fmtDateTime(m.validDate, lang)} <span className="chip">{localZoneName(m.validDate, lang)}</span>
              </dd>
              {left !== null && (
                <>
                  <dt>{t('staffDaysLeft')}</dt>
                  <dd className={left <= 2 ? 'warn-text' : undefined}>{left <= 0 ? t('staffExpiresToday') : t('staffDays', { n: left })}</dd>
                </>
              )}
            </>
          )}
        </dl>
      )}

      {!m.hired && (
        <>
          {prof.loading && !prof.data && <Skeleton rows={1} />}
          {prof.error && <p className="muted">{t('statsUnavailable')}</p>}
          {free ? (
            <button type="button" className="btn primary" aria-haspopup="dialog" onClick={() => setConfirm(true)}>
              {t('staffHireFree', { n: free.period })}
            </button>
          ) : (
            prof.data && <p className="muted">{t('staffNoFree')}</p>
          )}
          {paid.length > 0 && !paidOn && (
            <ul className="stack staff-paid" aria-label={t('staffPaidTitle')}>
              {paid.map((o, i) => (
                <li key={`${o.period}-${i}`} className="muted">
                  {o.cost === null ? t('staffPaidUnknown', { n: o.period }) : t('staffPaid', { n: o.period, cost: o.cost })}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {paidOn && (
        <>
          <button type="button" className="btn" aria-expanded={showBuy} onClick={() => setShowBuy((v) => !v)}>
            {showBuy ? t('z_staffBuyHide') : t('z_staffBuyMore')}
          </button>
          {showBuy && (
            <div className="stack staff-buy" data-testid={`staff-buy-${m.id}`}>
              {prof.loading && !prof.data && <Skeleton rows={1} />}
              {prof.data && paid.filter((o) => o.cost !== null && o.cost > 0).length === 0 && <p className="muted">{t('z_staffBuyNone')}</p>}
              {paid
                .filter((o) => o.cost !== null && o.cost > 0)
                .map((o) => (
                  <button key={o.period} type="button" className="btn" aria-haspopup="dialog" onClick={() => setBuy(o)}>
                    {t('z_staffBuyOpt', { n: o.period, cost: o.cost as number })}
                  </button>
                ))}
            </div>
          )}
          {buy && buy.cost !== null && (
            <SpendSheet
              open
              onClose={() => setBuy(null)}
              what={t('z_staffBuyWhat', { n: buy.period, title })}
              price={buy.cost}
              onSpend={(p) => api.hireStaffPaid({ id: m.id, period: buy.period }, p)}
              onDone={() => {
                setBuy(null);
                onHired();
              }}
            />
          )}
        </>
      )}
      {!paidOn && paid.length > 0 && <p className="muted">{t('x_paidOffHint')}</p>}

      {prof.data && free && <HireSheet open={confirm} onClose={() => setConfirm(false)} profile={prof.data} option={free} title={title} onDone={() => { setConfirm(false); onHired(); }} />}
    </section>
  );
}

function HireSheet({ open, onClose, profile, option, title, onDone }: { open: boolean; onClose: () => void; profile: StaffProfile; option: StaffOption; title: string; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      const res = await api.hireStaff(hireBody(profile, option)); // throws for anything that is not the cost-0 option
      if (res.success) {
        toast.show(t('staffHiredOk', { title }));
        onDone();
      } else setErr(res.errorMessage ?? t('errorGeneric')); // server text, verbatim
    } catch (e) {
      setErr(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('staffConfirmTitle', { title })}
      footer={
        <>
          {err && <Notice tone="bad">{err}</Notice>}
          <button type="button" className="btn primary block" disabled={busy} onClick={() => void submit()}>
            {busy ? t('r16_hiring') : t('confirm')}
          </button>
          <button type="button" className="btn block" onClick={onClose}>
            {t('cancel')}
          </button>
        </>
      }
    >
      <p>{t('staffConfirmBody', { n: option.period })}</p>
      <Notice>{t('staffFreeOnly')}</Notice>
    </Sheet>
  );
}
