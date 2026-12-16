import { describe, expect, it } from 'vitest';
import { createHousehold } from '../src/services/households';
import {
  buildReminderQueue,
  buildWhatsAppInvitation,
  canUseOptionalBulkAdapter,
  createRsvpRecord,
  recordManualRsvp,
  resolveGuestRsvpView,
  revokeRsvpRecord,
  RsvpRateLimiter,
  submitGuestRsvp,
} from '../src/services/rsvp';
import type { Wedding, WeddingEvent } from '../src/types/domain';

const wedding: Wedding = {
  id: 'w1',
  titleEn: 'Karthik & Janani Wedding',
  titleTa: 'கார்த்திக் & ஜனனி திருமணம்',
  coupleNamesEn: ['Karthik', 'Janani'],
  coupleNamesTa: ['கார்த்திக்', 'ஜனனி'],
  weddingDate: '2026-06-14',
  tradition: 'tamil_hindu',
  primaryCity: 'Madurai',
  familyHomeSafetyReminderAck: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const events: WeddingEvent[] = [
  {
    id: 'ev1',
    weddingId: 'w1',
    nameEn: 'Muhurtham',
    nameTa: 'முகூர்த்தம்',
    date: '2026-06-14',
    startTime: '09:00',
    endTime: '10:30',
    venueNameEn: 'Madurai Mahal',
    venueNameTa: 'மதுரை மஹால்',
    venueAddress: 'Bypass Road, Madurai',
    capacity: 500,
    areas: [],
    rituals: [],
    publishToGuests: true,
    rsvpDeadline: '2026-06-01T23:59:59Z',
    thamboolamRule: 'per_household',
  },
  {
    id: 'ev_private',
    weddingId: 'w1',
    nameEn: 'Private Family Sumangali',
    nameTa: 'குடும்ப பூஜை',
    date: '2026-06-13',
    startTime: '07:00',
    endTime: '08:30',
    venueNameEn: 'Home',
    venueNameTa: 'வீடு',
    venueAddress: '12 Secret Street',
    capacity: 30,
    areas: [],
    rituals: [],
    publishToGuests: false,
    thamboolamRule: 'none',
  },
];

describe('RSVP links, privacy scoping, WhatsApp sending, and reminders', () => {
  it('generates high-entropy revocable links scoped to only that household and hides private events/addresses', () => {
    const h1 = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Murugan Family',
      headNameTa: 'முருகன் குடும்பம்',
      side: 'bride',
      relationship: 'Mama',
      inviterId: 'inv_1',
      city: 'Trichy',
      privateAddress: '45 Private Home Lane',
      phones: ['9840011223'],
      preferredLanguage: 'ta',
      invitedEventIds: ['ev1', 'ev_private'],
    });

    const h2 = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Other Family',
      side: 'groom',
      relationship: 'Friend',
      inviterId: 'inv_2',
      city: 'Chennai',
      phones: ['9840099999'],
      invitedEventIds: ['ev1'],
    });

    const { record, rawToken } = createRsvpRecord({
      weddingId: 'w1',
      householdId: h1.id,
      expiresAt: '2026-07-01T00:00:00Z',
    });

    expect(rawToken.length).toBeGreaterThanOrEqual(40);

    const view = resolveGuestRsvpView({
      rawToken,
      wedding,
      events,
      households: [h1, h2],
      rsvpRecords: [record],
      familyContactPhone: '9840000001',
      nowIso: '2026-05-01T10:00:00Z',
    });

    expect(view).not.toBeNull();
    expect(view!.householdHeadTa).toBe('முருகன் குடும்பம்');
    expect(view!.events.map((e) => e.id)).toEqual(['ev1']);
    expect(JSON.stringify(view)).not.toContain('Other Family');
    expect(JSON.stringify(view)).not.toContain('45 Private Home Lane');
    expect(view!.optOutLine).toContain('STOP');

    // Update RSVP before deadline
    const updated = submitGuestRsvp(
      record,
      [
        {
          eventId: 'ev1',
          status: 'attending',
          attendingPersonIds: [h1.members[0].id],
          adultsCount: 2,
          childrenCount: 0,
          seniorsCount: 0,
          mealPreferences: { [h1.members[0].id]: 'veg' },
          needsAccommodation: true,
          needsTransport: false,
        },
      ],
      'Looking forward!',
      '2026-05-02T10:00:00Z',
    );
    expect(updated.responses[0].status).toBe('attending');

    // Revocation takes effect immediately
    const revoked = revokeRsvpRecord(updated);
    expect(
      resolveGuestRsvpView({
        rawToken,
        wedding,
        events,
        households: [h1, h2],
        rsvpRecords: [revoked],
        familyContactPhone: '9840000001',
      }),
    ).toBeNull();

    // Guessing wrong token fails
    expect(
      resolveGuestRsvpView({
        rawToken: 'guessed-token-123',
        wedding,
        events,
        households: [h1, h2],
        rsvpRecords: [updated],
        familyContactPhone: '9840000001',
      }),
    ).toBeNull();
  });

  it('rate limits brute-force token checks and disables bulk adapters by default', () => {
    const limiter = new RsvpRateLimiter(3, 60_000);
    expect(limiter.allow('ip1', 1000)).toBe(true);
    expect(limiter.allow('ip1', 1001)).toBe(true);
    expect(limiter.allow('ip1', 1002)).toBe(true);
    expect(limiter.allow('ip1', 1003)).toBe(false);

    expect(
      canUseOptionalBulkAdapter({
        enabled: false,
        providerName: 'twilio',
        explicitConsentAck: true,
        dltRegisteredAck: true,
        costWarningAck: true,
      }).allowed,
    ).toBe(false);
  });

  it('builds polite Tamil WhatsApp & SMS invitation links and escalates reminders gently', () => {
    const h1 = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Senthil Kumar',
      headNameTa: 'செந்தில் குமார்',
      side: 'bride',
      relationship: 'Chithappa',
      inviterId: 'inv_1',
      city: 'Salem',
      phones: ['9840012345'],
      preferredLanguage: 'ta',
      invitationStatus: 'invited',
      invitedEventIds: ['ev1'],
    });

    const { record, shareableUrl } = createRsvpRecord({
      weddingId: 'w1',
      householdId: h1.id,
      expiresAt: '2026-07-01T00:00:00Z',
    });

    const wa = buildWhatsAppInvitation({ household: h1, wedding, rsvpUrl: shareableUrl });
    expect(wa.whatsappUrl).toContain('https://wa.me/919840012345');
    expect(wa.message).toContain('செந்தில் குமார்');
    expect(wa.smsUrl).toContain('sms:+919840012345');

    const q0 = buildReminderQueue({ households: [h1], rsvpRecords: [record], wedding });
    expect(q0[0].nextAction).toBe('first_whatsapp_reminder');

    const q2 = buildReminderQueue({
      households: [h1],
      rsvpRecords: [{ ...record, reminderCount: 2 }],
      wedding,
    });
    expect(q2[0].nextAction).toBe('phone_call_task');

    const manual = recordManualRsvp(record, {
      source: 'phone_call',
      recordedByUserId: 'user_parent',
      responses: [
        {
          eventId: 'ev1',
          status: 'attending',
          attendingPersonIds: [h1.members[0].id],
          adultsCount: 2,
          childrenCount: 1,
          seniorsCount: 0,
          mealPreferences: {},
          needsAccommodation: false,
          needsTransport: false,
        },
      ],
    });
    expect(manual.source).toBe('phone_call');
    expect(manual.recordedByUserId).toBe('user_parent');
  });
});
