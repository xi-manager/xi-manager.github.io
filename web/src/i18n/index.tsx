import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { pt, type Dict } from './pt';
import { en } from './en';
import { en5, pt5 } from './r5';
import { en6, pt6 } from './r6';
import { en8, pt8 } from './r8';
import { en9, pt9 } from './r9';
import { en10, pt10 } from './r10';
import { en11, pt11 } from './r11';
import { en12, pt12 } from './r12';
import { en13, pt13 } from './r13';
import { en15, pt15 } from './r15';
import { en17, pt17 } from './r17';
import { en18, pt18 } from './r18';
import { en16, pt16 } from './r16';
import { setCommentaryLang } from './commentary.pt';
import { en14, pt14 } from './r14';

export type Lang = 'pt' | 'en';
export type Key = keyof Dict | keyof typeof pt5 | keyof typeof pt6 | keyof typeof pt8 | keyof typeof pt9 | keyof typeof pt10 | keyof typeof pt11 | keyof typeof pt12 | keyof typeof pt13 | keyof typeof pt14 | keyof typeof pt15 | keyof typeof pt16 | keyof typeof pt17 | keyof typeof pt18;
// round 5, 6, 8 and 6d strings live in r5.ts / r6.ts / r8.ts / r9.ts and are merged here (a later table overrides an earlier key)
const TABLES: Record<Lang, Record<string, string>> = { pt: { ...pt, ...pt5, ...pt6, ...pt8, ...pt9, ...pt10, ...pt11, ...pt12, ...pt13, ...pt14, ...pt15, ...pt16, ...pt17, ...pt18 }, en: { ...en, ...en5, ...en6, ...en8, ...en9, ...en10, ...en11, ...en12, ...en13, ...en14, ...en15, ...en16, ...en17, ...en18 } };

export function translate(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
  let s = TABLES[lang][key] ?? TABLES.pt[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

interface I18n {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: Key, vars?: Record<string, string | number>) => string;
}
const Ctx = createContext<I18n>({ lang: 'pt', setLang: () => undefined, t: (k, v) => translate('pt', k, v) });

const STORE = 'xi-manager.lang';
function initialLang(): Lang {
  try {
    const v = localStorage.getItem(STORE);
    if (v === 'en' || v === 'pt') return v;
  } catch {
    /* storage unavailable */
  }
  return 'pt'; // default: European Portuguese
}

export function I18nProvider({ children, initial }: { children: ReactNode; initial?: Lang }) {
  const [lang, setLangState] = useState<Lang>(initial ?? initialLang());
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(STORE, l);
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang === 'pt' ? 'pt-PT' : 'en';
  }, [lang]);
  setCommentaryLang(lang); // the match commentary follows the app language (set during render so the children below already see it)
  const value = useMemo<I18n>(() => ({ lang, setLang, t: (k, v) => translate(lang, k, v) }), [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useI18n = (): I18n => useContext(Ctx);
