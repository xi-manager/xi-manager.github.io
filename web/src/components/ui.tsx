import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ApiError } from '../api';
import { hueOf } from '../domain/format';
import { hslToRgb, rgbCss, shade, type Rgb } from '../domain/face';
import { useI18n } from '../i18n';
import { markDirty } from '../state/dirty';
import { useWide } from '../state/hooks';
import { BUILD_ID, LOADED_AT, clock } from './build';
import { useLastUpdated } from '../state/updated';

/* ---------- icons (own SVG, decorative) ---------- */
const ICONS: Record<string, string> = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  squad: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-3.3 2.7-5 6-5s6 1.7 6 5M17 10a2.5 2.5 0 100-5M17 15c2.5 0 4 1.4 4 4',
  tactics: 'M5 4h14v17H5zM9 4V2h6v2M8.5 10h7M8.5 14h7M8.5 18h4',
  matches: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  market: 'M3 12l9-9h8v8l-9 9zM15.5 8.5h.01',
  ball: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 8l3.5 2.5-1.3 4h-4.4l-1.3-4z',
  card: 'M7 3h10v18H7z',
  plus: 'M12 5v14M5 12h14',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.6-6 8-6s8 2 8 6',
  bell: 'M6 16V11a6 6 0 1112 0v5l2 2H4zM10 21h4',
  play: 'M8 5l11 7-11 7z',
  pause: 'M8 5v14M16 5v14',
  restart: 'M4 12a8 8 0 108-8M4 4v5h5',
  skip: 'M5 5l10 7-10 7zM19 5v14',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  opponent: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM9 12l2 2 4-4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  refresh: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
  swap: 'M7 4v13M3 8l4-4 4 4M17 20V7M13 16l4 4 4-4',
  league: 'M5 21V10M12 21V4M19 21v-8M3 21h18',
  cup: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v1a3 3 0 0 0 4 3M16 6h4v1a3 3 0 0 1-4 3M12 13v4M8 21h8M10 17h4',
  stats: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  office: 'M4 21V8l8-5 8 5v13M9 21v-6h6v6M9 11h.01M15 11h.01',
  youth: 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z',
  press: 'M5 4h12v16H5zM17 8h3v10a2 2 0 0 1-2 2M8 8h6M8 12h6M8 16h4',
  settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 12l2-1-1-3-2 .5-1.5-1.5.5-2-3-1-1 2h-2l-1-2-3 1 .5 2L6 8.5 4 8l-1 3 2 1v0l-2 1 1 3 2-.5L7.5 17l-.5 2 3 1 1-2h2l1 2 3-1-.5-2 1.5-1.5 2 .5 1-3z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  chart: 'M4 19l5-6 4 3 7-9',
  check: 'M5 12l5 5 9-10',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  share: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  collapse: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
};
export function Icon({ name, className }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={className}>
      <path d={ICONS[name] ?? ''} />
    </svg>
  );
}

/* ---------- crest generated from the team id (own art; never loads external images) ---------- */
/** `color` = the team's own kit colour when the game gives one (gameFull homeTeam/awayTeam .color); otherwise a hue from the id. */
export function Crest({ id, name, size = 36, color }: { id: number; name: string; size?: number; color?: Rgb }) {
  const h = hueOf(id);
  const h2 = (h + 140) % 360;
  const base = color ?? hslToRgb(h, 0.55, 0.32);
  const accent = color ? shade(color, 1.35) : hslToRgb(h2, 0.6, 0.45);
  const rim = color ? shade(color, 1.7) : hslToRgb(h2, 0.7, 0.6);
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <svg className="crest" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <path d="M20 2l15 5v12c0 9-6 15-15 19C11 34 5 28 5 19V7z" fill={rgbCss(base)} stroke={rgbCss(rim)} strokeWidth="2" />
      <path d="M20 2l15 5v6H5V7z" fill={rgbCss(accent)} opacity="0.85" />
      <text x="20" y="28" textAnchor="middle" fontSize="13" fontWeight="800" fill="#fff" stroke="rgba(0,0,0,0.55)" strokeWidth="0.9" paintOrder="stroke" fontFamily="system-ui, sans-serif">
        {letters}
      </text>
    </svg>
  );
}

/* ---------- state blocks ---------- */
export function Skeleton({ rows = 3 }: { rows?: number }) {
  const { t } = useI18n();
  return (
    <div aria-busy="true" aria-live="polite" role="status">
      <span className="vh">{t('loading')}</span>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton" style={{ marginBottom: 12 }} />
      ))}
    </div>
  );
}

