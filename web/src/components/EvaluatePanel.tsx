// Market player sheet: "Avaliar (<custo>)" (game money, 19 250 seen). The button exists only when GET transfer?ptid= says
// evaluatableStatus.success && !evaluated. A confirmation sheet shows the cost and the funds before anything is sent.
// After evaluating: confirmed skill, compatibility (text + a small gauge), confirmed special skills, average price against the asking price.
import { useEffect, useState } from 'react';
import { api } from '../api';
import { canOfferEvaluate, gaugeAngle, parseEvaluation, parseTransfer, priceCompare, type EvaluatedPlayer } from '../domain/evaluate';
import { fmtNumber } from '../domain/format';
import { useI18n } from '../i18n';
import { useAsync } from '../state/hooks';
import { SkillList } from './SkillIcon';
import { Notice, Sheet, errorMessage, useToast } from './ui';

/** Half-circle gauge: the needle points at `angle` (0 = left, 90 = up, 180 = right). Decorative: the text beside it says the same. */
export function CompatGauge({ angle }: { angle: number }) {
  const rad = (Math.PI * (180 - angle)) / 180;
  const x = 50 + 36 * Math.cos(rad);
  const y = 52 - 36 * Math.sin(rad);
  return (
    <svg className="x-gauge" viewBox="0 0 100 58" width="120" height="70" aria-hidden="true" focusable="false">
      <path d="M10 52 A40 40 0 0 1 90 52" fill="none" stroke="var(--border, #888)" strokeWidth="8" strokeLinecap="round" />
      <path d="M10 52 A40 40 0 0 1 90 52" fill="none" stroke="var(--accent, #35d07f)" strokeWidth="2" strokeDasharray="1 5" />
      <line x1="50" y1="52" x2={x.toFixed(2)} y2={y.toFixed(2)} stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <circle cx="50" cy="52" r="4" fill="currentColor" />
    </svg>
  );
}

function Revealed({ data, price }: { data: EvaluatedPlayer; price: number }) {
  const { t, lang } = useI18n();
  const angle = gaugeAngle(data.compatAngle);
  const cmp = priceCompare(price, data.avgPrice);
  return (
    <section className="stack x-evaluated" aria-labelledby="x-ev-h" data-testid="ev-result">
      <h3 id="x-ev-h">
        {t('x_evTitle')} <span className="chip ok">{t('x_evDone')}</span>
      </h3>
      <dl className="facts">
        {data.confirmedSkill !== null && (
          <>
            <dt>{t('x_evSkill')}</dt>
            <dd data-testid="ev-skill">{data.confirmedSkill}</dd>
          </>
        )}
        {(data.compatText || angle !== null) && (
          <>
            <dt>{t('x_evCompat')}</dt>
            <dd className="row">
              {angle !== null && <CompatGauge angle={angle} />}
              <span className="stack">
                {data.compatText && <span data-testid="ev-compat">{data.compatText}</span>}
                {angle !== null && <span className="muted">{t('x_evAngle', { n: Math.round(angle) })}</span>}
              </span>
            </dd>
          </>
        )}
        {data.avgPrice !== null && (
          <>
            <dt>{t('x_evAvg')}</dt>
            <dd data-testid="ev-avg">
              {t('x_evAvgValue', { avg: fmtNumber(data.avgPrice, lang), price: fmtNumber(price, lang) })}
              {cmp && <span className="muted"> {cmp.dir === 'same' ? t('x_evSame') : cmp.dir === 'above' ? t('x_evAbove', { n: cmp.pct }) : t('x_evBelow', { n: cmp.pct })}</span>}
            </dd>
          </>
        )}
        {data.maxBidPrice !== null && (
          <>
            <dt>{t('x_evMaxBid')}</dt>
            <dd>{fmtNumber(data.maxBidPrice, lang)}</dd>
          </>
        )}
      </dl>
      {data.specialSkills.length > 0 ? (
        <div className="stack">
          <h4>{t('x_evSkills')}</h4>
          <SkillList ids={data.specialSkills} />
        </div>
      ) : (
        <p className="muted">{t('x_evNoSkills')}</p>
      )}
    </section>
  );
}

export function EvaluatePanel({ transferId, price, funds, onSpent }: { transferId: number; price: number; funds: number; onSpent?: () => void }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const info = useAsync(async () => parseTransfer(await api.transfer(transferId)), [transferId]);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<EvaluatedPlayer | null>(null);
  const [evaluated, setEvaluated] = useState(false);
  useEffect(() => {
    setResult(null);
    setEvaluated(false);
    setAsk(false);
    setErr(null);
  }, [transferId]);

  const data = info.data ?? null;
  const cost = data?.cost ?? 0;
  const shown = result ?? data?.result ?? null;
  const isDone = evaluated || data?.evaluated === true;
  const enough = funds >= cost;

  async function run() {
    if (!canOfferEvaluate(data) || !enough) return;
    setBusy(true);
    setErr(null);
    try {
      const answer = await api.evaluate(transferId); // body: the bare transfer id
      const failed = answer && typeof answer === 'object' && (answer as { success?: boolean }).success === false;
      if (failed) {
        setErr((answer as { errorMessage?: string }).errorMessage ?? t('errorGeneric'));
        return;
      }
      setResult(parseEvaluation(answer));
      setEvaluated(true);
      setAsk(false);
      toast.show(t('x_evDone'));
      onSpent?.();
    } catch (e) {
      setErr(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  }

  if (info.loading && !info.data) return null;
  if (info.error || !data) return null; // the evaluation is optional: no error card inside the bid sheet

  return (
    <>
      {isDone && !shown && (
        <p>
          <span className="chip ok">{t('x_evDone')}</span> <span className="muted">{t('x_evNoData')}</span>
        </p>
      )}
      {isDone && shown && <Revealed data={shown} price={price} />}
      {!isDone && canOfferEvaluate(data) && (
        <button type="button" className="btn" aria-haspopup="dialog" onClick={() => { setErr(null); setAsk(true); }}>
          {t('x_evButton', { cost: fmtNumber(data.cost, lang) })}
        </button>
      )}
      {!isDone && !data.evaluatable && data.reason && <p className="muted">{t('x_evNot', { why: data.reason })}</p>}

      <Sheet
        open={ask}
        onClose={() => !busy && setAsk(false)}
        title={t('x_evConfirmTitle')}
        footer={
          <>
            {err && (
              <Notice tone="bad">
                <span>{err}</span>
              </Notice>
            )}
            <button type="button" className="btn block" onClick={() => setAsk(false)} disabled={busy}>
              {t('cancel')}
            </button>
            <button type="button" className="btn primary block" disabled={busy || !enough} onClick={() => void run()}>
              {busy ? t('saving') : t('x_evGo', { cost: fmtNumber(cost, lang) })}
            </button>
          </>
        }
      >
        <p>{t('x_evConfirmBody')}</p>
        <dl className="facts">
          <dt>{t('x_evCost')}</dt>
          <dd data-testid="ev-cost">{fmtNumber(cost, lang)}</dd>
          <dt>{t('x_evFunds')}</dt>
          <dd data-testid="ev-funds">{t('x_evFundsAfter', { funds: fmtNumber(funds, lang), after: fmtNumber(funds - cost, lang) })}</dd>
        </dl>
        {!enough && <Notice tone="warn">{t('x_evNoFunds')}</Notice>}
      </Sheet>
    </>
  );
}
