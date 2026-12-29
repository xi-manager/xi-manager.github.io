// Jovens: academy investment + talent type (saveYouthAcademy, VERIFIED) and promoting a youth player (promoteYouth, VERIFIED).
import { useEffect, useMemo, useState } from 'react';
import { api, type EconomyModel } from '../api';
import { PlayerCard } from '../components/PlayerCard';
import { EmptyState, ErrorState, Notice, SaveBar, Segmented, Sheet, Skeleton, errorMessage, useToast } from '../components/ui';
import { fmtDateTime, fmtNumber } from '../domain/format';
import { PROMOTE_COST, SQUAD_LIMIT, parseYouth, promoteBlock, promoteBody, saveYouthBody, type YouthEntry } from '../domain/youth';
import { useI18n } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';

interface Loaded {
  raw: unknown;
  economy: EconomyModel | null;
  squadCount: number | null;
}

export function Youth() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const { session } = useSession();
  const [inv, setInv] = useState(0);
  const [talent, setTalent] = useState(0);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [promoting, setPromoting] = useState<YouthEntry | null>(null);
  const [promoteBusy, setPromoteBusy] = useState(false);
  const [promoteError, setPromoteError] = useState<string | null>(null);
  const [confirmInv, setConfirmInv] = useState(false); // U1: the recurring cost of a new investment level is confirmed before it is saved

  const q = useAsync<Loaded>(async () => {
    const [raw, economy, squad] = await Promise.all([api.youth(), api.economy().catch(() => null), api.squad().catch(() => null)]);
    return { raw, economy, squadCount: squad ? squad.playerList.length : null };
  }, [session.activeTeamId]);
  const data = useMemo(() => parseYouth(q.data?.raw), [q.data]);
  useEffect(() => {
    if (data) {
      setInv(data.investmentId);
      setTalent(data.talentTypeId);
    }
  }, [data]);

  if (q.loading && !q.data) return <Skeleton rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (!data) return <Notice>{t('dataNotShown', { what: t('youthTitle') })}</Notice>;

  const dirty = inv !== data.investmentId || talent !== data.talentTypeId;
  const balance = q.data?.economy?.balance ?? null;
  const squadCount = q.data?.squadCount ?? null;
  const level = data.investmentLevels.find((l) => l.id === inv);

  async function save() {
    const body = saveYouthBody(q.data?.raw, inv, talent);
    if (!body) return;
    setSaving(true);
    setServerError(null);
    try {
      const res = await api.saveYouthAcademy(body);
      if (res.success) {
        toast.show(t('ySaved'));
        setConfirmInv(false);
        q.reload();
      } else {
        const msg = res.errorMessage || t('errorGeneric');
        setServerError(msg); // also shown inside the sheet (a modal sheet sits above the toast)
        toast.show(msg, 'bad');
      }
    } catch (e) {
      const msg = errorMessage(e, t);
      setServerError(msg);
      toast.show(msg, 'bad');
    } finally {
      setSaving(false);
    }
  }

  async function promote() {
    if (!promoting) return;
    setPromoteBusy(true);
    setPromoteError(null);
    try {
      const res = await api.promoteYouth(promoteBody(promoting.player.playerId));
      if (res.success) {
        toast.show(t('yPromoted', { name: promoting.player.name.fullName }));
        setPromoting(null);
        q.reload();
      } else {
        setPromoteError(res.errorMessage || t('errorGeneric')); // inside the sheet: a modal sits above the toast
      }
    } catch (e) {
      setPromoteError(errorMessage(e, t));
    } finally {
      setPromoteBusy(false);
    }
  }

  const block = promoteBlock(squadCount, balance, SQUAD_LIMIT);
  const costsMoney = inv !== data.investmentId && !!level && level.amount > 0; // a new, paid level: ask first. Going back to a free level or changing only the talent saves at once

  return (
    <>
      <section className="card" aria-labelledby="ya-h">
        <h2 id="ya-h">{t('yAcademy')}</h2>
        <div className="row wrap">
          <span className="chip info">{t('yLevel', { n: data.level })}</span>
        </div>
        {data.latestTalentText && (
          <p>
            <span className="muted">{t('yLatest')}: </span>
            {data.latestTalentText}
          </p>
        )}
      </section>

      <section className="card" aria-labelledby="yi-h">
        <h2 id="yi-h">{t('yInvest')}</h2>
        <p className="muted">{t('yInvestHelp')}</p>
        <fieldset className="levels">
          <legend className="lbl">{t('yInvestCost')}</legend>
          {data.investmentLevels.map((l) => (
            <label key={l.id} className={`levelopt${l.id === inv ? ' on' : ''}`}>
              <input type="radio" name="invest" value={l.id} checked={l.id === inv} onChange={() => setInv(l.id)} />
              <span>
                <b>{l.amount > 0 ? fmtNumber(l.amount, lang) : l.amountText || '0'}</b>
                <span className="muted"> {l.id === 0 ? '' : `(${l.amountText})`}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {data.talentTypes.length > 0 && (
          <>
            <Segmented<number>
              legend={t('yTalent')}
              value={talent}
              onChange={setTalent}
              options={data.talentTypes.map((x) => ({ value: x.id, label: x.shortName || x.fullName }))}
            />
            <p className="muted">{t('yTalentHelp')}</p>
          </>
        )}
        <Notice>{t('yChargedLater')}</Notice>
        {level && level.amount > 0 && <p className="muted">{t('yInvestCost')}: {fmtNumber(level.amount, lang)}</p>}
        {serverError && (
          <Notice tone="bad">
            <span data-testid="server-error">{serverError}</span>
          </Notice>
        )}
      </section>

      <section className="card" aria-labelledby="yw-h">
        <h2 id="yw-h">{t('yWaiting')}</h2>
        {data.youths.length === 0 ? (
          <EmptyState title={t('yNone')} help={t('yNoneHelp')} />
        ) : (
          <div className="stack">
            {data.youths.map((y) => (
              <PlayerCard
                key={y.player.playerId}
                variant="row"
                compactStats
                player={y.player}
                extra={<span className="muted">{t('yDeadline', { date: y.deadline ? fmtDateTime(y.deadline, lang) : '?' })}</span>}
                end={
                  <button
                    type="button"
                    className="btn primary"
                    aria-haspopup="dialog"
                    aria-label={t('yPromoteTitle', { name: y.player.name.fullName })}
                    onClick={() => {
                      setPromoteError(null);
                      setPromoting(y);
                    }}
                  >
                    {t('yPromote')}
                  </button>
                }
              />
            ))}
          </div>
        )}
      </section>

      <SaveBar
        dirty={dirty}
        saving={saving}
        onSave={() => {
          if (costsMoney) {
            setServerError(null);
            setConfirmInv(true);
          } else void save();
        }}
        onDiscard={() => {
          setInv(data.investmentId);
          setTalent(data.talentTypeId);
          setServerError(null);
        }}
      />

      <Sheet
        open={confirmInv}
        onClose={() => !saving && setConfirmInv(false)}
        title={t('r16_yConfirmTitle')}
        footer={
          <>
            {serverError && (
              <Notice tone="bad">
                <span>{serverError}</span>
              </Notice>
            )}
            <button type="button" className="btn primary block" disabled={saving} onClick={() => void save()}>
              {saving ? t('saving') : t('r16_yConfirmGo', { n: fmtNumber(level?.amount ?? 0, lang) })}
            </button>
            <button type="button" className="btn block" autoFocus disabled={saving} onClick={() => setConfirmInv(false)}>
              {t('cancel')}
            </button>
          </>
        }
      >
        <p>{t('r16_yConfirmBody', { n: fmtNumber(level?.amount ?? 0, lang) })}</p>
        <Notice>{t('yChargedLater')}</Notice>
      </Sheet>

      <Sheet
        open={promoting !== null}
        onClose={() => setPromoting(null)}
        title={promoting ? t('yPromoteTitle', { name: promoting.player.name.fullName }) : ''}
        footer={
          <>
            <button type="button" className="btn primary block" disabled={promoteBusy || block !== null} onClick={() => void promote()}>
              {t('yConfirm', { n: fmtNumber(PROMOTE_COST, lang) })}
            </button>
            <button type="button" className="btn block" onClick={() => setPromoting(null)}>
              {t('cancel')}
            </button>
          </>
        }
      >
        {promoting && (
          <>
            <PlayerCard variant="row" compactStats player={promoting.player} />
            <p>{t('yPromoteCost', { n: fmtNumber(PROMOTE_COST, lang) })}</p>
            <p className="muted">{t('yDeadline', { date: promoting.deadline ? fmtDateTime(promoting.deadline, lang) : '?' })}</p>
            {squadCount !== null && <p className="muted">{t('ySquadAfter', { a: squadCount, b: squadCount + 1 })}</p>}
            {balance !== null && <p className="muted">{t('yFundsNow', { n: fmtNumber(balance, lang) })}</p>}
            {block === 'funds' && <Notice tone="bad">{t('yBlockFunds', { n: fmtNumber(balance ?? 0, lang) })}</Notice>}
            {block === 'limit' && <Notice tone="bad">{t('yBlockLimit')}</Notice>}
            {promoteError && (
              <Notice tone="bad">
                <span data-testid="promote-error">{promoteError}</span>
              </Notice>
            )}
          </>
        )}
      </Sheet>
    </>
  );
}
