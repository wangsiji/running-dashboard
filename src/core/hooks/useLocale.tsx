import { createContext, useEffect, use, useState, useCallback } from 'react';
import type { ReactNode } from 'react';
import { messages, type Locale } from '../i18n';
import { DEFAULT_LOCALE } from '../config';

interface LocaleContextValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: string) => string;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: 'zh',
  setLocale: () => {},
  t: (key) => key,
});

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(() => {
    try {
      const saved = localStorage.getItem('running.locale');
      if (saved === 'en' || saved === 'zh') return saved;
    } catch {
      /* Private browsing */
    }
    return DEFAULT_LOCALE;
  });
  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
    try {
      localStorage.setItem('running.locale', locale);
    } catch {
      /* Private browsing */
    }
  }, [locale]);

  const updateLocale = useCallback((l: Locale) => setLocale(l), []);

  const t = useCallback(
    (key: string) => {
      return messages[locale][key] || key;
    },
    [locale]
  );

  return (
    <LocaleContext value={{ locale, setLocale: updateLocale, t }}>
      {children}
    </LocaleContext>
  );
}

export function useLocale() {
  return use(LocaleContext);
}
