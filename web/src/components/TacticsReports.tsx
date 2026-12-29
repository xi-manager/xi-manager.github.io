// Tactics reports of the opponent's played games (35 000 game money each): the confirmation sheet, both sides in plain language,
// and the summary over the bought games. Facts only: no advice on what beats them.
import { useEffect, useState } from 'react';
import { api } from '../api';
import { fmtNumber } from '../domain/format';
import { TACTICS_REPORT_PRICE, canBuyReport, parseGameReports, reportLines, type GameReports, type ReportLine, type ReportSummary } from '../domain/tacticsReport';
import { useI18n, type Key } from '../i18n';
import { useAsync } from '../state/hooks';
import { Notice, Sheet, errorMessage, useToast } from './ui';

const ROW_LABEL: Record<ReportLine['key'], Key> = {
  formation: 'x_tqRowFormation',
  playStyle: 'x_tqRowPlayStyle',
  aggression: 'x_tqRowAggression',
  offence: 'x_tqRowOffence',
  defence: 'x_tqRowDefence',
  pressure: 'x_tqRowPressure',
  longball: 'x_tqRowLongball',
  offsideTrap: 'x_tqRowOffside',
  cheat: 'x_tqRowCheat',
};

function Cell({ line }: { line: ReportLine }) {
  const { t } = useI18n();
  if (line.on !== null) {
    return (
      <>
        <span aria-hidden="true">{line.on ? '✓ ' : '– '}</span>
        <b>{line.on ? t('x_tqYes') : t('x_tqNo')}</b>
      </>
    );
  }
  if (line.text === null) return <span className="muted">{t('x_tqNoData')}</span>;
  if (line.key === 'formation') return <b>{line.text}</b>;
  return <b>{t('x_tqLevel', { n: line.text })}</b>;
}

/** Both sides' tactics of one game, as a real table (one row per tactic). */
export function ReportTable({ reports, homeName, awayName }: { reports: GameReports; homeName: string; awayName: string }) {
  const { t } = useI18n();
  const home = reportLines(reports.home);
  const away = reportLines(reports.away);
  return (
    <div className="table-wrap">
      <table className="cmp x-report" aria-label={t('x_tqTableLabel', { home: homeName, away: awayName })}>
        <thead>
          <tr>
            <th scope="col">
              <span className="vh">{t('x_tqRowLabel')}</span>
            </th>
            <th scope="col">{homeName}</th>
            <th scope="col">{awayName}</th>
          </tr>
        </thead>
        <tbody>
          {home.map((line, i) => (
            <tr key={line.key}>
              <th scope="row">{t(ROW_LABEL[line.key])}</th>
              <td>
                <Cell line={line} />
              </td>
              <td>
                <Cell line={away[i]} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** "Formação mais usada: 4-4-2 (3 de 4)", "usa pressão em 3 de 5": only what the bought reports say about the listed team. */
export function ReportSummaryView({ summary, teamName }: { summary: ReportSummary; teamName: string }) {
  const { t } = useI18n();
  if (summary.bought === 0) return <p className="muted">{t('x_tqSummaryNone')}</p>;
  const uses: { key: Key; n: number; of: number }[] = [
    { key: 'x_tqUsePressure', n: summary.pressure, of: summary.known.pressure },
    { key: 'x_tqUseLongball', n: summary.longball, of: summary.known.longball },
    { key: 'x_tqUseOffside', n: summary.offsideTrap, of: summary.known.offsideTrap },
    { key: 'x_tqUseCheat', n: summary.cheat, of: summary.known.cheat },
  ];
  return (
    <section className="stack x-summary" aria-labelledby="x-tq-sum">
      <h3 id="x-tq-sum">{t('x_tqSummaryTitle', { team: teamName })}</h3>
      <p className="muted">{t('x_tqSummaryBought', { n: summary.bought, total: summary.total })}</p>
      <ul className="plainlist">
        {summary.formation && <li>{t('x_tqMostFormation', { f: summary.formation.value, n: summary.formation.count, total: summary.bought })}</li>}
        {summary.playStyle && <li>{t('x_tqMostPlayStyle', { v: summary.playStyle.value, n: summary.playStyle.count, total: summary.bought })}</li>}
        {summary.aggression && <li>{t('x_tqMostAggression', { v: summary.aggression.value, n: summary.aggression.count, total: summary.bought })}</li>}
        {uses.filter((u) => u.of > 0).map((u) => (
          <li key={u.key}>{t(u.key, { n: u.n, total: u.of })}</li>
        ))}
      </ul>
      <p className="muted">{t('x_tqFactsOnly')}</p>
    </section>
  );
}

export interface BuyTarget {
  gameId: number;
  homeName: string;
  awayName: string;
}

/** Confirmation of the purchase: price and funds before / after. Nothing is sent before the single "Comprar" button. */
export function BuyReportSheet({ target, onClose, onBought }: { target: BuyTarget | null; onClose: () => void; onBought: (gameId: number, reports: GameReports | null) => void }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const eco = useAsync(async () => (target ? api.economy() : null), [target?.gameId]);
  useEffect(() => {
    setErr(null);
  }, [target?.gameId]);
  const funds = eco.data ? eco.data.balance : null;
  const price = TACTICS_REPORT_PRICE;
  const ok = canBuyReport(funds, price);

  async function buy() {
    if (!target || !ok) return;
    setBusy(true);
    setErr(null);
    try {
      const answer = await api.buyTacticsReport(target.gameId); // body: the bare game id
      const failed = answer && typeof answer === 'object' && (answer as { success?: boolean }).success === false;
      if (failed) {
        setErr((answer as { errorMessage?: string }).errorMessage ?? t('errorGeneric'));
        return;
      }
      toast.show(t('x_tqDone'));
      onBought(target.gameId, parseGameReports(answer));
    } catch (e) {
      setErr(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={target !== null}
      onClose={onClose}
      title={t('x_tqConfirmTitle')}
      footer={
        <>
          {err && (
            <Notice tone="bad">
              <span>{err}</span>
            </Notice>
          )}
          <button type="button" className="btn block" onClick={onClose}>
            {t('cancel')}
          </button>
          <button type="button" className="btn primary block" disabled={!ok || busy} onClick={() => void buy()}>
            {busy ? t('saving') : t('x_tqGo', { n: fmtNumber(price, lang) })}
          </button>
        </>
      }
    >
      {target && (
        <>
          <p>{t('x_tqConfirmBody', { home: target.homeName, away: target.awayName })}</p>
          <dl className="facts">
            <dt>{t('x_tqPrice')}</dt>
            <dd data-testid="tq-price">{fmtNumber(price, lang)}</dd>
            <dt>{t('x_tqFunds')}</dt>
            <dd data-testid="tq-funds">{funds === null ? (eco.loading ? '…' : '?') : t('x_tqFundsAfter', { funds: fmtNumber(funds, lang), after: fmtNumber(funds - price, lang) })}</dd>
          </dl>
          {funds !== null && !ok && <Notice tone="warn">{t('x_tqNoFunds')}</Notice>}
          {eco.error && <Notice tone="warn">{t('x_tqFundsFail')}</Notice>}
        </>
      )}
    </Sheet>
  );
}
