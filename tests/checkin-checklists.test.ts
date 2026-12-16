import { describe, expect, it } from 'vitest';
import {
  buildHouseholdQrCheckInCode,
  buildPlanningTimelineTasks,
  closeWeddingArchive,
  getCheckInDashboard,
  getTodayTasksForUser,
  recordCheckIn,
  STARTER_TRADITION_TEMPLATES,
  verifyQrCheckInCode,
} from '../src/services/checkin-checklists';
import { createHousehold } from '../src/services/households';
import { createRsvpRecord } from '../src/services/rsvp';
import type { Wedding } from '../src/types/domain';

const wedding: Wedding = {
  id: 'w1',
  titleEn: 'Wedding',
  titleTa: 'திருமணம்',
  coupleNamesEn: ['A', 'B'],
  coupleNamesTa: ['அ', 'ஆ'],
  weddingDate: '2027-06-14',
  tradition: 'tamil_hindu',
  primaryCity: 'Madurai',
  familyHomeSafetyReminderAck: true,
  createdAt: '2026-12-16T00:00:00Z',
  updatedAt: '2026-12-16T00:00:00Z',
};

describe('QR check-in, multi-tradition starter checklists, and post-wedding archive', () => {
  it('provides editable starter templates for multiple traditions with cultural humility disclaimers', () => {
    for (const id of ['tamil_hindu', 'tamil_christian', 'tamil_muslim', 'interfaith_civil'] as const) {
      const tpl = STARTER_TRADITION_TEMPLATES[id];
      expect(tpl.starterDisclaimerEn.toLowerCase()).toContain('starter template');
      expect(tpl.tasks.length).toBeGreaterThanOrEqual(3);
    }

    const timeline = buildPlanningTimelineTasks(wedding, 'tamil_muslim');
    expect(timeline.some((t) => t.titleEn.includes('Nikah'))).toBe(true);
    expect(timeline.some((t) => t.notes?.includes('tnreginet.gov.in'))).toBe(true);

    const today = getTodayTasksForUser(timeline, 'u1', '2027-05-01');
    expect(today.length).toBeGreaterThan(0);
  });

  it('verifies offline QR check-in codes and tracks confirmed guests who have not arrived', () => {
    const h1 = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Arrived Guest',
      side: 'bride',
      relationship: 'Uncle',
      inviterId: 'inv1',
      city: 'Madurai',
      phones: ['9840011111'],
      invitationStatus: 'confirmed',
      invitedEventIds: ['ev1'],
      members: [
        { nameEn: 'G1', ageGroup: 'adult', diet: 'veg' },
        { nameEn: 'G2', ageGroup: 'adult', diet: 'veg' },
      ],
    });
    const h2 = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Not Yet Arrived',
      side: 'groom',
      relationship: 'Aunt',
      inviterId: 'inv2',
      city: 'Trichy',
      phones: ['9840022222'],
      invitationStatus: 'confirmed',
      invitedEventIds: ['ev1'],
    });

    const { record } = createRsvpRecord({
      weddingId: 'w1',
      householdId: h1.id,
      expiresAt: '2027-07-01T00:00:00Z',
    });

    const qr = buildHouseholdQrCheckInCode(h1.id, record.tokenHash);
    expect(verifyQrCheckInCode(qr, [record])).toEqual({ valid: true, householdId: h1.id });
    expect(verifyQrCheckInCode('KLY:fake:bad', [record])).toEqual({ valid: false });

    const checkIns = recordCheckIn([], {
      weddingId: 'w1',
      eventId: 'ev1',
      household: h1,
      method: 'qr',
      checkedInByUserId: 'coord_1',
    });

    const dash = getCheckInDashboard('ev1', [h1, h2], checkIns);
    expect(dash.arrivedHouseholdsCount).toBe(1);
    expect(dash.arrivedPeopleCount).toBe(2);
    expect(dash.confirmedNotArrivedHouseholds.map((h) => h.id)).toEqual([h2.id]);
  });

  it('closes the wedding, computes lessons, and schedules optional deletion', () => {
    const archive = closeWeddingArchive({
      wedding,
      dashboards: [],
      actuals: [
        {
          eventId: 'ev1',
          actualAdults: 300,
          actualChildren: 40,
          actualSeniors: 60,
          actualPlatesServed: 400,
          recordedAt: '2027-06-15T10:00:00Z',
        },
      ],
      payments: [],
      moiEntries: [],
      retentionDaysBeforeGuestDeletion: 90,
      closedAt: '2027-06-20T10:00:00Z',
    });

    expect(archive.closedWedding.closedAt).toBe('2027-06-20T10:00:00Z');
    expect(archive.scheduledGuestDeletionDate).toBe('2027-09-18');
  });
});
