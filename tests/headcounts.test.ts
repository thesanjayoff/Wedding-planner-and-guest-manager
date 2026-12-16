import { describe, expect, it } from 'vitest';
import {
  calibrateForecastFromActuals,
  computeEventHeadcount,
  DEFAULT_FORECAST_ASSUMPTIONS,
} from '../src/services/headcounts';
import { createHousehold } from '../src/services/households';
import { createRsvpRecord, submitGuestRsvp } from '../src/services/rsvp';
import type { WeddingEvent } from '../src/types/domain';

const muhurtham: WeddingEvent = {
  id: 'ev_muh',
  weddingId: 'w1',
  nameEn: 'Muhurtham',
  nameTa: 'முகூர்த்தம்',
  date: '2026-06-14',
  startTime: '09:00',
  endTime: '11:00',
  venueNameEn: 'Madurai Mahal',
  venueNameTa: 'மதுரை மஹால்',
  venueAddress: 'Madurai',
  capacity: 500,
  areas: [],
  rituals: [],
  publishToGuests: true,
  thamboolamRule: 'per_household',
};

describe('Headcounts, diet breakdowns, catering forecast, and post-wedding calibration', () => {
  it('computes live confirmed headcounts, diet counts, thamboolam, and assumption-labeled forecasts', () => {
    const h1 = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Confirmed Family',
      side: 'bride',
      relationship: 'Mama',
      inviterId: 'inv1',
      city: 'Madurai',
      phones: ['9840011111'],
      invitationStatus: 'confirmed',
      invitedEventIds: ['ev_muh'],
      members: [
        { nameEn: 'A', ageGroup: 'adult', diet: 'veg', mobilityNeeds: 'Wheelchair' },
        { nameEn: 'B', ageGroup: 'senior', diet: 'jain' },
        { nameEn: 'C', ageGroup: 'child', diet: 'veg' },
      ],
    });
    const h2 = createHousehold({
      weddingId: 'w1',
      headNameEn: 'No Reply Family',
      side: 'groom',
      relationship: 'Friend',
      inviterId: 'inv2',
      city: 'Chennai',
      phones: ['9840022222'],
      invitationStatus: 'invited',
      invitedEventIds: ['ev_muh'],
      members: [
        { nameEn: 'D', ageGroup: 'adult', diet: 'non_veg' },
        { nameEn: 'E', ageGroup: 'adult', diet: 'non_veg' },
      ],
    });

    const { record } = createRsvpRecord({
      weddingId: 'w1',
      householdId: h1.id,
      expiresAt: '2027-07-01T00:00:00Z',
    });
    const rsvp1 = submitGuestRsvp(record, [
      {
        eventId: 'ev_muh',
        status: 'attending',
        attendingPersonIds: h1.members.map((m) => m.id),
        adultsCount: 1,
        childrenCount: 1,
        seniorsCount: 1,
        mealPreferences: {
          [h1.members[0].id]: 'veg',
          [h1.members[1].id]: 'jain',
          [h1.members[2].id]: 'veg',
        },
        needsAccommodation: true,
        needsTransport: false,
      },
    ]);

    const dash = computeEventHeadcount(muhurtham, [h1, h2], [rsvp1]);
    expect(dash.confirmedHouseholds).toBe(1);
    expect(dash.noReplyHouseholds).toBe(1);
    expect(dash.confirmedPeople.total).toBe(3);
    expect(dash.confirmedPeople.byDiet.veg).toBe(2);
    expect(dash.confirmedPeople.byDiet.jain).toBe(1);
    expect(dash.logisticsNeeds.specialSeatingPeople).toBe(1);
    expect(dash.logisticsNeeds.accommodationPeople).toBe(3);
    expect(dash.thamboolamCount).toBe(1);
    expect(dash.forecast.assumptionsLabelEn).toContain('Assumption-based');
    expect(dash.forecast.lowPlates).toBeLessThanOrEqual(dash.forecast.expectedPlates);
    expect(dash.forecast.expectedPlates).toBeLessThanOrEqual(dash.forecast.highPlates);

    const calibration = calibrateForecastFromActuals(
      [dash],
      [
        {
          eventId: 'ev_muh',
          actualAdults: 2,
          actualChildren: 1,
          actualSeniors: 1,
          actualPlatesServed: 4,
          recordedAt: '2026-06-15T10:00:00Z',
        },
      ],
      DEFAULT_FORECAST_ASSUMPTIONS,
    );
    expect(calibration.reports).toHaveLength(1);
    expect(calibration.updatedAssumptions.calibratedFromPastWeddings).toBe(1);
  });
});
