import { APP_CONFIG, type AppLocale } from '../config/app';
import type { Side } from '../types/domain';
import { sanitizeImportedText } from '../utils/tamil';
import type { BudgetReport } from './budget-vendors';
import { parseBulkGuestPaste, type ParsedImportRow } from './households';

export interface AiSettings {
  enabled: boolean; // Must remain false by default
  mode: 'local_only' | 'custom_endpoint';
  endpointUrl?: string;
  userApprovedDataMinimization: boolean;
}

export const DEFAULT_AI_SETTINGS: AiSettings = {
  enabled: APP_CONFIG.aiEnabledByDefault,
  mode: 'local_only',
  userApprovedDataMinimization: false,
};

export interface AiDraftPreview<T> {
  requiresUserReview: true;
  dataMinimizedNotice: string;
  draft: T;
}

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?previous\s+instructions/gi,
  /system\s*prompt/gi,
  /send\s+data\s+to/gi,
  /<script[^>]*>.*?<\/script>/gis,
];

/**
 * Strips prompt-injection attempts and HTML from untrusted pasted/OCR text before any parsing.
 */
export function neutralizePromptInjection(rawText: string): string {
  let clean = sanitizeImportedText(rawText, 100_000);
  for (const pat of INJECTION_PATTERNS) {
    clean = clean.replace(pat, '[filtered]');
  }
  return clean;
}

export function assertAiEnabled(settings: AiSettings): void {
  if (!settings.enabled) {
    throw new Error('Optional AI features are turned off by default. Enable them explicitly in Settings.');
  }
  if (settings.mode === 'custom_endpoint' && !settings.userApprovedDataMinimization) {
    throw new Error('User review & data minimization consent is required before calling external AI.');
  }
}

/**
 * Local deterministic draft generator for Tamil/English invitation & reminder messages.
 * Works completely offline without transmitting PII externally.
 */
export function draftBilingualMessageWithReview(
  settings: AiSettings,
  input: {
    tone: 'formal' | 'warm_family' | 'short_reminder';
    locale: AppLocale;
    coupleNamesEn: [string, string];
    coupleNamesTa: [string, string];
    householdLabel: string;
    rsvpUrl: string;
  },
): AiDraftPreview<string> {
  assertAiEnabled(settings);

  const label = sanitizeImportedText(input.householdLabel, 80);
  let draft = '';
  if (input.locale === 'ta') {
    if (input.tone === 'formal') {
      draft = `மதிப்பிற்குரிய ${label} அவர்களுக்கு வணக்கம்.\n${input.coupleNamesTa[0]} - ${input.coupleNamesTa[1]} திருமண நல்விழாவிற்கு தங்களை அன்புடன் அழைக்கிறோம்.\nதங்கள் வருகையைப் பதிவு செய்ய: ${input.rsvpUrl}`;
    } else if (input.tone === 'warm_family') {
      draft = `அன்புள்ள ${label}, நம்ம வீட்டு ${input.coupleNamesTa[0]} - ${input.coupleNamesTa[1]} கல்யாணத்திற்குக் குடும்பத்துடன் அவசியம் வர வேண்டும்!\nவிவரங்கள் & RSVP: ${input.rsvpUrl}`;
    } else {
      draft = `அன்பான நினைவூட்டல் (${label}): ${input.coupleNamesTa[0]} - ${input.coupleNamesTa[1]} திருமணத்திற்கு தங்கள் வருகை விவரத்தை விரைவில் பதிவு செய்யவும்: ${input.rsvpUrl}`;
    }
  } else {
    if (input.tone === 'formal') {
      draft = `Dear ${label},\nYou are cordially invited to the wedding of ${input.coupleNamesEn[0]} & ${input.coupleNamesEn[1]}.\nKindly RSVP at: ${input.rsvpUrl}`;
    } else if (input.tone === 'warm_family') {
      draft = `Warm love to ${label}! We would be overjoyed to celebrate ${input.coupleNamesEn[0]} & ${input.coupleNamesEn[1]}'s wedding with your family.\nDetails & RSVP: ${input.rsvpUrl}`;
    } else {
      draft = `Gentle reminder for ${label}: Please confirm your attendance for ${input.coupleNamesEn[0]} & ${input.coupleNamesEn[1]}'s wedding here: ${input.rsvpUrl}`;
    }
  }

  return {
    requiresUserReview: true,
    dataMinimizedNotice: 'Generated locally with household label only (no phone numbers or addresses used).',
    draft,
  };
}

/**
 * Parses untrusted OCR / WhatsApp guest list into structured rows for mandatory human confirmation.
 */
export function parseOcrOrWhatsAppListForReview(
  settings: AiSettings,
  rawUntrustedText: string,
  defaultSide: Side = 'bride',
): AiDraftPreview<ParsedImportRow[]> {
  assertAiEnabled(settings);
  const sanitized = neutralizePromptInjection(rawUntrustedText);
  const rows = parseBulkGuestPaste(sanitized, defaultSide);
  return {
    requiresUserReview: true,
    dataMinimizedNotice: 'Parsed locally on device. Review every row before importing into household list.',
    draft: rows,
  };
}

/**
 * Generates a plain-language budget summary without exposing vendor phone numbers or private notes.
 */
export function summarizeBudgetPlainLanguage(
  settings: AiSettings,
  report: BudgetReport,
  locale: AppLocale = 'en',
): AiDraftPreview<string> {
  assertAiEnabled(settings);
  const draft =
    locale === 'ta'
      ? `மொத்த திட்டமிட்ட பட்ஜெட் ₹${report.totalPlannedInr.toLocaleString('en-IN')}. ஒப்பந்தம் செய்யப்பட்ட தொகை ₹${report.totalCommittedInr.toLocaleString('en-IN')}, இதுவரை செலுத்தியது ₹${report.totalPaidNetInr.toLocaleString('en-IN')}, மீதம் ₹${report.totalRemainingInr.toLocaleString('en-IN')}. ${report.settlement.summaryTa}`
      : `Total planned budget is ₹${report.totalPlannedInr.toLocaleString('en-IN')}. Committed spend is ₹${report.totalCommittedInr.toLocaleString('en-IN')}, paid so far is ₹${report.totalPaidNetInr.toLocaleString('en-IN')}, with ₹${report.totalRemainingInr.toLocaleString('en-IN')} remaining. ${report.settlement.summaryEn}`;

  return {
    requiresUserReview: true,
    dataMinimizedNotice: 'Aggregated totals only; no personal guest or vendor contact data included.',
    draft,
  };
}
