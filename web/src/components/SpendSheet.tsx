// "Confirmar gasto": the ONE sheet every X-Coin spend goes through. What it buys, the exact price, the balance before -> after,
// what is left of the daily cap, and a single "Gastar N X-Coins" button. Cancel is the safe default. The request itself is made by
// `onSpend(price)`, which must send the header `X-Confirm-Spend: <price>` (api.changePlayerName / api.canvasSave do). A 428 answer
// carries the real price: the sheet then shows it and asks again (it never re-sends by itself).
import { useEffect, useRef, useState } from 'react';
import type { StatusInfo } from '../api';
import { priceFrom428, spendPlan } from '../domain/paid';
import { fmtNumber } from '../domain/format';
import { useI18n, type Key } from '../i18n';
import { refreshWallet, useWallet } from '../state/wallet';
import { Notice, Sheet, errorMessage, useToast } from './ui';

export interface SpendSheetProps {
  open: boolean;
  onClose: () => void;
  /** one line: what the X-Coins buy (already translated) */
  what: string;
  /** exact price in X-Coins */
  price: number;
  /** does the paid call with the header `X-Confirm-Spend` = the price it is given */
  onSpend: (price: number) => Promise<StatusInfo>;
  /** called after a successful spend, with the price that was paid */
  onDone: (spent: number) => void;
}

const BLOCK_TEXT: Record<'off' | 'unknownBalance' | 'noFunds' | 'cap', Key> = {
  off: 'x_sdBlockOff',
  unknownBalance: 'x_sdBlockUnknown',
  noFunds: 'x_sdBlockFunds',
  cap: 'x_sdBlockCap',
};

export function SpendSheet({ open, onClose, what, price, onSpend, onDone }: SpendSheetProps) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const { wallet } = useWallet();
  const [real, setReal] = useState<number | null>(null); // price corrected by a 428
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const shown = real ?? price;

  useEffect(() => {
    if (!open) return;
    setReal(null);
    setChanged(false);
    setErr(null);
    void refreshWallet(); // fresh balance and cap every time the sheet opens
  }, [open, price]);

  const plan = spendPlan(wallet, shown);
  const fmt = (n: number | null) => (n === null ? '?' : fmtNumber(n, lang));

  async function spend() {
    if (plan.block !== null || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await onSpend(shown);
      if (res.success) {
        await refreshWallet(); // "refresh after every paid action"
        toast.show(t('x_sdSpent', { n: shown }));
        onDone(shown);
      } else {
        setErr(res.errorMessage ?? t('errorGeneric')); // the game's text, verbatim
      }
    } catch (e) {
      const p = priceFrom428(e);
      if (p !== null && p !== shown) {
        setReal(p); // the server knows the real price: show it and ask again
        setChanged(true);
        void refreshWallet();
      } else {
        setErr(errorMessage(e, t)); // 403 / 429 / anything else: the server's text, verbatim
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('x_sdTitle')}
      footer={
        <>
          {err && (
            <Notice tone="bad">
              <span>{err}</span>
            </Notice>
          )}
          <button ref={cancelRef} type="button" className="btn block" autoFocus onClick={onClose}>
            {t('cancel')}
          </button>
          <button type="button" className="btn primary block" disabled={plan.block !== null || busy} onClick={() => void spend()}>
            {busy ? t('x_sdBusy') : t('x_sdGo', { n: shown })}
          </button>
        </>
      }
    >
      <p>{what}</p>
      <dl className="facts x-spend">
        <dt>{t('x_sdPrice')}</dt>
        <dd data-testid="spend-price">{t('x_sdPriceValue', { n: shown })}</dd>
        <dt>{t('x_sdBalance')}</dt>
        <dd data-testid="spend-balance">{plan.before === null ? t('x_sdBalanceUnknown') : t('x_sdBalanceValue', { before: fmt(plan.before), after: fmt(plan.after) })}</dd>
        <dt>{t('x_sdCap')}</dt>
        <dd data-testid="spend-cap">{wallet ? t('x_sdCapValue', { left: wallet.paidActions ? plan.capLeft : 0, cap: wallet.paidDailyCap }) : '?'}</dd>
      </dl>
      {changed && <Notice tone="warn">{t('x_sdPriceChanged', { n: shown })}</Notice>}
      {plan.block !== null && <Notice tone="warn">{t(BLOCK_TEXT[plan.block])}</Notice>}
      <p className="muted">{t('x_sdReal')}</p>
    </Sheet>
  );
}
