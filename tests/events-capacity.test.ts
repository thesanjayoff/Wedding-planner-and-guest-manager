import { describe, expect, it } from 'vitest';
import {
  detectEventScheduleConflicts,
  generateEventsICalendar,
  getEventInvitationList,
  reconcileEventCapacities,
  simulateCapacityWhatIf,
} from '../src/services/events-capacity';
import { createHousehold } from '../src/services/households';
import type { WeddingEvent } from '../src/types/domain';

const events: WeddingEvent[] = [
  {
    id: 'ev_muhurtham',
    weddingId: 'w1',
    nameEn: 'Muhurtham',
    nameTa: 'முகூர்த்தம்',
    date: '2026-06-14',
    startTime: '07:30',
    endTime: '10:30',
    muhurthamWindow: '09:00 - 10:15',
    venueNameEn: 'Sri Lakshmi Mahal',
    venueNameTa: 'ஸ்ரீ லக்ஷ்மி மஹால்',
    venueAddress: 'Anna Nagar, Madurai',
    capacity: 6,
    areas: [
      { id: 'ar1', nameEn: 'Main Mandapam', nameTa: 'பிரதான மண்டபம்', capacity: 6 },
      { id: 'ar2', nameEn: 'Dining Hall', nameTa: 'பந்தி மண்டபம்', capacity: 3, isDiningHall: true, sittingCapacity: 3 },
    ],
    rituals: [],
    publishToGuests: true,
    thamboolamRule: 'per_household',
  },
  {
    id: 'ev_reception',
    weddingId: 'w1',
    nameEn: 'Reception',
    nameTa: 'வரவேற்பு',
    date: '2026-06-14',
    startTime: '10:45',
    endTime: '14:00',
    venueNameEn: 'Grand Convention Hall',
    venueNameTa: 'கிராண்ட் அரங்கம்',
    venueAddress: 'KK Nagar, Madurai',
    travelMinutesFromMain: 40,
    capacity: 10,
    areas: [],
    rituals: [],
    publishToGuests: true,
    thamboolamRule: 'none',
  },
];

describe('Multi-event invitations, schedule conflicts, and capacity reconciliation', () => {
  it('detects travel buffer conflicts and exports valid Tamil/English iCalendar', () => {
    const conflicts = detectEventScheduleConflicts(events);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].reason).toContain('travel buffer');

    const ics = generateEventsICalendar(events, 'ta');
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('முகூர்த்தம்');
    expect(ics).toContain('END:VCALENDAR');
  });

  it('reconciles event capacity and runs non-destructive what-if tier exclusions', () => {
    const h1 = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Ramasamy',
      side: 'bride',
      relationship: 'Uncle',
      inviterId: 'inv_1',
      priorityTier: 'A',
      city: 'Madurai',
      phones: ['9840011111'],
      invitationStatus: 'confirmed',
      invitedEventIds: ['ev_muhurtham', 'ev_reception'],
      members: [
        { nameEn: 'Ramasamy', ageGroup: 'adult', diet: 'veg' },
        { nameEn: 'Valli', ageGroup: 'adult', diet: 'veg' },
        { nameEn: 'Kavin', ageGroup: 'child', diet: 'veg' },
        { nameEn: 'Paatti', ageGroup: 'senior', diet: 'veg' },
      ],
    });
    const h2 = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Gopal',
      side: 'groom',
      relationship: 'Colleague',
      inviterId: 'inv_2',
      priorityTier: 'C',
      city: 'Madurai',
      phones: ['9840022222'],
      invitationStatus: 'not_invited',
      invitedEventIds: ['ev_muhurtham', 'ev_reception'],
      members: [
        { nameEn: 'Gopal', ageGroup: 'adult', diet: 'non_veg' },
        { nameEn: 'Priya', ageGroup: 'adult', diet: 'non_veg' },
        { nameEn: 'Ananya', ageGroup: 'child', diet: 'veg' },
      ],
    });
    const h3 = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Suresh',
      side: 'groom',
      relationship: 'Friend',
      inviterId: 'inv_2',
      priorityTier: 'B',
      city: 'Chennai',
      phones: ['9840033333'],
      invitationStatus: 'invited',
      invitedEventIds: ['ev_reception'], // Reception only
      members: [{ nameEn: 'Suresh', ageGroup: 'adult', diet: 'veg' }],
    });

    expect(getEventInvitationList('ev_muhurtham', [h1, h2, h3])).toHaveLength(2);
    expect(getEventInvitationList('ev_reception', [h1, h2, h3])).toHaveLength(3);

    const reports = reconcileEventCapacities(events, [h1, h2, h3]);
    expect(reports[0].invitedGuestsCount).toBe(7);
    expect(reports[0].overflowByInvited).toBe(1);
    expect(reports[0].withinCapacity).toBe(false);

    const whatIf = simulateCapacityWhatIf(events, [h1, h2, h3], {
      tiers: ['C'],
      sides: ['groom'],
    });
    expect(whatIf.excludedHouseholdsCount).toBe(1);
    expect(whatIf.perEventImpact[0].afterInvitedGuests).toBe(4);
    expect(whatIf.perEventImpact[0].fitsWithinCapacity).toBe(true);
    expect(whatIf.neutralFamilySummaryEn).toContain('No guests are deleted');
    expect(whatIf.neutralFamilySummaryTa).toContain('நீக்கப்படாது');
  });
});
