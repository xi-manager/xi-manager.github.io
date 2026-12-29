import { useState } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { AddTeam } from '../components/AddTeam';
import { NameInbox, TeamEditor } from '../components/TeamEditor';
import { WalletCard } from '../components/WalletCard';
import { Crest, Segmented } from '../components/ui';
import { saveDensity, saveTheme, storedDensity, storedTheme, type Density, type Theme } from '../domain/uiPrefs';
import { resolveMatchView, saveMatchView, type MatchView } from '../domain/prefs';
import { useI18n } from '../i18n';
import { usePrefersReducedMotion } from '../state/hooks';
import { useSession } from '../state/session';

/** Definições: language, theme, list density, default match view. All stored on this device only. */
export function Settings() {
  const { t, lang, setLang } = useI18n();
  const reduced = usePrefersReducedMotion();
  const [theme, setTheme] = useState<Theme>(() => storedTheme());
  const [density, setDensity] = useState<Density>(() => storedDensity());
  const [view, setView] = useState<MatchView>(() => resolveMatchView(reduced));
  const inRouter = useInRouterContext();
  return (
    <section className="card" aria-labelledby="set-h">
      <h2 id="set-h">{t('settingsTitle')}</h2>
      <Segmented
        legend={t('language')}
        value={lang}
        options={[
          { value: 'pt', label: 'Português (PT)' },
          { value: 'en', label: 'English' },
        ]}
        onChange={setLang}
      />
      <Segmented<Theme>
        legend={t('themeLabel')}
        value={theme}
        options={[
          { value: 'auto', label: t('themeAuto') },
          { value: 'light', label: t('themeLight') },
          { value: 'dark', label: t('themeDark') },
        ]}
        onChange={(v) => {
          setTheme(v);
          saveTheme(v);
        }}
      />
      <Segmented<Density>
        legend={t('densityLabel')}
        value={density}
        options={[
          { value: 'comfortable', label: t('densityComfortable') },
          { value: 'compact', label: t('densityCompact') },
        ]}
        onChange={(v) => {
          setDensity(v);
          saveDensity(v);
        }}
      />
      <Segmented<MatchView>
        legend={t('defaultMatchView')}
        value={view}
        options={[
          { value: 'commentary', label: t('viewCommentary') },
          { value: 'pitch', label: t('viewPitch') },
          { value: 'result', label: t('viewResult') },
        ]}
        onChange={(v) => {
          setView(v);
          saveMatchView(v);
        }}
      />
      <p className="muted">{t('settingsDeviceNote')}</p>
      <div className="stack">
        <h3>{t('facesLink')}</h3>
        <p className="muted">{t('facesLinkDesc')}</p>
        {inRouter ? (
          <Link className="btn" to="/settings/faces">
            {t('facesOpen')}
          </Link>
        ) : (
          <a className="btn" href="/settings/faces">
            {t('facesOpen')}
          </a>
        )}
      </div>
    </section>
  );
}

/** Conta: who is connected, the teams, the team editor (name request, arena, fan club), the admin inbox when I am the league admin, disconnect. */
export function Account() {
  const { t } = useI18n();
  const { session, switchTeam, logout } = useSession();
  return (
    <>
      <section className="card" aria-labelledby="acc-h">
        <h2 id="acc-h">{t('account')}</h2>
        <p>{t('connectedAs', { name: session.username ?? '?' })}</p>
        {session.teams.map((tm) => (
          <div key={tm.id} className="teamrow">
            <Crest id={tm.id} name={tm.name} />
            <div className="grow">
              <b>{tm.name}</b>
              <div className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
                {tm.leagueName}
              </div>
            </div>
            {tm.id === session.activeTeamId ? (
              <span className="chip ok">{t('activeTeam')}</span>
            ) : (
              <button type="button" className="btn" onClick={() => void switchTeam(tm.id)} aria-label={t('switchTeam', { name: tm.name })}>
                {t('switchShort')}
              </button>
            )}
          </div>
        ))}
        <AddTeam count={session.teams.length} />
      </section>

      {/* these read data of the active team: an account without a team has none (the game answers 401) */}
      {session.teams.length > 0 && (
        <>
          <WalletCard />
          <TeamEditor />
          <NameInbox />
        </>
      )}

      <button type="button" className="btn block" onClick={() => void logout()}>
        {t('disconnect')}
      </button>
    </>
  );
}
