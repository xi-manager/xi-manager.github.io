import { useEffect, useRef, type TouchEvent } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { SECTIONS, activeTabIndex, subSwitchFor, swipeTarget, tabPaths } from '../domain/nav';
import { rememberTab } from '../domain/uiPrefs';
import { useI18n } from '../i18n';

/** Things that scroll or drag sideways by themselves: a swipe that starts on them must not change the tab. */
const NO_SWIPE = 'input, select, textarea, [role="slider"], .table-wrap, .xichips, .pitch, .chart, dialog, .seg, .sectiontabs';

/**
 * Section page: a strip of tabs (real links, so every tab has its own URL: /squad/tactics...) above the routed
 * content. The last tab opened in the section is remembered (the bottom tab bar goes straight to it), and on touch
 * screens a horizontal swipe moves to the next/previous tab.
 */
export function SectionLayout({ id }: { id: string }) {
  const section = SECTIONS.find((s) => s.id === id);
  const { t } = useI18n();
  const loc = useLocation();
  const navigate = useNavigate();
  const start = useRef<{ x: number; y: number } | null>(null);
  const idx = section ? activeTabIndex(section, loc.pathname) : 0;

  useEffect(() => {
    if (section && section.tabs.some((tab) => tabPaths(tab).includes(loc.pathname))) rememberTab(section.id, loc.pathname);
  }, [section, loc.pathname]);

  if (!section) return <Outlet />;
  const sub = subSwitchFor(loc.pathname); // pages that share the highlighted tab (Táticas / Substituições, Análise / Melhor onze, Classificação / Marcadores)

  const onStart = (e: TouchEvent) => {
    const target = e.target as Element | null;
    if (e.touches.length !== 1 || target?.closest(NO_SWIPE)) {
      start.current = null;
      return;
    }
    start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onEnd = (e: TouchEvent) => {
    const s = start.current;
    start.current = null;
    const t0 = e.changedTouches[0];
    if (!s || !t0) return;
    const to = swipeTarget(t0.clientX - s.x, t0.clientY - s.y, idx, section.tabs.length);
    if (to !== null) navigate(section.tabs[to].path);
  };

  return (
    <div className="section" onTouchStart={onStart} onTouchEnd={onEnd}>
      <nav className="seg sectiontabs" aria-label={t(section.titleKey)}>
        {section.tabs.map((tab, i) => (
          <Link key={tab.path} to={tab.path} className="seg-btn seg-link" aria-current={i === idx ? 'page' : undefined}>
            {t(tab.labelKey)}
          </Link>
        ))}
      </nav>
      <div className="section-body">
        {sub && (
          <nav className="seg subswitch" aria-label={t('viewLabel')}>
            {sub.map((p) => (
              <Link key={p.path} to={p.path} className="seg-btn seg-link" aria-current={p.path === loc.pathname.replace(/(.)\/$/, '$1') ? 'page' : undefined}>
                {t(p.labelKey)}
              </Link>
            ))}
          </nav>
        )}
        <Outlet />
      </div>
    </div>
  );
}
