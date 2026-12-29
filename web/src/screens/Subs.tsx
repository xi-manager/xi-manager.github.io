import { useEffect, useId, useMemo, useState } from 'react';
import { api, type Game, type Player } from '../api';
import { PlayerCard } from '../components/PlayerCard';
import { EmptyState, ErrorState, Notice, SaveBar, Sheet, Skeleton, Switch, errorMessage, useToast } from '../components/ui';
import { fmtDateTime } from '../domain/format';
import { COND_TYPES, SUB_MINUTES, benchPlayers, editOf, isVerifiedCond, parseSubs, realPlayers, sameEdit, sortSubs, subsBody, validateAll, validateSub, xiPlayers, type PlannedSub, type SubIssue, type SubsEdit, type SubsModel } from '../domain/subs';
import { useI18n, type Key } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';

const COND_KEY: Record<number, Key> = { 0: 'condAlways', 1: 'condLead2', 2: 'condLead', 3: 'condDrawBetter', 4: 'condDraw', 5: 'condDrawWorse', 6: 'condLosing', 7: 'condLosing2' };

interface Loaded {
  game: Game;
  model: SubsModel;
}

/** Plantel > Substituições: the planned changes of the next game (whole-model write, verified: add / clear a sub persisted). */
export function Subs() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const { session } = useSession();
  const teamId = session.activeTeamId ?? 0;
  const [edit, setEdit] = useState<SubsEdit | null>(null);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ index: number | null; sub: PlannedSub } | null>(null);

  const q = useAsync<Loaded | null>(async () => {
    const tac = await api.tactics();
    const game = tac.game;
    if (!game) return null;
    const model = parseSubs(await api.substitutions(game.gameId));
    if (!model) throw new Error(t('dataNotShown', { what: t('tabSubs') }));
    return { game, model };
  }, [teamId]);

  const model = q.data?.model ?? null;
  useEffect(() => {
    if (model) setEdit(editOf(model));
  }, [model]);

  const players = useMemo(() => (model ? realPlayers(model) : []), [model]);
  const byId = useMemo(() => new Map(players.map((p) => [p.playerId, p])), [players]);
  const issues = useMemo(() => (model && edit ? validateAll(edit.subs, model) : []), [model, edit]);
  const hasIssues = issues.some((i) => i.length > 0);
  const dirty = !!model && !!edit && !sameEdit(edit, editOf(model));

  if (q.loading && !q.data) return <Skeleton rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (!q.data || !model) return <EmptyState title={t('noUpcoming')} help={t('subsNoGameHelp')} />;
  if (!edit) return <Skeleton rows={3} />;
  const { game } = q.data;
  const subs = sortSubs(edit.subs);
  const xi = xiPlayers(model);
  const bench = benchPlayers(model);

  async function save() {
    if (!model || !edit) return;
    setSaving(true);
    setServerError(null);
    try {
      const res = await api.updateSubstitutions(subsBody(model, edit));
      if (res.success) {
        toast.show(t('subsSaved'));
        q.reload();
      } else {
        const msg = res.errorMessage || t('errorGeneric');
        setServerError(msg); // verbatim, in the page: a toast alone is easy to miss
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

  const setList = (list: PlannedSub[]) => setEdit({ ...edit, subs: list });
  const removeSub = (s: PlannedSub) => setList(edit.subs.filter((x) => x !== s));

  return (
    <>
      <section className="card" aria-labelledby="sb-h">
        <h2 id="sb-h">{t('subsTitle')}</h2>
        <p className="muted">{t('subsIntro')}</p>
        <p>
          <b>{t('subsGame', { home: game.homeTeam.name, away: game.awayTeam.name, date: fmtDateTime(game.date, lang) })}</b>
        </p>
      </section>

      <section className="card" aria-labelledby="sl-h">
        <div className="row between">
          <h2 id="sl-h">{t('subsListLabel')}</h2>
          <button
            type="button"
            className="btn primary"
            onClick={() => setEditor({ index: null, sub: { minute: 60, playerOutId: 0, playerInId: 0, type: 0 } })}
            disabled={xi.length === 0 || bench.length === 0}
          >
            {t('subsAdd')}
          </button>
        </div>
        {xi.length === 0 && <Notice tone="warn">{t('subsXiNone')}</Notice>}
        {xi.length > 0 && bench.length === 0 && <Notice tone="warn">{t('subsBenchNone')}</Notice>}
        {subs.length === 0 ? (
          <div className="empty-inline">
            <b>{t('subsEmpty')}</b>
            <span className="muted">{t('subsEmptyHelp')}</span>
          </div>
        ) : (
          <ol className="sublist" aria-label={t('subsListLabel')}>
            {subs.map((s, i) => {
              const out = byId.get(s.playerOutId);
              const inn = byId.get(s.playerInId);
              const idx = edit.subs.findIndex((x) => x.minute === s.minute && x.playerInId === s.playerInId && x.playerOutId === s.playerOutId);
              const rowIssues = idx >= 0 ? (issues[idx] ?? []) : [];
              const outName = out?.name.fullName ?? `#${s.playerOutId}`;
              const inName = inn?.name.fullName ?? `#${s.playerInId}`;
              return (
                <li key={`${s.minute}-${s.playerOutId}-${s.playerInId}-${i}`} className={`subrow${rowIssues.length > 0 ? ' bad' : ''}`}>
                  <div className="row wrap">
                    <span className="chip info">{t('subsMinuteN', { m: s.minute })}</span>
                    <span className={`chip${isVerifiedCond(s.type) ? '' : ' warn'}`}>
                      {t(COND_KEY[s.type] ?? 'issue_condition')}
                      {!isVerifiedCond(s.type) && ` (${t('condUnconfirmed')})`}
                    </span>
                    <span className="vh">{t('subsOutIn', { out: outName, in: inName })}</span>
                  </div>
                  <div className="subpair" aria-hidden="true">
                    {out ? <PlayerCard variant="compact" player={out} label={outName} /> : <span className="chip bad">{outName}</span>}
                    <span className="subarrow">→</span>
                    {inn ? <PlayerCard variant="compact" player={inn} label={inName} /> : <span className="chip bad">{inName}</span>}
                  </div>
                  {rowIssues.length > 0 && (
                    <ul className="issues" role="alert">
                      {rowIssues.map((k) => (
                        <li key={k}>{t(`issue_${k}` as Key)}</li>
                      ))}
                    </ul>
                  )}
                  <div className="row">
                    <button type="button" className="btn" onClick={() => setEditor({ index: idx, sub: { ...s } })} aria-label={`${t('subsEdit')}: ${t('subsOutIn', { out: outName, in: inName })}`}>
                      {t('subsEdit')}
                    </button>
                    <button type="button" className="btn ghost" onClick={() => removeSub(s)} aria-label={`${t('subsRemove')}: ${t('subsOutIn', { out: outName, in: inName })}`}>
                      {t('subsRemove')}
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <p className="muted">{t('subsNoLimit')}</p>
      </section>

      <section className="card" aria-labelledby="sa-h">
        <h2 id="sa-h">{t('subsAuto')}</h2>
        <Switch label={t('subsAutoSwitch')} hint={t('subsAutoHint')} checked={edit.automaticSubs} onChange={(v) => setEdit({ ...edit, automaticSubs: v })} />
        <Switch label={t('subsInjured')} hint={t('subsInjuredHint')} checked={edit.subSlighltyInjured} onChange={(v) => setEdit({ ...edit, subSlighltyInjured: v })} />
      </section>

      {serverError && (
        <Notice tone="bad">
          <span data-testid="server-error">{serverError}</span>
        </Notice>
      )}

      <SaveBar
        dirty={dirty}
        saving={saving}
        canSave={!hasIssues}
        onSave={() => void save()}
        onDiscard={() => {
          setEdit(editOf(model));
          setServerError(null);
        }}
        hint={hasIssues ? <span className="chip bad">{t('subsFixFirst')}</span> : undefined}
      />

      <SubEditor
        open={editor !== null}
        value={editor?.sub ?? null}
        isNew={editor?.index === null}
        model={model}
        others={edit.subs.filter((_, i) => i !== editor?.index)}
        xi={xi}
        bench={bench}
        onClose={() => setEditor(null)}
        onApply={(s) => {
          if (!editor) return;
          if (editor.index === null) setList([...edit.subs, s]);
          else setList(edit.subs.map((x, i) => (i === editor.index ? s : x)));
          setEditor(null);
        }}
      />
    </>
  );
}

function playerLabel(p: Player): string {
  return `${p.name.fullName} (${p.prefPlayPosition.shortName ?? '?'}, ${p.skill})`;
}

function SubEditor({ open, value, isNew, model, others, xi, bench, onClose, onApply }: { open: boolean; value: PlannedSub | null; isNew: boolean; model: SubsModel; others: PlannedSub[]; xi: Player[]; bench: Player[]; onClose: () => void; onApply: (s: PlannedSub) => void }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<PlannedSub>({ minute: 60, playerInId: 0, playerOutId: 0, type: 0 });
  const ids = { out: useId(), inn: useId(), min: useId(), cond: useId() };
  useEffect(() => {
    if (open && value) setDraft(value);
  }, [open, value]);
  const used = new Set(others.flatMap((o) => [o.playerInId, o.playerOutId]));
  const issues: SubIssue[] = draft.playerOutId && draft.playerInId ? validateSub(draft, others, model) : [];
  const ready = draft.playerOutId !== 0 && draft.playerInId !== 0 && issues.length === 0;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={isNew ? t('subsAdd') : t('subsEdit')}
      footer={
        <>
          <button type="button" className="btn primary block" disabled={!ready} onClick={() => onApply(draft)}>
            {isNew ? t('subsApply') : t('r16_subsUpdate')}
          </button>
          <button type="button" className="btn block" onClick={onClose}>
            {t('cancel')}
          </button>
        </>
      }
    >
      <div className="field">
        <label className="lbl" htmlFor={ids.out}>
          {t('subsOut')}
        </label>
        <select id={ids.out} className="r6-select" value={draft.playerOutId} onChange={(e) => setDraft({ ...draft, playerOutId: Number(e.target.value) })}>
          <option value={0}>{t('subsPick')}</option>
          {xi.map((p) => (
            <option key={p.playerId} value={p.playerId} disabled={used.has(p.playerId)}>
              {playerLabel(p)}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label className="lbl" htmlFor={ids.inn}>
          {t('subsIn')}
        </label>
        <select id={ids.inn} className="r6-select" value={draft.playerInId} onChange={(e) => setDraft({ ...draft, playerInId: Number(e.target.value) })}>
          <option value={0}>{t('subsPick')}</option>
          {bench.map((p) => (
            <option key={p.playerId} value={p.playerId} disabled={used.has(p.playerId)}>
              {playerLabel(p)}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label className="lbl" htmlFor={ids.min}>
          {t('subsMinute')}
        </label>
        <select id={ids.min} className="r6-select" value={draft.minute} onChange={(e) => setDraft({ ...draft, minute: Number(e.target.value) })}>
          {SUB_MINUTES.map((m) => (
            <option key={m} value={m}>
              {t('subsMinuteN', { m })}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label className="lbl" htmlFor={ids.cond}>
          {t('subsCondition')}
        </label>
        <select id={ids.cond} className="r6-select" value={draft.type} onChange={(e) => setDraft({ ...draft, type: Number(e.target.value) })}>
          {COND_TYPES.map((c) => (
            <option key={c} value={c}>
              {t(COND_KEY[c])}
              {isVerifiedCond(c) ? '' : ` (${t('condUnconfirmed')})`}
            </option>
          ))}
        </select>
        <p className="muted">{t('subsCondNote')}</p>
      </div>
      {issues.length > 0 && (
        <ul className="issues" role="alert">
          {issues.map((k) => (
            <li key={k}>{t(`issue_${k}` as Key)}</li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
