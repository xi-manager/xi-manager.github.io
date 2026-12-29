// "Começar a jogar" (/start): get a team without opening the original game (round 7c, docs/ux/BRIEF12.md).
// Phone-first, one decision per step: choose a path -> (league | search) -> team name -> confirmation sheet -> "Equipa criada".
// Four paths (the official league was verified live on 2026-12-29: applyTeam {name, leagueType: 1}, no leagueId): play now (public international league, applyTeam type 2), a private league of my own (createLeague), a friend's league (searchLeague + applyTeam type 0).
// Nothing that creates something is sent before the confirm button: these calls make a REAL team on the game account (verified, free, cannot be undone here).
import { useEffect, useId, useRef, useState, type MutableRefObject } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, api } from '../api';
import { ErrorState, Icon, Notice, Sheet, Skeleton, errorMessage, useToast } from '../components/ui';
import { fmtDate } from '../domain/format';
import {
  FRIENDS,
  INTERNATIONAL,
  MAX_TEAMS,
  NAME_MAX,
  PRIVATE_LEAGUE_TEAMS,
  applyBody,
  canAddTeam,
  canChoose,
  checkName,
  checkPassword,
  createBody,
  friendLeagues,
  officialBody,
  playLeagues,
  readCreated,
  readNameCheck,
  searchQuery,
  shareText,
  type JoinType,
  type NameCheck,
  type PlayLeague,
} from '../domain/start';
import { useI18n, type Key } from '../i18n';
import { useAsync } from '../state/hooks';
import { useSession } from '../state/session';

type Step = 'choose' | 'leagues' | 'friendSearch' | 'playForm' | 'privForm' | 'officialForm';
type Kind = 'play' | 'friend' | 'private' | 'official';

interface Done {
  team: string;
  leagueName: string;
  leagueId: number | null;
  kind: Kind;
  /** null while the new team is being made the active one */
  active: boolean | null;
}

const NAME_ISSUE: Record<'empty' | 'short' | 'long' | 'chars', Key> = { empty: 'y_stNameEmpty', short: 'y_stNameShort', long: 'y_stNameLong', chars: 'y_stNameChars' };
const SEARCH_ISSUE: Record<'short' | 'long' | 'chars', Key> = { short: 'y_stSearchShort', long: 'y_stSearchLong', chars: 'y_stSearchChars' };
type HeadRef = MutableRefObject<HTMLElement | null>;
/** ref callback that remembers the heading of the current step (so focus can move there) */
const attach = (r: HeadRef) => (el: HTMLElement | null) => {
  r.current = el;
};

/** Text field with live validation (message under the field, never colour only). */
function NameField({ label, value, onChange, check, help, autoFocus }: { label: string; value: string; onChange: (v: string) => void; check: NameCheck; help: string; autoFocus?: boolean }) {
  const { t } = useI18n();
  const id = useId();
  const [touched, setTouched] = useState(false);
  const shown = touched || value.length > 0;
  const bad = shown && !check.ok && check.issue !== null && !(check.issue === 'empty' && !touched);
  const msg = bad && check.issue ? t(NAME_ISSUE[check.issue]) : shown && check.ok ? t('y_stNameOk') : help;
  return (
    <div className="field">
      <label className="lbl" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="input"
        type="text"
        value={value}
        maxLength={NAME_MAX * 2}
        autoFocus={autoFocus}
        autoComplete="off"
        autoCapitalize="words"
        spellCheck={false}
        aria-invalid={bad}
        aria-describedby={`${id}-msg`}
        onBlur={() => setTouched(true)}
        onChange={(e) => onChange(e.target.value)}
      />
      <p id={`${id}-msg`} className={`field-msg${bad ? ' bad' : ''}`} data-testid="field-msg">
        <span>{msg}</span>
        <span className="muted" aria-hidden="true">
          {' '}
          {t('y_stCount', { n: check.value.length })}
        </span>
      </p>
    </div>
  );
}

function PasswordField({ label, value, onChange, help, tooLong }: { label: string; value: string; onChange: (v: string) => void; help: string; tooLong: boolean }) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div className="field">
      <label className="lbl" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="input" type="password" value={value} autoComplete="off" aria-invalid={tooLong} aria-describedby={`${id}-msg`} onChange={(e) => onChange(e.target.value)} />
      <p id={`${id}-msg`} className={`field-msg${tooLong ? ' bad' : ''}`}>
        {tooLong ? t('y_stPasswordLong') : help}
      </p>
    </div>
  );
}

