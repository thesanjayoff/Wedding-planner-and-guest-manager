import en from './en.json';
import ta from './ta.json';
import { APP_CONFIG, type AppLocale } from '../config/app';

export type TranslationBundle = typeof en;

const bundles: Record<AppLocale, TranslationBundle> = { en, ta };

export function getTranslations(locale: AppLocale): TranslationBundle {
  return bundles[locale] ?? bundles[APP_CONFIG.defaultLocale];
}

export function getAppDisplayName(locale: AppLocale): string {
  return locale === 'ta' ? `${APP_CONFIG.nameTa} (${APP_CONFIG.name})` : APP_CONFIG.name;
}

/**
 * Translate a dot-separated key path (e.g. "moi.deskMode") with fallback to English.
 */
export function t(locale: AppLocale, path: string): string {
  const parts = path.split('.');
  let current: unknown = getTranslations(locale);
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      current = undefined;
      break;
    }
  }
  if (typeof current === 'string') return current;

  let fallback: unknown = en;
  for (const part of parts) {
    if (fallback && typeof fallback === 'object' && part in fallback) {
      fallback = (fallback as Record<string, unknown>)[part];
    } else {
      return path;
    }
  }
  return typeof fallback === 'string' ? fallback : path;
}
