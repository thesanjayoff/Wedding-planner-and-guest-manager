import { createHash } from 'node:crypto';
import type { AppLocale } from '../config/app';
import { t } from '../i18n';
import type {
  Household,
  RsvpEventResponse,
  RsvpRecord,
  Wedding,
  WeddingEvent,
} from '../types/domain';
import { normalizePhone, sanitizeImportedText } from '../utils/tamil';

export interface GuestRsvpPageView {
  weddingTitleEn: string;
  weddingTitleTa: string;
  coupleNamesEn: [string, string];
  coupleNamesTa: [string, string];
  householdHeadEn: string;
  householdHeadTa: string;
  preferredLanguage: AppLocale;
  members: Array<{
    id: string;
    nameEn: string;
    nameTa: string;
    ageGroup: string;
    diet: string;
  }>;
  events: Array<{
    id: string;
    nameEn: string;
    nameTa: string;
    date: string;
    startTime: string;
    endTime: string;
    muhurthamWindow?: string;
    venueNameEn: string;
    venueNameTa: string;
    venueAddress: string;
    venueMapUrl?: string;
    dressCodeEn?: string;
    dressCodeTa?: string;
    rsvpDeadline?: string;
  }>;
  existingResponses: RsvpEventResponse[];
  canEdit: boolean;
  familyContactPhone: string;
  safetyNotice: string;
  optOutLine: string;
}

export interface MessagingProviderAdapterConfig {
  enabled: boolean;
  providerName: string;
  explicitConsentAck: boolean;
  dltRegisteredAck: boolean;
  costWarningAck: boolean;
}

export interface ReminderTask {
  householdId: string;
  inviterId: string;
  headNameEn: string;
  headNameTa: string;
  phone: string;
  reminderCount: number;
  nextAction: 'first_whatsapp_reminder' | 'second_whatsapp_reminder' | 'phone_call_task';
  whatsappUrl: string;
}

/**
 * Generates a high-entropy (256-bit) unguessable URL token and its SHA-256 hash.
 */
