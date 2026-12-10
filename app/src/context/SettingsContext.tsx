import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Prefs } from '../services/api';
import { session } from '../services/http';
import { applyNativeTheme } from '../services/platform';
import { translate } from '../utils/i18n';
import type { Lang, Preferences, Theme } from '../types/api';

interface SettingsValue {
  theme: Theme;
  isDark: boolean;
  toggleTheme: (force?: boolean) => void;
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string) => string;
  applyServerPrefs: (p?: Partial<Preferences> | null) => void;
}

const SettingsContext = createContext<SettingsValue | null>(null);

// Theme & language are UI preferences cached locally for first paint; the source of truth is the
// user's preferences on the server (synced whenever they change while signed in).
const read = (k: string, d: string) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => (read('evenly-theme', 'light') === 'dark' ? 'dark' : 'light'));
  const [lang, setLangState] = useState<Lang>(() => (read('evenly-lang', 'en') === 'ta' ? 'ta' : 'en'));

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    write('evenly-theme', theme);
    void applyNativeTheme(theme === 'dark');
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    write('evenly-lang', lang);
  }, [lang]);

  const persist = (body: { theme?: Theme; language?: Lang }) => {
    if (session.get()) Prefs.update(body).catch(() => undefined);
  };

  const toggleTheme = useCallback((force?: boolean) => {
    setTheme((cur) => {
      const next: Theme = typeof force === 'boolean' ? (force ? 'dark' : 'light') : cur === 'dark' ? 'light' : 'dark';
      persist({ theme: next });
      return next;
    });
  }, []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    persist({ language: l });
  }, []);

  const applyServerPrefs = useCallback((p?: Partial<Preferences> | null) => {
    if (p?.theme) setTheme(p.theme);
    if (p?.language) setLangState(p.language);
  }, []);

  const t = useCallback((key: string) => translate(lang, key), [lang]);
  const value = useMemo(() => ({ theme, isDark: theme === 'dark', toggleTheme, lang, setLang, t, applyServerPrefs }), [theme, toggleTheme, lang, setLang, t, applyServerPrefs]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsValue {
  const v = useContext(SettingsContext);
  if (!v) throw new Error('useSettings must be used inside SettingsProvider');
  return v;
}
