import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Prefs, tokenStore } from '../services/api';
import { translate } from '../utils/i18n';

const SettingsContext = createContext(null);

const read = (k, d) => {
  try { return localStorage.getItem(k) || d; } catch (e) { return d; }
};
const write = (k, v) => {
  try { localStorage.setItem(k, v); } catch (e) { /* ignore */ }
};

/** Theme (light/dark) and language (en/ta). Cached locally for first paint, synced to the user's preferences in MongoDB. */
export function SettingsProvider({ children }) {
  const [theme, setTheme] = useState(() => read('evenly-theme', 'light'));
  const [lang, setLangState] = useState(() => read('evenly-lang', 'en'));

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    write('evenly-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang === 'ta' ? 'ta' : 'en';
    write('evenly-lang', lang);
  }, [lang]);

  const persist = (body) => {
    if (tokenStore.get()) Prefs.update(body).catch(() => {});
  };

  const toggleTheme = useCallback((force) => {
    setTheme((cur) => {
      const next = typeof force === 'boolean' ? (force ? 'dark' : 'light') : cur === 'dark' ? 'light' : 'dark';
      persist({ theme: next });
      return next;
    });
  }, []);

  const setLang = useCallback((l) => {
    setLangState(l);
    persist({ language: l });
  }, []);

  /** Apply preferences loaded from the server (no write-back) */
  const applyServerPrefs = useCallback((p) => {
    if (!p) return;
    if (p.theme) setTheme(p.theme);
    if (p.language) setLangState(p.language);
  }, []);

  const t = useCallback((key) => translate(lang, key), [lang]);

  const value = useMemo(() => ({ theme, isDark: theme === 'dark', toggleTheme, lang, setLang, t, applyServerPrefs }), [theme, toggleTheme, lang, setLang, t, applyServerPrefs]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export const useSettings = () => useContext(SettingsContext);
