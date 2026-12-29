// Definições > Conta: the wallet (information only) and the opt-in switch for the paid features.
// No buy button and no link to the store, ever. Turning the switch ON needs a sheet with the plain warning and the daily cap;
// the BFF refuses to turn it on without the acknowledgement string.
import { useState } from 'react';
import { PAID_ACK, api } from '../api';
import { fmtNumber } from '../domain/format';
import { DEFAULT_DAILY_CAP, MAX_DAILY_CAP, MIN_DAILY_CAP } from '../domain/paid';
import { useI18n } from '../i18n';
import { patchWallet, refreshWallet, useWallet } from '../state/wallet';
import { Notice, Sheet, errorMessage, useToast } from './ui';

export function WalletCard() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const { wallet, loading, failed, refresh } = useWallet();
  const [ack, setAck] = useState(false);
  const [cap, setCap] = useState(String(DEFAULT_DAILY_CAP));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fmt = (n: number | null | undefined) => (n === null || n === undefined ? '?' : fmtNumber(n, lang));

  const capValue = /^\d+$/.test(cap.trim()) ? Number(cap.trim()) : NaN;
  const capOk = Number.isInteger(capValue) && capValue >= MIN_DAILY_CAP && capValue <= MAX_DAILY_CAP;

  async function setEnabled(enabled: boolean, dailyCap?: number) {
    setBusy(true);
    setErr(null);
    try {
      const res = await api.paidSettings(enabled ? { enabled: true, acknowledge: PAID_ACK, dailyCap } : { enabled: false });
      patchWallet({ paidActions: res.paidActions, paidForcedByServer: res.paidForcedByServer, paidDailyCap: res.paidDailyCap });
      void refreshWallet();
      setAck(false);
      toast.show(t(enabled ? 'x_wlOn' : 'x_wlOff'));
    } catch (e) {
      setErr(errorMessage(e, t)); // the server's text, verbatim
    } finally {
      setBusy(false);
    }
  }

  function toggle() {
    if (!wallet || wallet.paidForcedByServer) return;
    if (wallet.paidActions) void setEnabled(false);
    else {
      setCap(String(wallet.paidDailyCap || DEFAULT_DAILY_CAP));
      setErr(null);
      setAck(true);
    }
  }

  return (
    <section className="card x-wallet" aria-labelledby="x-wl-h">
      <h2 id="x-wl-h">{t('x_wlTitle')}</h2>
      {!wallet && loading && <p className="muted">{t('loading')}</p>}
      {!wallet && failed && (
        <div role="alert" className="stack">
          <p>{t('x_wlFail')}</p>
          <button type="button" className="btn" onClick={() => void refresh()}>
            {t('retry')}
          </button>
        </div>
      )}
      {wallet && (
        <>
          <dl className="facts">
            <dt>X-Coins</dt>
            <dd data-testid="wallet-xcoins">{t('x_wlXcoins', { n: fmt(wallet.xcoins) })}</dd>
            <dt>{t('x_wlEconLabel')}</dt>
            <dd data-testid="wallet-econ">{t('x_wlEcon', { n: fmt(wallet.econ) })}</dd>
          </dl>
          <p data-testid="wallet-paid" role="status">
            {wallet.paidActions ? t('x_wlPaidOn', { cap: wallet.paidDailyCap }) : t('x_wlPaidOff')}
          </p>
          {wallet.paidActions && <p className="muted">{t('x_wlSpentToday', { n: wallet.spentToday, left: Math.max(0, wallet.paidDailyCap - wallet.spentToday) })}</p>}
          {wallet.paidForcedByServer ? (
            <Notice>{t('x_wlForced')}</Notice>
          ) : (
            <div className="switch-wrap">
              <button type="button" role="switch" aria-checked={wallet.paidActions} className="switch" disabled={busy} onClick={toggle}>
                <span className="switch-label">{t('x_wlSwitch')}</span>
                <span className="switch-state" aria-hidden="true">
                  {wallet.paidActions ? t('on') : t('off')}
                </span>
                <span className="track" aria-hidden="true" />
              </button>
              <p className="muted switch-hint">{t('x_wlSwitchHint')}</p>
            </div>
          )}
          <p className="muted">{t('x_wlInfoOnly')}</p>
          {err && !ack && <Notice tone="bad">{err}</Notice>}
        </>
      )}

      <Sheet
        open={ack}
        onClose={() => setAck(false)}
        title={t('x_wlAckTitle')}
        footer={
          <>
            {err && (
              <Notice tone="bad">
                <span>{err}</span>
              </Notice>
            )}
            <button type="button" className="btn block" onClick={() => setAck(false)}>
              {t('cancel')}
            </button>
            <button type="button" className="btn primary block" disabled={!capOk || busy} onClick={() => void setEnabled(true, capValue)}>
              {busy ? t('saving') : t('x_wlAckGo')}
            </button>
          </>
        }
      >
        <p>{t('x_wlAckBody')}</p>
        <div className="field">
          <label htmlFor="x-cap">{t('x_wlCapLabel', { min: MIN_DAILY_CAP, max: MAX_DAILY_CAP })}</label>
          <input id="x-cap" className="input" inputMode="numeric" pattern="[0-9]*" value={cap} onChange={(e) => setCap(e.target.value)} aria-invalid={!capOk} />
          {!capOk && <span className="chip bad">{t('x_wlCapInvalid', { min: MIN_DAILY_CAP, max: MAX_DAILY_CAP })}</span>}
        </div>
      </Sheet>
    </section>
  );
}
