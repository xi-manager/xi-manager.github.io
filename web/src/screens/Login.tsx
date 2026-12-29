import { useState, type FormEvent } from 'react';
import { ApiError, MOCK } from '../api';

const DIRECT = import.meta.env.VITE_DIRECT === '1';
import { useI18n } from '../i18n';
import { useSession } from '../state/session';
import { errorMessage } from '../components/ui';

export function Login() {
  const { t } = useI18n();
  const { login } = useSession();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password, DIRECT ? remember : undefined);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? t('loginInvalid') : errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <main className="main" style={{ maxWidth: 440, paddingTop: 'calc(var(--safe-top) + var(--s-6))', paddingBottom: 'var(--s-6)' }}>
        <div className="row">
          <img src={`${import.meta.env.BASE_URL}icons/icon.svg`} width={56} height={56} alt="" aria-hidden="true" />
          <div>
            <h1>{t('appName')}</h1>
            <p className="muted">{t('unofficial')}</p>
          </div>
        </div>
        <form className="card" onSubmit={submit} aria-labelledby="login-h">
          <h2 id="login-h">{t('loginTitle')}</h2>
          <p className="muted">{t('loginIntro')}</p>
          {MOCK && <p className="chip warn">{t('loginMockHint')}</p>}
          <div className="field">
            <label htmlFor="u">{t('username')}</label>
            <input id="u" className="input" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="p">{t('password')}</label>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input id="p" className="input grow" type={show ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="btn" aria-pressed={show} onClick={() => setShow((s) => !s)}>
                {show ? t('hidePassword') : t('showPassword')}
              </button>
            </div>
          </div>
          {DIRECT && (
            <>
              <label className="row" style={{ gap: 'var(--s-2)', minHeight: 'var(--tap)', alignItems: 'center' }}>
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} data-testid="remember" />
                <span>{t('d_remember')}</span>
              </label>
              <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>{remember ? t('d_rememberOn') : t('d_rememberOff')}</p>
              <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>{t('d_localNote')}</p>
            </>
          )}
          {error && (
            <div className="notice bad" role="alert">
              {error}
            </div>
          )}
          <button type="submit" className="btn primary block" disabled={busy || !username.trim() || !password}>
            {busy ? t('connecting') : t('connect')}
          </button>
        </form>
      </main>
    </div>
  );
}
