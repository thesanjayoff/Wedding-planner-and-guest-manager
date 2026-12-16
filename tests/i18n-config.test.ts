import { describe, expect, it } from 'vitest';
import { APP_CONFIG } from '../src/config/app';
import { getAppDisplayName, getTranslations, t } from '../src/i18n';

describe('App config and bilingual i18n', () => {
  it('keeps the app name in a single config constant and enforces privacy defaults', () => {
    expect(APP_CONFIG.name).toBe('Kalyanam');
    expect(APP_CONFIG.nameTa).toBe('கல்யாணம்');
    expect(APP_CONFIG.telemetryEnabled).toBe(false);
    expect(APP_CONFIG.adsEnabled).toBe(false);
    expect(APP_CONFIG.dataSaleEnabled).toBe(false);
    expect(APP_CONFIG.aiEnabledByDefault).toBe(false);
    expect(APP_CONFIG.bulkMessagingEnabledByDefault).toBe(false);
    expect(APP_CONFIG.minTouchTargetPx).toBeGreaterThanOrEqual(48);
  });

  it('provides matching keys in Tamil Unicode and English translation bundles', () => {
    const en = getTranslations('en');
    const ta = getTranslations('ta');

    expect(Object.keys(ta)).toEqual(Object.keys(en));
    for (const section of Object.keys(en) as Array<keyof typeof en>) {
      expect(Object.keys(ta[section])).toEqual(Object.keys(en[section]));
    }
    expect(t('ta', 'moi.title')).toContain('மொய்');
    expect(t('en', 'moi.title')).toContain('Moi');
    expect(t('ta', 'app.dpdpNoticeBody')).toContain('DPDP');
    expect(getAppDisplayName('ta')).toContain(APP_CONFIG.nameTa);
  });
});
