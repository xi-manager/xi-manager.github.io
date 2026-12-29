// Conta > A minha equipa: name, arena, fan club (updateTeam, VERIFIED 2026-12-29) and the admin inbox of name requests.
// Arena and fan club apply at once. A NEW name is an application to the league admin (in a public league that is not the owner).
// Shield / kit editing is deliberately absent (it may cost X-Coins).
import { useEffect, useId, useState } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { api } from '../api';
import { answerBody, anyChange, changesOf, formOf, parseApplications, parseTeamInfo, readUpdate, teamIssues, updateBody, type NameApplication, type TeamForm, type TeamInfo } from '../domain/teamEditor';
import { useI18n } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';
import { ErrorState, Notice, Sheet, Skeleton, errorMessage, useToast } from './ui';

type Msg = { tone: 'ok' | 'bad'; text: string; gameText?: string } | null;

function Field({ label, value, onChange, disabled, describedBy }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean; describedBy?: string }) {
  const id = useId();
  return (
    <div className="field">
      <label className="lbl" htmlFor={id}>
        {label}
      </label>
      <input id={id} type="text" value={value} disabled={disabled} aria-describedby={describedBy} autoComplete="off" onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function TeamEditor() {
  const { t } = useI18n();
  const toast = useToast();
  const inRouter = useInRouterContext();
  const { session } = useSession();
  const q = useAsync<TeamInfo | null>(async () => parseTeamInfo(await api.editTeam()), [session.activeTeamId]);
  const info = q.data ?? null;
  const [form, setForm] = useState<TeamForm | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  useEffect(() => {
    if (info) setForm(formOf(info));
  }, [info]);

  if (q.loading && !q.data) return <Skeleton rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.reload} />;
  if (!info || !form) return <Notice>{t('teUnavailable')}</Notice>;

  const changes = changesOf(info, form);
  const issues = teamIssues(info, form);
  const blocking = issues.filter((i) => i !== 'nameLocked');
  const canSave = anyChange(changes) && issues.length === 0 && !busy;
  const nameWhy = info.nameChangeAllowed ? '' : info.nameChangeReason ? t('teNameLocked', { reason: info.nameChangeReason }) : t('teNameLockedNoReason');

  async function submit() {
    if (!form) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.updateTeam(updateBody(form)); // {name, arena, fanclub}: all three, always
      const r = readUpdate(res, changes.name);
      if (r.kind === 'ok') {
        setMsg({ tone: 'ok', text: t('teSaved') });
        toast.show(t('teSaved'));
      } else if (r.kind === 'requested') {
        setMsg({ tone: 'ok', text: t('teRequested'), gameText: r.message || undefined });
        toast.show(t('teRequested'));
      } else setMsg({ tone: 'bad', text: r.message || t('errorGeneric') }); // the game text, verbatim
      setConfirm(false);
      q.reload();
    } catch (e) {
      setMsg({ tone: 'bad', text: errorMessage(e, t) });
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby="te-h">
      <h2 id="te-h">{t('teTitle')}</h2>
      <form
        className="teamform"
        onSubmit={(e) => {
          e.preventDefault();
          if (!canSave) return;
          if (changes.name) setConfirm(true);
          else void submit();
        }}
      >
        <Field label={t('teName')} value={form.name} onChange={(v) => setForm({ ...form, name: v })} disabled={!info.nameChangeAllowed} describedBy="te-name-why" />
        <p id="te-name-why" className="muted" data-testid="te-name-why">
          {nameWhy}
        </p>
        <Field label={t('teArena')} value={form.arena} onChange={(v) => setForm({ ...form, arena: v })} />
        <Field label={t('teFanclub')} value={form.fanclub} onChange={(v) => setForm({ ...form, fanclub: v })} />
        <p className="muted">{t('teRule')}</p>
        {blocking.length > 0 && anyChange(changes) && (
          <Notice tone="warn">{t('teEmpty')}</Notice>
        )}
        {msg && (
          <div role={msg.tone === 'bad' ? 'alert' : 'status'} className={`notice ${msg.tone === 'ok' ? 'ok' : 'bad'}`} data-testid="te-msg">
            <span>{msg.text}</span>
            {msg.gameText && <span className="muted"> {t('spGameSaid', { text: msg.gameText })}</span>}
          </div>
        )}
        <button type="submit" className="btn primary block" disabled={!canSave}>
          {busy ? t('teSaving') : t('teSave')}
        </button>
      </form>
      <p className="muted">
        {t('teNoShield')}{' '}
        {inRouter ? <Link to="/office/identity">{t('x_tabIdentity')}</Link> : <a href="/office/identity">{t('x_tabIdentity')}</a>}
      </p>

      <Sheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('teConfirmTitle')}
        footer={
          <button type="button" className="btn primary block" disabled={busy} onClick={() => void submit()}>
            {busy ? t('teSaving') : t('teConfirmGo')}
          </button>
        }
      >
        <p>{t('teConfirmBody', { name: form.name.trim() })}</p>
      </Sheet>
    </section>
  );
}

/** Name requests of the teams of a league where the owner is the admin. Hidden when the game has no such list for this team. */
export function NameInbox() {
  const { t } = useI18n();
  const toast = useToast();
  const { session } = useSession();
  const q = useAsync<NameApplication[] | null>(async () => {
    try {
      return parseApplications(await api.leagueAdmin(0));
    } catch {
      return null; // not an admin here (or the call is refused): the inbox simply is not shown
    }
  }, [session.activeTeamId]);
  const [busy, setBusy] = useState<number | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  if (!q.data) return null;
  const apps = q.data;

  async function answer(app: NameApplication, accepted: boolean) {
    setBusy(app.id);
    setMsg(null);
    try {
      const res = await api.answerTeamNameChange(answerBody(app, accepted)); // the object as received + accepted
      if (res.success) {
        setMsg({ tone: 'ok', text: t('adDone') });
        toast.show(t('adDone'));
        q.reload();
      } else setMsg({ tone: 'bad', text: res.errorMessage || res.infoMessage || t('errorGeneric') });
    } catch (e) {
      setMsg({ tone: 'bad', text: errorMessage(e, t) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card" aria-labelledby="ad-h">
      <h2 id="ad-h">{t('adTitle')}</h2>
      <p className="muted">{t('adIntro')}</p>
      {msg && (
        <div role={msg.tone === 'bad' ? 'alert' : 'status'} className={`notice ${msg.tone === 'ok' ? 'ok' : 'bad'}`} data-testid="ad-msg">
          {msg.text}
        </div>
      )}
      {apps.length === 0 ? (
        <p className="muted">{t('adEmpty')}</p>
      ) : (
        <ul className="adminlist">
          {apps.map((a, i) => (
            <li key={`${a.id}-${i}`} className="adminrow" data-testid="ad-row">
              <b>{a.currentName || a.team ? t('adItem', { team: a.team || a.currentName, from: a.currentName, to: a.newName }) : t('adItemNoFrom', { to: a.newName })}</b>
              {a.accepted ? (
                <span className="chip ok">{t('adAccepted')}</span>
              ) : (
                <div className="btns">
                  <button type="button" className="btn primary" disabled={busy !== null} aria-label={t('adApproveFor', { to: a.newName })} onClick={() => void answer(a, true)}>
                    {t('adApprove')}
                  </button>
                  <button type="button" className="btn" disabled={busy !== null} aria-label={t('adRejectFor', { to: a.newName })} onClick={() => void answer(a, false)}>
                    {t('adReject')}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