export function errorMessage(e: unknown, t: ReturnType<typeof useI18n>['t']): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return t('errorNetwork');
    if (e.status === 401) return t('errorUnauthorized');
    return e.message || t('errorGeneric');
  }
  return e instanceof Error && e.message ? e.message : t('errorGeneric');
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="card" role="alert">
      <p>{errorMessage(error, t)}</p>
      {onRetry && (
        <button type="button" className="btn" onClick={onRetry}>
          {t('retry')}
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, help, action }: { title: string; help?: string; action?: ReactNode }) {
  return (
    <div className="card">
      <h3>{title}</h3>
      {help && <p className="muted">{help}</p>}
      {action}
    </div>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'bad' | 'ok'; children: ReactNode }) {
  return (
    <div className={`notice ${tone === 'info' ? '' : tone}`} role={tone === 'bad' ? 'alert' : undefined}>
      {children}
    </div>
  );
}

/* ---------- form controls ---------- */
export interface Option<V extends string | number> {
  value: V;
  label: string;
}

/**
 * Segmented control = radio group made of REAL buttons (role="radio", aria-checked), >= 48 px high.
 * (The previous version overlaid an invisible <input type=radio> on a label; touch devices could miss it.)
 * Arrow keys move and select, roving tabindex.
 */
export function Segmented<V extends string | number>({ legend, value, options, onChange, hideLegend }: { legend: string; value: V; options: Option<V>[]; onChange: (v: V) => void; hideLegend?: boolean }) {
  const labelId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = options.findIndex((o) => o.value === value);
  const tabStop = current >= 0 ? current : 0;

  function onKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const n = options.length;
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % n;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + n) % n;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(options[next].value);
    refs.current[next]?.focus();
  }

  return (
    <div className="field" role="radiogroup" aria-labelledby={labelId}>
      <span id={labelId} className={hideLegend ? 'vh' : 'lbl'}>
        {legend}
      </span>
      <div className="seg">
        {options.map((o, i) => (
          <button
            key={String(o.value)}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            tabIndex={i === tabStop ? 0 : -1}
            className="seg-btn"
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Switch({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const { t } = useI18n();
  const hintId = useId();
  const btn = (
    <button type="button" role="switch" aria-checked={checked} aria-describedby={hint ? hintId : undefined} className="switch" onClick={() => onChange(!checked)}>
      <span className="switch-label">{label}</span>
      <span className="switch-state" aria-hidden="true">
        {checked ? t('on') : t('off')}
      </span>
      <span className="track" aria-hidden="true" />
    </button>
  );
  if (!hint) return btn;
  return (
    <div className="switch-wrap">
      {btn}
      <p id={hintId} className="muted switch-hint">
        {hint}
      </p>
    </div>
  );
}

/* ---------- sheet (native dialog: focus trap, ESC/Back, focus restore) ---------- */
/**
 * Bottom sheet. Title + close on top, scrolling body, optional sticky `footer` (put the primary action there:
 * it sits at the bottom, in thumb reach). While the on-screen keyboard is open the sheet is lifted above it
 * (VisualViewport). NOTE: a modal dialog lives in the browser top layer, ABOVE the toast, so anything the
 * user must see after a failed action in a sheet has to be rendered inside the sheet (see Market).
 */
export function Sheet({ open, onClose, title, children, footer, pane }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; pane?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const id = useId();
  const { t } = useI18n();
  const slot = useContext(DetailSlotCtx);
  const wide = useWide();
  // Master/detail: on wide screens a `pane` sheet is drawn in the right-hand column (non-modal) instead of a dialog.
  const asPane = !!pane && wide && slot !== null;
  useEffect(() => {
    if (asPane && open) paneRef.current?.focus({ preventScroll: true });
  }, [asPane, open, title]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    }
    if (!open && d.open) {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open');
    }
  }, [open]);

  // Lift the sheet above the on-screen keyboard.
  useEffect(() => {
    const d = ref.current;
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!open || !d || !vv) return;
    const update = () => {
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      d.style.setProperty('--kb', `${Math.round(kb)}px`);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      d.style.removeProperty('--kb');
    };
  }, [open]);

  if (asPane && slot) {
    if (!open) return null;
    return createPortal(
      <section ref={paneRef} className="pane-content" aria-labelledby={id} tabIndex={-1} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <div className="sheet-head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="btn ghost" onClick={onClose}>
            {t('close')}
          </button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </section>,
      slot,
    );
  }

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={id}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <>
          <div className="sheet-head">
            <h2 id={id}>{title}</h2>
            <button type="button" className="btn ghost" onClick={onClose}>
              {t('close')}
            </button>
          </div>
          <div className="sheet-body">{children}</div>
          {footer && <div className="sheet-foot">{footer}</div>}
        </>
      )}
    </dialog>
  );
}

/** The element of the layout where `pane` sheets are drawn on wide screens (provided by the shell; null elsewhere). */
export const DetailSlotCtx = createContext<HTMLElement | null>(null);

/**
 * Publishes the height of a sticky bottom bar as --savebar-h so the toast sits right above it.
 * Used by the save bar and by the match-report control bar (only one of them is on screen at a time).
 */