export function generateHighEntropyToken(): { token: string; tokenHash: string } {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const token = Buffer.from(bytes).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createRsvpRecord(input: {
  weddingId: string;
  householdId: string;
  expiresAt: string;
  baseUrl?: string;
}): { record: RsvpRecord; shareableUrl: string; rawToken: string } {
  const { token, tokenHash } = generateHighEntropyToken();
  const baseUrl = input.baseUrl ?? 'https://kalyanam.local/rsvp';
  const record: RsvpRecord = {
    id: `rsvp_${tokenHash.slice(0, 16)}`,
    weddingId: input.weddingId,
    householdId: input.householdId,
    tokenHash,
    tokenPreview: `${token.slice(0, 6)}...${token.slice(-4)}`,
    expiresAt: input.expiresAt,
    source: 'guest_link',
    recordedAt: new Date().toISOString(),
    responses: [],
    reminderCount: 0,
    needsPhoneFollowUp: false,
  };
  return {
    record,
    rawToken: token,
    shareableUrl: `${baseUrl}/${token}`,
  };
}

export class RsvpRateLimiter {
  private readonly attempts = new Map<string, number[]>();
  constructor(
    private readonly maxAttempts = 10,
    private readonly windowMs = 60_000,
  ) {}

  allow(clientKey: string, nowMs = Date.now()): boolean {
    const recent = (this.attempts.get(clientKey) ?? []).filter((ts) => nowMs - ts < this.windowMs);
    if (recent.length >= this.maxAttempts) {
      this.attempts.set(clientKey, recent);
      return false;
    }
    recent.push(nowMs);
    this.attempts.set(clientKey, recent);
    return true;
  }
}

/**
 * Verifies a guest token and builds a strictly scoped view for ONLY that household.
 * Never exposes other guests, private notes, priority tiers, or home addresses.
 */
export function resolveGuestRsvpView(input: {
  rawToken: string;
  wedding: Wedding;
  events: WeddingEvent[];
  households: Household[];
  rsvpRecords: RsvpRecord[];
  familyContactPhone: string;
  nowIso?: string;
}): GuestRsvpPageView | null {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const presentedHash = hashToken(input.rawToken);
  const record = input.rsvpRecords.find((r) => r.tokenHash === presentedHash);
  if (!record) return null;
  if (record.revokedAt) return null;
  if (record.expiresAt < nowIso) return null;

  const household = input.households.find((h) => h.id === record.householdId && !h.deletedAt);
  if (!household) return null;

  const visibleEvents = input.events.filter(
    (ev) => ev.publishToGuests && household.invitedEventIds.includes(ev.id),
  );

  const deadlinePassed = visibleEvents.some((ev) => ev.rsvpDeadline && ev.rsvpDeadline < nowIso);

  return {
    weddingTitleEn: input.wedding.titleEn,
    weddingTitleTa: input.wedding.titleTa,
    coupleNamesEn: input.wedding.coupleNamesEn,
    coupleNamesTa: input.wedding.coupleNamesTa,
    householdHeadEn: household.headNameEn,
    householdHeadTa: household.headNameTa,
    preferredLanguage: household.preferredLanguage,
    members: household.members
      .filter((m) => !m.deletedAt)
      .map((m) => ({
        id: m.id,
        nameEn: m.nameEn,
        nameTa: m.nameTa,
        ageGroup: m.ageGroup,
        diet: m.diet,
      })),
    events: visibleEvents.map((ev) => ({
      id: ev.id,
      nameEn: ev.nameEn,
      nameTa: ev.nameTa,
      date: ev.date,
      startTime: ev.startTime,
      endTime: ev.endTime,
      muhurthamWindow: ev.muhurthamWindow,
      venueNameEn: ev.venueNameEn,
      venueNameTa: ev.venueNameTa,
      venueAddress: ev.venueAddress,
      venueMapUrl: ev.venueMapUrl,
      dressCodeEn: ev.dressCodeEn,
      dressCodeTa: ev.dressCodeTa,
      rsvpDeadline: ev.rsvpDeadline,
    })),
    existingResponses: record.responses,
    canEdit: !deadlinePassed,
    familyContactPhone: input.familyContactPhone,
    safetyNotice: t(household.preferredLanguage, 'rsvp.safetyWarning'),
    optOutLine: t(household.preferredLanguage, 'rsvp.optOutLine'),
  };
}

export function revokeRsvpRecord(record: RsvpRecord, nowIso = new Date().toISOString()): RsvpRecord {
  return { ...record, revokedAt: nowIso };
}

export function submitGuestRsvp(
  record: RsvpRecord,
  responses: RsvpEventResponse[],
  guestMessage?: string,
  nowIso = new Date().toISOString(),
): RsvpRecord {
  if (record.revokedAt) {
    throw new Error('RSVP link has been revoked');
  }
  if (record.expiresAt < nowIso) {
    throw new Error('RSVP link has expired');
  }
  return {
    ...record,
    source: 'guest_link',
    recordedAt: nowIso,
    guestMessage: guestMessage ? sanitizeImportedText(guestMessage, 400) : undefined,
    responses,
    needsPhoneFollowUp: false,
  };
}

export function recordManualRsvp(
  record: RsvpRecord,
  input: {
    source: 'phone_call' | 'in_person' | 'whatsapp_reply';
    recordedByUserId: string;
    responses: RsvpEventResponse[];
    guestMessage?: string;
    nowIso?: string;
  },
): RsvpRecord {
  return {
    ...record,
    source: input.source,
    recordedByUserId: input.recordedByUserId,
    recordedAt: input.nowIso ?? new Date().toISOString(),
    guestMessage: input.guestMessage ? sanitizeImportedText(input.guestMessage, 400) : undefined,
    responses: input.responses,
    needsPhoneFollowUp: false,
  };
}

/**
 * Generates a polite invitation message in Tamil or English and a WhatsApp click-to-chat URL
 * so the family sends from their own WhatsApp without any third-party bulk API.
 */
export function buildWhatsAppInvitation(input: {
  household: Household;
  wedding: Wedding;
  rsvpUrl: string;
  locale?: AppLocale;
  customNote?: string;
}): { message: string; whatsappUrl: string; smsUrl: string } {
  const locale = input.locale ?? input.household.preferredLanguage;
  const phone = normalizePhone(input.household.phones[0] ?? '');
  const e164Phone = phone.length === 10 ? `91${phone}` : phone;
  const optOut = t(locale, 'rsvp.optOutLine');

  const message =
    locale === 'ta'
      ? `அன்புள்ள ${input.household.headNameTa} குடும்பத்தினருக்கு வணக்கம்,\n\n${input.wedding.coupleNamesTa[0]} & ${input.wedding.coupleNamesTa[1]} ஆகியோரின் திருமண விழாவிற்கு தங்களையும் குடும்பத்தினரையும் அன்புடன் அழைக்கிறோம்.\n\nநிகழ்வு விவரங்கள் மற்றும் வருகை பதிலுக்கு (RSVP):\n${input.rsvpUrl}\n${input.customNote ? `\n${input.customNote}\n` : ''}\n${optOut}`
      : `Warm greetings to ${input.household.headNameEn} and family,\n\nWe joyfully invite you to celebrate the wedding of ${input.wedding.coupleNamesEn[0]} & ${input.wedding.coupleNamesEn[1]}.\n\nView schedule, venues & submit your RSVP:\n${input.rsvpUrl}\n${input.customNote ? `\n${input.customNote}\n` : ''}\n${optOut}`;

  const encoded = encodeURIComponent(message);
  return {
    message,
    whatsappUrl: `https://wa.me/${e164Phone}?text=${encoded}`,
    smsUrl: `sms:+${e164Phone}?body=${encoded}`,
  };
}

/**
 * Validates optional third-party messaging adapters (explicitly disabled by default).
 */
export function canUseOptionalBulkAdapter(config: MessagingProviderAdapterConfig): {
  allowed: boolean;
  reason?: string;
} {
  if (!config.enabled) {
    return { allowed: false, reason: 'Optional messaging adapters are disabled by default.' };
  }
  if (!config.explicitConsentAck || !config.dltRegisteredAck || !config.costWarningAck) {
    return {
      allowed: false,
      reason: 'Explicit guest consent, TRAI DLT registration, and cost acknowledgement are required.',
    };
  }
  return { allowed: true };
}

/**
 * Builds an inviter-grouped reminder queue with gentle escalation:
 * 0 reminders -> first WhatsApp reminder
 * 1 reminder -> second WhatsApp reminder
 * 2+ reminders -> phone call task for the responsible inviter
 */
export function buildReminderQueue(input: {
  households: Household[];
  rsvpRecords: RsvpRecord[];
  wedding: Wedding;
  rsvpBaseUrl?: string;
  inviterId?: string;
}): ReminderTask[] {
  const tasks: ReminderTask[] = [];
  const baseUrl = input.rsvpBaseUrl ?? 'https://kalyanam.local/rsvp';

  for (const hh of input.households) {
    if (hh.deletedAt) continue;
    if (input.inviterId && hh.inviterId !== input.inviterId) continue;
    if (hh.invitationStatus === 'confirmed' || hh.invitationStatus === 'declined') continue;

    const rsvp = input.rsvpRecords.find((r) => r.householdId === hh.id && !r.revokedAt);
    if (rsvp && rsvp.responses.length > 0 && rsvp.responses.every((resp) => resp.status !== 'tentative')) {
      continue;
    }

    const reminderCount = rsvp?.reminderCount ?? 0;
    const nextAction: ReminderTask['nextAction'] =
      reminderCount === 0
        ? 'first_whatsapp_reminder'
        : reminderCount === 1
          ? 'second_whatsapp_reminder'
          : 'phone_call_task';

    const { whatsappUrl } = buildWhatsAppInvitation({
      household: hh,
      wedding: input.wedding,
      rsvpUrl: `${baseUrl}/${rsvp?.tokenPreview ?? 'link'}`,
      customNote:
        hh.preferredLanguage === 'ta'
          ? 'உணவு மற்றும் தங்குமிட ஏற்பாடுகளுக்கு தங்கள் வருகையை உறுதி செய்யவும்.'
          : 'Kindly share your RSVP so we can arrange dining and stay comfortably.',
    });

    tasks.push({
      householdId: hh.id,
      inviterId: hh.inviterId,
      headNameEn: hh.headNameEn,
      headNameTa: hh.headNameTa,
      phone: hh.phones[0] ?? '',
      reminderCount,
      nextAction,
      whatsappUrl,
    });
  }

  return tasks;
}
