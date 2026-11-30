import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { SupportedLanguageCode, LanguageMetadata, TranslationSchema } from '../i18n/types';
import { SUPPORTED_LANGUAGES, LANGUAGE_MAP, DEFAULT_LANGUAGE_CODE } from '../i18n/languages';
import { getTranslationCatalog, TRANSLATION_CATALOGS } from '../i18n/locales';
import { languageStorage } from '../storage/languageStorage';
import { LanguageTypographyManager } from '../i18n/LanguageTypographyManager';

export interface LanguageContextValue {
  currentLanguage: SupportedLanguageCode;
  setLanguage: (code: SupportedLanguageCode) => void;
  t: (keyPath: string, params?: Record<string, string | number>) => string;
  isRTL: boolean;
  direction: 'ltr' | 'rtl';
  languageMetadata: LanguageMetadata;
  supportedLanguages: LanguageMetadata[];
  typographyManager: LanguageTypographyManager;
  isLoaded: boolean;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function resolveKey(obj: any, path: string): string | undefined {
  if (!obj) return undefined;
  const parts = path.split('.');
  let curr = obj;
  for (const part of parts) {
    if (curr === undefined || curr === null) return undefined;
    curr = curr[part];
  }
  return typeof curr === 'string' ? curr : undefined;
}

export interface LanguageProviderProps {
  children: React.ReactNode;
  initialLanguage?: SupportedLanguageCode;
}

export const LanguageProvider: React.FC<LanguageProviderProps> = ({
  children,
  initialLanguage = DEFAULT_LANGUAGE_CODE,
}) => {
  const [currentLanguage, setCurrentLanguageState] = useState<SupportedLanguageCode>(initialLanguage);
  const [isLoaded, setIsLoaded] = useState(false);

  const typographyManager = useMemo(
    () => new LanguageTypographyManager(currentLanguage),
    [currentLanguage]
  );

  useEffect(() => {
    let mounted = true;
    languageStorage.getLanguage().then((saved) => {
      if (mounted && saved && LANGUAGE_MAP.has(saved)) {
        setCurrentLanguageState(saved);
        typographyManager.setLanguage(saved);
        setIsLoaded(true);
      } else if (mounted) {
        setIsLoaded(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, [typographyManager]);

  const setLanguage = useCallback(
    (code: SupportedLanguageCode) => {
      if (!LANGUAGE_MAP.has(code)) return;
      setCurrentLanguageState(code);
      typographyManager.setLanguage(code);
      languageStorage.setLanguage(code);
    },
    [typographyManager]
  );

  const languageMetadata = useMemo(
    () => LANGUAGE_MAP.get(currentLanguage) || LANGUAGE_MAP.get(DEFAULT_LANGUAGE_CODE)!,
    [currentLanguage]
  );

  const isRTL = languageMetadata.isRTL;
  const direction: 'ltr' | 'rtl' = isRTL ? 'rtl' : 'ltr';

  const t = useCallback(
    (keyPath: string, params?: Record<string, string | number>): string => {
      const activeCatalog = getTranslationCatalog(currentLanguage);
      let translated = resolveKey(activeCatalog, keyPath);

      // Fallback to English catalog if key missing in selected language
      if (!translated && currentLanguage !== 'en') {
        translated = resolveKey(TRANSLATION_CATALOGS.en, keyPath);
      }

      if (!translated) {
        // Fallback to key itself
        return keyPath;
      }

      // Parameter substitution if provided (e.g. {count})
      if (params) {
        for (const [key, val] of Object.entries(params)) {
          translated = translated.replace(new RegExp(`{${key}}`, 'g'), String(val));
        }
      }

      return translated;
    },
    [currentLanguage]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      currentLanguage,
      setLanguage,
      t,
      isRTL,
      direction,
      languageMetadata,
      supportedLanguages: SUPPORTED_LANGUAGES,
      typographyManager,
      isLoaded,
    }),
    [
      currentLanguage,
      setLanguage,
      t,
      isRTL,
      direction,
      languageMetadata,
      typographyManager,
      isLoaded,
    ]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (!context) {
    // Graceful fallback if invoked outside provider
    const fallbackManager = new LanguageTypographyManager(DEFAULT_LANGUAGE_CODE);
    return {
      currentLanguage: DEFAULT_LANGUAGE_CODE,
      setLanguage: () => {},
      t: (keyPath: string) => resolveKey(TRANSLATION_CATALOGS.en, keyPath) || keyPath,
      isRTL: false,
      direction: 'ltr',
      languageMetadata: LANGUAGE_MAP.get(DEFAULT_LANGUAGE_CODE)!,
      supportedLanguages: SUPPORTED_LANGUAGES,
      typographyManager: fallbackManager,
      isLoaded: true,
    };
  }
  return context;
}