export function useBarHeight(ref: RefObject<HTMLElement>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const set = () => root.style.setProperty('--savebar-h', `${el.offsetHeight}px`);
    set();
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(set);
      ro.observe(el);
    }
    return () => {
      ro?.disconnect();
      root.style.removeProperty('--savebar-h');
    };
  }, [ref]);
}

/* ---------- sticky save bar (always above the tab bar; the toast is positioned above it) ---------- */
export function SaveBar({ dirty, saving, canSave = true, onSave, onDiscard, hint }: { dirty: boolean; saving: boolean; canSave?: boolean; onSave: () => void; onDiscard: () => void; hint?: ReactNode }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  useBarHeight(ref);
  const owner = useRef(Symbol('savebar'));
  useEffect(() => {
    markDirty(owner.current, dirty);
    const o = owner.current;
    return () => markDirty(o, false);
  }, [dirty]);

  return (
    <div ref={ref} className="savebar" role="region" aria-label={t('save')}>
      <div className="savebar-info">
        {dirty ? (
          <span className="chip warn" role="status">
            ● {t('unsaved')}
          </span>
        ) : (
          <span className="muted">{t('noChanges')}</span>
        )}
        {hint}
      </div>
      <div className="savebar-actions">
        <button type="button" className="btn" onClick={onDiscard} disabled={!dirty || saving}>
          {t('discard')}
        </button>
        <button type="button" className="btn primary" onClick={onSave} disabled={!dirty || !canSave || saving}>
          {saving ? t('saving') : t('save')}
        </button>
      </div>
    </div>
  );
}

/* ---------- build / freshness diagnostic ---------- */
export function BuildFooter() {
  const { t } = useI18n();
  const updated = useLastUpdated();
  // the one place for freshness: version, when the app was loaded, when the data was last refreshed
  return (
    <p className="buildline muted" data-testid="build-line">
      v{BUILD_ID} · {t('loaded')} {clock(LOADED_AT)} · {updated ? t('updatedAt', { time: clock(new Date(updated)).slice(0, 5) }) : t('updatedNever')}
    </p>
  );
}

/* ---------- toast ---------- */
interface ToastApi {
  show: (msg: string, tone?: 'ok' | 'bad') => void;
}
const ToastCtx = createContext<ToastApi>({ show: () => undefined });

/**
 * Toasts sit above the sticky save bar and the tab bar. Errors stay 9 s and can be dismissed.
 * Also hosts the "new version, reload" notice: the service worker posts {type:'xi-manager-sw-activated', build}
 * when it activates; if its build differs from this bundle's BUILD_ID the notice stays until reload.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'bad' } | null>(null);
  const [update, setUpdate] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const show = useCallback((msg: string, tone: 'ok' | 'bad' = 'ok') => {
    setToast({ msg, tone });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), tone === 'bad' ? 9000 : 4000);
  }, []);
  const api = useMemo(() => ({ show }), [show]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !navigator.serviceWorker) return;
    const sw = navigator.serviceWorker;
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { type?: string; build?: string } | null;
      if (d && d.type === 'xi-manager-sw-activated' && d.build && d.build !== BUILD_ID) setUpdate(true);
    };
    sw.addEventListener('message', onMessage);
    sw.startMessages?.();
    // An installed PWA is rarely reloaded: ask for a worker update whenever the app comes back to the foreground.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void sw.getRegistration().then((r) => r?.update()).catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      sw.removeEventListener('message', onMessage);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="toasts">
        {update && (
          <div className="toast update" role="status">
            <span>{t('newVersion')}</span>
            <button type="button" className="btn primary" onClick={() => window.location.reload()}>
              {t('reload')}
            </button>
          </div>
        )}
        <div role="status" aria-live="polite">
          {toast && toast.tone === 'ok' && <div className="toast">{toast.msg}</div>}
        </div>
        <div role="alert">
          {toast && toast.tone === 'bad' && (
            <div className="toast bad">
              <span>{toast.msg}</span>
              <button type="button" className="btn ghost" aria-label={t('dismiss')} onClick={() => setToast(null)}>
                ×
              </button>
            </div>
          )}
        </div>
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = (): ToastApi => useContext(ToastCtx);

/* ---------- stat bar (home vs away share) ---------- */
export function StatRow({ label, home, away, percent }: { label: string; home: number; away: number; percent?: boolean }) {
  const total = home + away;
  const share = total === 0 ? 50 : (home / total) * 100;
  const suffix = percent ? '%' : '';
  return (
    <div>
      <div className="statrow">
        <b>
          {home}
          {suffix}
        </b>
        <span className="muted">{label}</span>
        <b>
          {away}
          {suffix}
        </b>
      </div>
      <div className="statbar" aria-hidden="true">
        <i style={{ width: `${share}%` }} />
      </div>
    </div>
  );
}
