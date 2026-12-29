import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { installDirect } from './direct/install';
import { startLayoutDebug } from './components/layoutDebug';
import './theme/tokens.css';
import './theme/base.css';
import './theme/app.css';

// Visible diagnostics: any uncaught error shows a small dismissible banner, so a problem on the phone can be reported exactly.
function showFatal(msg: string) {
  let el = document.getElementById('xi-manager-error-banner');
  if (!el) {
    el = document.createElement('div');
    el.id = 'xi-manager-error-banner';
    el.setAttribute('role', 'alert');
    el.style.cssText = 'position:fixed;left:8px;right:8px;top:8px;z-index:9999;background:#7a1f1f;color:#fff;padding:10px 12px;border-radius:10px;font:13px/1.35 system-ui,sans-serif;word-break:break-word';
    el.addEventListener('click', () => el?.remove());
    document.body.appendChild(el);
  }
  el.textContent = 'Erro: ' + msg.slice(0, 300) + ' (toca para fechar)';
}
window.addEventListener('error', (e) => showFatal(e.message || 'erro desconhecido'));
window.addEventListener('unhandledrejection', (e) => showFatal(String((e.reason && (e.reason.message || e.reason)) || 'promessa rejeitada')));

// Anti-clickjacking for the no-server build (a meta CSP cannot carry frame-ancestors): never render inside someone else's frame.
if (import.meta.env.VITE_DIRECT === '1' && window.top !== window.self) {
  document.body.replaceChildren();
  throw new Error('This app does not run inside a frame.');
}

startLayoutDebug(); // only with ?layoutdebug=1

// No-server mode (the public build): the app answers its own /api/* calls in the browser and talks to the game directly.
if (import.meta.env.VITE_DIRECT === '1') installDirect();

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// App-shell service worker (production only; it never touches /api).
if ('serviceWorker' in navigator && import.meta.env.PROD && import.meta.env.VITE_MOCK !== '1') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  });
}