/** League cards (public list and search results): name, owner, teams, season, lock; a league that costs X-Coins or has no free team is disabled with the reason written on it. */
function LeagueCards({ leagues, onPick }: { leagues: PlayLeague[]; onPick: (l: PlayLeague) => void }) {
  const { t, lang } = useI18n();
  return (
    <ul className="hublist" data-testid="league-list">
      {leagues.map((l) => {
        const parts = [l.active !== null && l.total !== null ? t('y_stLeagueTeams', { active: l.active, total: l.total }) : '', l.ai !== null && l.ai > 0 ? t('y_stLeagueAi', { ai: l.ai }) : ''].filter(Boolean);
        return (
          <li key={l.id}>
            <button type="button" className="hubcard st-league" disabled={!canChoose(l)} onClick={() => onPick(l)}>
              <span className="stack">
                <span className="hub-title">
                  <b>{l.name}</b>
                  {l.locked && (
                    <span className="chip">
                      <Icon name="lock" className="tab-icon" /> {t('y_stLocked')}
                    </span>
                  )}
                </span>
                {l.owner && <span className="muted hub-desc">{t('y_stLeagueOwner', { owner: l.owner })}</span>}
                {parts.length > 0 && <span className="muted hub-desc">{parts.join(' · ')}</span>}
                {l.seasonStart && l.seasonEnd && <span className="muted hub-desc">{t('y_stLeagueSeason', { from: fmtDate(l.seasonStart, lang), to: fmtDate(l.seasonEnd, lang) })}</span>}
                {l.blocked && <span className="chip warn">{l.blocked === 'xcoins' ? t('y_stBlockedXcoins') : t('y_stBlockedFull')}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Step "Jogar já": the public leagues (type 2) from listLeagues. Mounted only on this step, so the call is made only when needed. */
function LeaguePicker({ onPick, onPrivate, headRef }: { onPick: (l: PlayLeague) => void; onPrivate: () => void; headRef: HeadRef }) {
  const { t } = useI18n();
  const q = useAsync(async () => playLeagues(await api.leagues()), []);
  return (
    <section className="card" aria-labelledby="st-leagues-h">
      <h2 id="st-leagues-h" ref={attach(headRef)} tabIndex={-1}>
        {t('y_stLeaguesTitle')}
      </h2>
      <p className="muted">{t('y_stLeaguesHelp')}</p>
      {q.loading && !q.data ? (
        <Skeleton rows={3} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.reload} />
      ) : q.data && q.data.length === 0 ? (
        <>
          <p>
            <b>{t('y_stLeaguesEmpty')}</b>
          </p>
          <p className="muted">{t('y_stLeaguesEmptyHelp')}</p>
          <button type="button" className="btn block" onClick={onPrivate}>
            {t('y_stPrivate')}
          </button>
        </>
      ) : (
        <LeagueCards leagues={q.data ?? []} onPick={onPick} />
      )}
    </section>
  );
}

/** Step "Entrar na liga de um amigo": one search box (digits = league id, otherwise name), read-only call, result cards. */
function FriendSearch({
  query,
  onQuery,
  hits,
  searching,
  error,
  onSearch,
  onPick,
  headRef,
}: {
  query: string;
  onQuery: (v: string) => void;
  hits: PlayLeague[] | null;
  searching: boolean;
  error: string | null;
  onSearch: () => void;
  onPick: (l: PlayLeague) => void;
  headRef: HeadRef;
}) {
  const { t } = useI18n();
  const id = useId();
  const q = searchQuery(query);
  const bad = query.trim().length > 0 && !q.ok;
  return (
    <section className="card" aria-labelledby="st-search-h">
      <h2 id="st-search-h" ref={attach(headRef)} tabIndex={-1}>
        {t('y_stSearchTitle')}
      </h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSearch();
        }}
      >
        <div className="field">
          <label className="lbl" htmlFor={id}>
            {t('y_stSearchLabel')}
          </label>
          <input id={id} className="input" type="search" value={query} autoFocus autoComplete="off" spellCheck={false} aria-invalid={bad} aria-describedby={`${id}-msg`} onChange={(e) => onQuery(e.target.value)} />
          <p id={`${id}-msg`} className={`field-msg${bad ? ' bad' : ''}`}>
            {bad && !q.ok ? t(SEARCH_ISSUE[q.issue]) : t('y_stSearchHelp')}
          </p>
        </div>
        <button type="submit" className="btn primary block" disabled={!q.ok || searching}>
          {searching ? t('y_stSearching') : t('y_stSearchGo')}
        </button>
      </form>
      {error && (
        <div className="notice bad" role="alert" data-testid="search-error">
          {error}
        </div>
      )}
      {hits !== null && hits.length === 0 && !error && (
        <div data-testid="no-league" role="status">
          <p>
            <b>{t('y_stNoLeague')}</b>
          </p>
          <p className="muted">{t('y_stNoLeagueHelp')}</p>
        </div>
      )}
      {hits !== null && hits.length > 0 && (
        <>
          <p className="muted" role="status">
            {t('y_stSearchFound', { n: hits.length })}
          </p>
          <LeagueCards leagues={hits} onPick={onPick} />
        </>
      )}
    </section>
  );
}

export function Start() {
  const { t } = useI18n();
  const toast = useToast();
  const { session, switchTeam, refresh } = useSession();
  const count = session.teams.length;
  const [step, setStep] = useState<Step>('choose');
  const [league, setLeague] = useState<PlayLeague | null>(null);
  const [joinType, setJoinType] = useState<JoinType>(INTERNATIONAL);
  const [teamName, setTeamName] = useState('');
  const [leagueName, setLeagueName] = useState('');
  const [password, setPassword] = useState('');
  const [checked, setChecked] = useState<string | null>(null); // the league name checkLeagueName accepted
  const [leagueMsg, setLeagueMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PlayLeague[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const inflight = useRef(false); // a ref, so two fast taps in the same frame still make ONE call
  const headRef = useRef<HTMLElement | null>(null);
  const first = useRef(true);

  // a new step (or the final screen) moves focus to its heading
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    headRef.current?.focus();
  }, [step, done !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  const tn = checkName(teamName);
  const ln = checkName(leagueName);
  const pw = checkPassword(password);
  const priv = step === 'privForm';
  const official = step === 'officialForm';
  const friend = joinType === FRIENDS;
  const joinOk = tn.ok && league !== null && (!league.locked || password.length > 0) && pw.ok;
  const privOk = tn.ok && ln.ok && pw.ok;

  function go(next: Step) {
    setStep(next);
    setErr(null);
    setConfirm(false);
  }
  function pick(l: PlayLeague, type: JoinType) {
    setLeague(l);
    setJoinType(type);
    setPassword('');
    go('playForm');
  }
  function openConfirm() {
    setErr(null);
    setConfirm(true);
  }

  async function search() {
    const q = searchQuery(query);
    if (!q.ok || searching) return;
    setSearching(true);
    setSearchErr(null);
    try {
      setHits(friendLeagues(await api.searchLeague(q.body))); // read only
    } catch (e) {
      setHits(null);
      setSearchErr(errorMessage(e, t));
    } finally {
      setSearching(false);
    }
  }

  async function continuePrivate() {
    if (!privOk || checking) return;
    setLeagueMsg(null);
    if (checked !== ln.value) {
      setChecking(true);
      try {
        const r = readNameCheck(await api.checkLeagueName(ln.value)); // validation only: creates nothing
        if (!r.ok) {
          setLeagueMsg(r.message ? t('y_stGameSaid', { text: r.message }) : t('y_stLeagueNameRefused'));
          return;
        }
        setChecked(ln.value);
      } catch (e) {
        setLeagueMsg(errorMessage(e, t));
        return;
      } finally {
        setChecking(false);
      }
    }
    openConfirm();
  }

  async function submit() {
    if (inflight.current) return;
    if (priv ? !privOk : official ? !tn.ok : !joinOk) return;
    inflight.current = true;
    setBusy(true);
    setErr(null);
    try {
      const res = priv ? await api.createLeague(createBody(ln.value, tn.value, pw.value)) : official ? await api.applyTeam(officialBody(tn.value)) : await api.applyTeam(applyBody(tn.value, (league as PlayLeague).id, league?.locked ? pw.value : undefined, joinType));
      const out = readCreated(res);
      if (out.kind === 'fail') {
        setErr([out.message ? t('y_stGameSaid', { text: out.message }) : '', t('y_stFailNothing')].filter(Boolean).join(' '));
        return;
      }
      // created for real: show the final screen first, then make the team the active one and refresh the session
      const kind: Kind = priv ? 'private' : official ? 'official' : friend ? 'friend' : 'play';
      setDone({ team: tn.value, leagueName: priv ? ln.value : official ? '' : (league as PlayLeague).name, leagueId: priv ? out.created.leagueId : official ? out.created.leagueId : (league as PlayLeague).id, kind, active: null });
      setConfirm(false);
      let active = true;
      try {
        await switchTeam(out.created.teamId);
        await refresh();
      } catch {
        active = false;
      }
      setDone((d) => (d ? { ...d, active } : d));
    } catch (e) {
      // a readable answer of the BFF / game (400 bad body, 429 daily cap, ...) is shown as it is; anything else is "unknown"
      setErr(e instanceof ApiError && e.status >= 400 && e.status < 500 ? errorMessage(e, t) : t('y_stFailUnknown'));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.show(t('y_stCopied'));
    } catch {
      toast.show(t('y_stCopyFailed'), 'bad');
    }
  }

  /* ---------- final screen ---------- */
  if (done) {
    return (
      <section className="card" aria-labelledby="st-done-h">
        <h2 id="st-done-h" ref={attach(headRef)} tabIndex={-1}>
          {t('y_stDoneTitle')}
        </h2>
        <p role="status">{done.active === false ? t('y_stDoneNotActive', { team: done.team }) : t('y_stDoneBody', { team: done.team })}</p>
        {done.kind === 'official' ? <Notice>{t('y_stOfficialDone')}</Notice> : <p className="muted">{t('y_stDoneLeague', { name: done.leagueName })}</p>}
        {done.kind === 'private' && (
          <div className="stack" data-testid="private-share">
            <h3>{t('y_stDonePrivTitle')}</h3>
            <dl className="st-share">
              <dt>{t('y_stLeagueName')}</dt>
              <dd>{done.leagueName}</dd>
              {done.leagueId !== null && (
                <>
                  <dt>{t('y_stDoneLeagueId')}</dt>
                  <dd className="st-id">{done.leagueId}</dd>
                </>
              )}
            </dl>
            <button type="button" className="btn block" onClick={() => void copy(shareText(done.leagueName, done.leagueId))}>
              <Icon name="share" className="tab-icon" /> {t('y_stCopy')}
            </button>
            <Notice>{t('y_stMissing', { n: PRIVATE_LEAGUE_TEAMS - 1 })}</Notice>
          </div>
        )}
        {done.kind === 'friend' && <Notice>{t('y_stJoinNote')}</Notice>}
        <p className="muted">{t('y_stDoneNext')}</p>
        <Link to="/" className="btn primary block">
          {t('y_stGoHome')}
        </Link>
      </section>
    );
  }

  /* ---------- team limit: no button that would fail ---------- */
  if (!canAddTeam(count)) {
    return (
      <section className="card" aria-labelledby="st-limit-h">
        <h2 id="st-limit-h">{t('y_stLimitTitle')}</h2>
        <p>{t('y_stLimitBody', { max: MAX_TEAMS, n: count })}</p>
        <p className="muted">{t('y_stLimitHelp')}</p>
        <Link to="/" className="btn primary block">
          {t('y_stGoHome')}
        </Link>
      </section>
    );
  }

  const confirmText = priv ? t('y_stConfirmPriv', { league: ln.value, team: tn.value }) : official ? t('y_stConfirmOfficial', { team: tn.value }) : t(friend ? 'y_stConfirmFriend' : 'y_stConfirmPlay', { league: league?.name ?? '', team: tn.value });
  const sheet = (
    <Sheet
      open={confirm}
      onClose={() => setConfirm(false)}
      title={t('y_stConfirmTitle')}
      footer={
        <>
          <button type="button" className="btn primary block" disabled={busy} onClick={() => void submit()}>
            {busy ? t('y_stCreating') : t('y_stConfirmGo')}
          </button>
          <button type="button" className="btn block" disabled={busy} onClick={() => setConfirm(false)}>
            {t('cancel')}
          </button>
        </>
      }
    >
      <p>
        <b>{t('y_stConfirmWarn', { n: count })}</b>
      </p>
      <p>{confirmText}</p>
      {err && (
        <div className="notice bad" role="alert" data-testid="start-error">
          {err}
        </div>
      )}
    </Sheet>
  );

  const back = (to: Step) => (
    <button type="button" className="btn block" onClick={() => go(to)}>
      {t('y_stBack')}
    </button>
  );

  if (step === 'leagues') {
    return (
      <>
        <LeaguePicker onPick={(l) => pick(l, INTERNATIONAL)} onPrivate={() => go('privForm')} headRef={headRef} />
        {back('choose')}
      </>
    );
  }

  if (step === 'friendSearch') {
    return (
      <>
        <FriendSearch query={query} onQuery={setQuery} hits={hits} searching={searching} error={searchErr} onSearch={() => void search()} onPick={(l) => pick(l, FRIENDS)} headRef={headRef} />
        {back('choose')}
      </>
    );
  }

  if (step === 'playForm' && league) {
    return (
      <>
        <section className="card" aria-labelledby="st-team-h">
          <h2 id="st-team-h" ref={attach(headRef)} tabIndex={-1}>
            {t('y_stTeamTitle')}
          </h2>
          <p className="muted">{t('y_stInLeague', { name: league.name })}</p>
          {friend && <Notice>{t('y_stJoinNote')}</Notice>}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (joinOk) openConfirm();
            }}
          >
            <NameField label={t('y_stTeamName')} value={teamName} onChange={setTeamName} check={tn} help={t('y_stNameHelp')} autoFocus />
            {league.locked && <PasswordField label={t('y_stPasswordReq')} value={password} onChange={setPassword} help={t('y_stPasswordReqHelp')} tooLong={!pw.ok} />}
            <button type="submit" className="btn primary block" disabled={!joinOk}>
              {t('y_stContinue')}
            </button>
          </form>
        </section>
        {back(friend ? 'friendSearch' : 'leagues')}
        {sheet}
      </>
    );
  }

  if (step === 'officialForm') {
    return (
      <>
        <section className="card" aria-labelledby="st-off-h">
          <h2 id="st-off-h" ref={attach(headRef)} tabIndex={-1}>
            {t('y_stOfficialTitle')}
          </h2>
          <Notice>{t('y_stOfficialNote')}</Notice>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (tn.ok) openConfirm();
            }}
          >
            <NameField label={t('y_stTeamName')} value={teamName} onChange={setTeamName} check={tn} help={t('y_stNameHelp')} autoFocus />
            <button type="submit" className="btn primary block" disabled={!tn.ok}>
              {t('y_stContinue')}
            </button>
          </form>
        </section>
        {back('choose')}
        {sheet}
      </>
    );
  }

  if (step === 'privForm') {
    return (
      <>
        <section className="card" aria-labelledby="st-priv-h">
          <h2 id="st-priv-h" ref={attach(headRef)} tabIndex={-1}>
            {t('y_stPrivTitle')}
          </h2>
          <Notice>{t('y_stPrivNote')}</Notice>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void continuePrivate();
            }}
          >
            <NameField
              label={t('y_stLeagueName')}
              value={leagueName}
              onChange={(v) => {
                setLeagueName(v);
                setLeagueMsg(null);
              }}
              check={ln}
              help={t('y_stNameHelp')}
              autoFocus
            />
            {leagueMsg && (
              <div className="notice bad" role="alert" data-testid="league-name-error">
                {leagueMsg}
              </div>
            )}
            <NameField label={t('y_stTeamName')} value={teamName} onChange={setTeamName} check={tn} help={t('y_stNameHelp')} />
            <PasswordField label={t('y_stPasswordOpt')} value={password} onChange={setPassword} help={t('y_stPasswordOptHelp')} tooLong={!pw.ok} />
            <button type="submit" className="btn primary block" disabled={!privOk || checking}>
              {checking ? t('y_stChecking') : t('y_stContinue')}
            </button>
          </form>
        </section>
        {back('choose')}
        {sheet}
      </>
    );
  }

  /* ---------- step 1: choose ---------- */
  const choice = (to: Step, icon: string, title: string, desc: string) => (
    <li>
      <button type="button" className="hubcard" onClick={() => go(to)}>
        <Icon name={icon} className="hub-icon" />
        <span className="stack">
          <span className="hub-title">
            <b>{title}</b>
          </span>
          <span className="muted hub-desc">{desc}</span>
        </span>
      </button>
    </li>
  );
  return (
    <section className="card" aria-labelledby="st-h">
      <p id="st-h" ref={attach(headRef)} tabIndex={-1}>
        {t('y_stIntro')}
      </p>
      <p className="muted">{t('y_stYouHave', { n: count, max: MAX_TEAMS })}</p>
      <ul className="hublist">
        {choice('leagues', 'ball', t('y_stPlayNow'), t('y_stPlayNowDesc'))}
        {choice('privForm', 'user', t('y_stPrivate'), t('y_stPrivateDesc'))}
        {choice('friendSearch', 'squad', t('y_stFriend'), t('y_stFriendDesc'))}
        {choice('officialForm', 'cup', t('y_stOfficial'), t('y_stOfficialDesc'))}
      </ul>
    </section>
  );
}
