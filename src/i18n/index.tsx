import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { zhCN, type TranslationKey } from './zh-CN';
import { jaJP } from './ja-JP';
import { enUS } from './en-US';

export type UiLocale = 'zh-CN' | 'ja-JP' | 'en-US';

export const UI_LOCALES: { code: UiLocale; short: string; label: string }[] = [
  { code: 'zh-CN', short: '中', label: '简体中文' },
  { code: 'ja-JP', short: '日', label: '日本語' },
  { code: 'en-US', short: 'EN', label: 'English' },
];

const DICTS: Record<UiLocale, Record<TranslationKey, string>> = {
  'zh-CN': zhCN,
  'ja-JP': jaJP,
  'en-US': enUS,
};

export function normalizeLocale(raw?: string | null): UiLocale {
  const s = (raw ?? '').trim().toLowerCase();
  if (s === 'ja-jp' || s === 'ja_jp' || s === 'ja') return 'ja-JP';
  if (s === 'en-us' || s === 'en_us' || s === 'en') return 'en-US';
  return 'zh-CN';
}

interface LocaleContextValue {
  locale: UiLocale;
  setLocale: (next: UiLocale) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: 'zh-CN',
  setLocale: () => {},
  t: (key) => zhCN[key],
});

export const LocaleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [locale, setLocaleState] = useState<UiLocale>('zh-CN');

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((next: UiLocale) => {
    setLocaleState(next);
  }, []);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => {
      let str = DICTS[locale][key] ?? zhCN[key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          str = str.replaceAll(`{${k}}`, String(v));
        }
      }
      return str;
    },
    [locale]
  );

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
};

export function useI18n(): LocaleContextValue {
  return useContext(LocaleContext);
}

export type { TranslationKey };
