import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { I18nProvider, useI18n } from './i18n';
import { SessionProvider, useSession } from './state/session';
import { ToastProvider, Skeleton, ErrorState } from './components/ui';
import { AccessGate } from './components/AccessGate';
import { Login } from './screens/Login';
import { AuthedRoutes } from './routes';
import { applyUiPrefs } from './domain/uiPrefs';

function Gate() {
  const { ready, session, networkError, refresh } = useSession();
  const { t } = useI18n();
  if (!ready) {
    return (
      <div className="main">
        <Skeleton rows={2} />
      </div>
    );
  }
  if (!session.authenticated) {
    return (
      <>
        {networkError && (
          <div className="main">
            <ErrorState error={new Error(t('errorNetwork'))} onRetry={() => void refresh()} />
          </div>
        )}
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </>
    );
  }
  return <AuthedRoutes />;
}

export default function App() {
  // theme and density saved on this device (also applies to the sign-in screen)
  useEffect(() => applyUiPrefs(), []);
  return (
    <I18nProvider>
      <ToastProvider>
        <AccessGate>
          <SessionProvider>
            <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || undefined}>
              <Gate />
            </BrowserRouter>
          </SessionProvider>
        </AccessGate>
      </ToastProvider>
    </I18nProvider>
  );
}
