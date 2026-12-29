// Appearance preferences kept on the device (localStorage, no personal data): theme and list density,
// plus the last tab opened inside each section ("remember the last tab").
export type Theme = 'auto' | 'light' | 'dark';
export type Density = 'comfortable' | 'compact';

const THEME_KEY = 'xi-manager.theme';
const DENSITY_KEY = 'xi-manager.density';
const TAB_KEY = 'xi-manager.lastTab.';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string): void {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* storage unavailable */
  }
}

export function storedTheme(): Theme {
  const v = read(THEME_KEY);
  return v === 'light' || v === 'dark' ? v : 'auto';
}
export function storedDensity(): Density {
  return read(DENSITY_KEY) === 'compact' ? 'compact' : 'comfortable';
}

/** Puts the choices on <html> (data-theme / data-density) so the CSS tokens switch. `auto` removes the attribute. */
export function applyUiPrefs(theme: Theme = storedTheme(), density: Density = storedDensity(), root: HTMLElement = document.documentElement): void {
  if (theme === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
  if (density === 'compact') root.setAttribute('data-density', 'compact');
  else root.removeAttribute('data-density');
}

export function saveTheme(t: Theme): void {
  write(THEME_KEY, t);
  applyUiPrefs(t, storedDensity());
}
export function saveDensity(d: Density): void {
  write(DENSITY_KEY, d);
  applyUiPrefs(storedTheme(), d);
}

/** Last sub-route opened in a section, e.g. lastTab('squad') -> '/squad/tactics'. Only paths of that section are accepted. */
export function lastTab(section: string): string | null {
  const v = read(TAB_KEY + section);
  return v && (v === `/${section}` || v.startsWith(`/${section}/`)) ? v : null;
}
export function rememberTab(section: string, path: string): void {
  if (path === `/${section}` || path.startsWith(`/${section}/`)) write(TAB_KEY + section, path);
}
