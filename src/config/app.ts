/**
 * Single configuration constant for the application identity.
 * Change APP_CONFIG.name (and APP_CONFIG.nameTa) to rebrand the entire app.
 */
export const APP_CONFIG = {
  name: 'Kalyanam',
  nameTa: 'கல்யாணம்',
  shortDescriptionEn: 'Offline-first, privacy-first family wedding planner & guest manager',
  shortDescriptionTa: 'தனியுரிமை மற்றும் இணையமில்லா குடும்பத் திருமணத் திட்டமிடல் & விருந்தினர் மேலாளர்',
  storagePrefix: 'kalyanam_v1',
  defaultLocale: 'ta' as const,
  supportedLocales: ['en', 'ta'] as const,
  minTouchTargetPx: 48,
  telemetryEnabled: false,
  adsEnabled: false,
  dataSaleEnabled: false,
  aiEnabledByDefault: false,
  bulkMessagingEnabledByDefault: false,
} as const;

export type AppLocale = (typeof APP_CONFIG.supportedLocales)[number];
