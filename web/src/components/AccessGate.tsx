import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { MOCK } from '../api';
import { useI18n } from '../i18n';
import { transport } from '../api/transport';

/**
 * Asks for the server's access password (XIM_ACCESS_PASSWORD) before anything else.
 * Not used in mock mode. Shown again whenever the server answers 401 {locked:true}.
 */
export function AccessGate({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [state, setState] = useState<'checking' | 'locked' | 'open'>(MOCK ? 'open' : 'checking');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = useCallback(async () => {
    try {
      const r = await transport('/api/gate/status', { credentials: 'same-origin', cache: 'no-store' });
      const j = (await r.json()) as { required?: boolean; unlocked?: boolean };
      setState(!j.required || j.unlocked ? 'open' : 'locked');
    } catch {
      setState('open'); // server unreachable: let the app show its own network error
    }
  }, []);

  useEffect(() => {
    if (MOCK) return;
    void check();
    const onLocked = () => setState('locked');
    window.addEventListener('xi-manager:locked', onLocked);
    return () => window.removeEventListener('xi-manager:locked', onLocked);
  }, [check]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await transport('/api/gate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
        credentials: 'same-origin',
      });
      if (r.ok) {
        setPassword('');
        setState('open');
      } else {
        setError(r.status === 429 ? t('gateTooMany') : t('gateWrong'));
      }
    } catch {
      setError(t('errorNetwork'));
    } finally {
      setBusy(false);
    }
  }

  if (state === 'checking') return <div className="main" aria-busy="true">{t('loading')}</div>;
  if (state === 'open') return <>{children}</>;
  return (
    <div className="app">
      <main className="main" style={{ maxWidth: 440, paddingTop: 'calc(var(--safe-top) + var(--s-6))' }}>
        <form className="card" onSubmit={submit} aria-labelledby="gate-h">
          <h1 id="gate-h">{t('gateTitle')}</h1>
          <p className="muted">{t('gateIntro')}</p>
          <div className="field">
            <label htmlFor="gp">{t('gatePassword')}</label>
            <input id="gp" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && (
            <div className="notice bad" role="alert">
              {error}
            </div>
          )}
          <button className="btn primary" type="submit" disabled={busy || !password}>
            {t('gateUnlock')}
          </button>
        </form>
      </main>
    </div>
  );
}
