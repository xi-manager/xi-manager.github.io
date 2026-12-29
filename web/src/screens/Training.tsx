// Plantel > Treino: send 1-18 of MY players to the training camp (trainPlayer, VERIFIED 2026-12-29).
// Body = a JSON ARRAY of playerIds; cost = squad.trainingCost per player (game money); answer {success, resultObjects:{boostDate}}.
// Only players of the active team are listed; the selection can never cost more than the funds.
import { useMemo, useState } from 'react';
import { api, type EconomyModel, type SquadModel } from '../api';
import { PlayerCard } from '../components/PlayerCard';
import { EmptyState, ErrorState, Notice, Sheet, Skeleton, errorMessage, useToast } from '../components/ui';
import { fmtDateTime, fmtNumber } from '../domain/format';
import { TRAIN_MAX, activeOrder, boostDateOf, saveOrder, selectBlock, totalCost, trainBody } from '../domain/training';
import { useI18n } from '../i18n';
import { useAsync, useNow } from '../state/hooks';
import { useSession } from '../state/session';

interface Loaded {
  squad: SquadModel;
  economy: EconomyModel | null;
}

export function Training() {
  const { session } = useSession();
  return <TrainingScreen key={session.activeTeamId ?? 0} teamId={session.activeTeamId ?? 0} />;
}

function TrainingScreen({ teamId }: { teamId: number }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const now = useNow(30_000);
  const [sel, setSel] = useState<number[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(0);
  const q = useAsync<Loaded>(async () => {
    const [squad, economy] = await Promise.all([api.squad(), api.economy().catch(() => null)]);
    return { squad, economy };
  }, [teamId]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const order = useMemo(() => activeOrder(teamId, now), [teamId, now, saved]);

  if (q.loading && !q.data) return <Skeleton rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (!q.data) return <EmptyState title={t('trNoPlayers')} help={t('trNoPlayersHelp')} />;
  const { squad, economy } = q.data;
  const players = squad.playerList;
  if (players.length === 0) return <EmptyState title={t('trNoPlayers')} help={t('trNoPlayersHelp')} />;

  const cost = typeof squad.trainingCost === 'number' && squad.trainingCost > 0 ? squad.trainingCost : null;
  const funds = economy ? economy.balance : null;
  const total = cost === null ? 0 : totalCost(sel.length, cost);
  const nextBlock = selectBlock(sel.length, cost, funds);
  const after = funds === null ? null : funds - total;
  const own = players.map((p) => p.playerId);
  const money = (n: number) => fmtNumber(n, lang);

  const toggle = (id: number, on: boolean) => setSel((s) => (on ? (s.includes(id) ? s : [...s, id]) : s.filter((x) => x !== id)));

  async function order_() {
    if (cost === null) return;
    setBusy(true);
    setErr(null);
    try {
      const body = trainBody(sel, own); // the JSON array of ids, own players only
      const res = await api.trainPlayer(body);
      if (res.success) {
        const boost = boostDateOf(res);
        if (boost) saveOrder(teamId, { until: boost, players: sel.length });
        setSaved((n) => n + 1);
        toast.show(boost ? t('trOk', { date: fmtDateTime(boost, lang) }) : t('trOkNoDate'));
        setSel([]);
        setConfirm(false);
        q.reload(); // funds and form are read again
      } else setErr(res.errorMessage || res.infoMessage || t('errorGeneric')); // the game text, verbatim, inside the sheet
    } catch (e) {
      setErr(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  }

  const blockText = nextBlock === 'funds' ? t('trBlockedFunds') : nextBlock === 'max' ? t('trBlockedMax', { n: TRAIN_MAX }) : '';

  return (
    <>
      <section className="card" aria-labelledby="tr-h">
        <h2 id="tr-h">{t('trTitle')}</h2>
        {order && (
          <p>
            <span className="chip ok" data-testid="tr-chip">
              {t('trChip')}
            </span>{' '}
            <span className="muted">{t('trChipUntil', { date: fmtDateTime(order.until, lang) })}</span>
          </p>
        )}
        {cost === null ? <Notice tone="warn">{t('trNoCost')}</Notice> : <p className="muted">{t('trIntro', { cost: money(cost) })}</p>}
        {typeof squad.trainingDuration === 'number' && <p className="muted">{t('trDuration', { n: squad.trainingDuration })}</p>}
        <p className="muted">{t('trOwnOnly')}</p>
        <div className="row between">
          <span className="muted">{t('trFunds', { n: funds === null ? '?' : money(funds) })}</span>
          <b data-testid="tr-total" aria-live="polite">
            {t('trSelected', { n: sel.length, max: TRAIN_MAX, total: money(total) })}
          </b>
        </div>
        {funds !== null && cost !== null && funds < cost && <Notice tone="warn">{t('trNoFunds')}</Notice>}
        {blockText && sel.length > 0 && (
          <p id="tr-block" className="muted" data-testid="tr-block">
            {blockText}
          </p>
        )}
      </section>

      <ul className="trainlist" aria-label={t('trTitle')}>
        {players.map((p) => {
          const on = sel.includes(p.playerId);
          const disabled = cost === null || (!on && nextBlock !== null);
          return (
            <li key={p.playerId}>
              <PlayerCard
                player={p}
                variant="row"
                end={
                  <label className="trainsel">
                    <input type="checkbox" checked={on} disabled={disabled} aria-describedby={disabled && !on ? 'tr-block' : undefined} aria-label={t('trSelect', { name: p.name.fullName })} onChange={(e) => toggle(p.playerId, e.target.checked)} />
                  </label>
                }
              />
            </li>
          );
        })}
      </ul>

      <div className="trainbar">
        <button type="button" className="btn" disabled={sel.length === 0 || busy} onClick={() => setSel([])}>
          {t('trClear')}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={sel.length === 0 || cost === null || busy || (after !== null && after < 0)}
          onClick={() => {
            setErr(null);
            setConfirm(true);
          }}
        >
          {sel.length > 0 ? t('trOrderN', { n: sel.length }) : t('trOrder')}
        </button>
      </div>

      <Sheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('trConfirmTitle')}
        footer={
          <button type="button" className="btn primary block" disabled={busy || sel.length === 0 || cost === null || (after !== null && after < 0)} onClick={() => void order_()}>
            {busy ? t('r16_paying') : t('trConfirmGo', { total: money(total) })}
          </button>
        }
      >
        {cost !== null && <p>{t('trConfirmBody', { n: sel.length, cost: money(cost), total: money(total), after: after === null ? '?' : money(after) })}</p>}
        <ul className="trainpick">
          {players
            .filter((p) => sel.includes(p.playerId))
            .map((p) => (
              <li key={p.playerId}>{p.name.fullName}</li>
            ))}
        </ul>
        {err && (
          <div className="notice bad" role="alert" data-testid="tr-error">
            {err}
          </div>
        )}
      </Sheet>
    </>
  );
}
