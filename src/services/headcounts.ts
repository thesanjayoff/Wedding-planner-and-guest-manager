import type {
  ActualAttendanceRecord,
  DietType,
  ForecastAssumptions,
  Household,
  RsvpRecord,
  WeddingEvent,
} from '../types/domain';
import { getEventInvitationList } from './events-capacity';

export const DEFAULT_FORECAST_ASSUMPTIONS: ForecastAssumptions = {
  confirmedShowUpRate: 0.94,
  tentativeShowUpRate: 0.55,
  noReplyShowUpRate: 0.25,
  cateringBufferPercent: 10,
  calibratedFromPastWeddings: 0,
};

export interface EventHeadcountDashboard {
  eventId: string;
  eventNameEn: string;
  eventNameTa: string;
  invitedHouseholds: number;
  confirmedHouseholds: number;
  declinedHouseholds: number;
  tentativeHouseholds: number;
  noReplyHouseholds: number;
  confirmedPeople: {
    total: number;
    adults: number;
    children: number;
    seniors: number;
    byDiet: Record<DietType, number>;
  };
  logisticsNeeds: {
    accommodationPeople: number;
    transportPeople: number;
    specialSeatingPeople: number;
  };
  forecast: {
    lowPlates: number;
    expectedPlates: number;
    highPlates: number;
    recommendedCateringOrderWithBuffer: number;
    assumptionsLabelEn: string;
    assumptionsLabelTa: string;
  };
  thamboolamCount: number;
}

export interface ForecastCalibrationReport {
  eventId: string;
  forecastExpected: number;
  actualServed: number;
  absoluteError: number;
  percentageError: number;
  suggestedAssumptions: ForecastAssumptions;
}

export function computeEventHeadcount(
  event: WeddingEvent,
  households: Household[],
  rsvpRecords: RsvpRecord[],
  assumptions: ForecastAssumptions = DEFAULT_FORECAST_ASSUMPTIONS,
): EventHeadcountDashboard {
  const invited = getEventInvitationList(event.id, households);
  const rsvpByHousehold = new Map(
    rsvpRecords.filter((r) => !r.revokedAt).map((r) => [r.householdId, r]),
  );

  let confirmedHouseholds = 0;
  let declinedHouseholds = 0;
  let tentativeHouseholds = 0;
  let noReplyHouseholds = 0;

  let confirmedAdults = 0;
  let confirmedChildren = 0;
  let confirmedSeniors = 0;
  const byDiet: Record<DietType, number> = { veg: 0, non_veg: 0, jain: 0, egg: 0 };

  let tentativeGuests = 0;
  let noReplyGuests = 0;

  let accommodationPeople = 0;
  let transportPeople = 0;
  let specialSeatingPeople = 0;

  for (const { household, invitedMembersCount } of invited) {
    const rsvp = rsvpByHousehold.get(household.id);
    const evResp = rsvp?.responses.find((r) => r.eventId === event.id);

    const status = evResp
      ? evResp.status
      : household.invitationStatus === 'confirmed'
        ? 'attending'
        : household.invitationStatus === 'declined'
          ? 'declined'
          : household.invitationStatus === 'tentative'
            ? 'tentative'
            : 'no_reply';

    const activeMembers = household.members.filter(
      (m) => !m.deletedAt && (m.invitedEventIds.length === 0 || m.invitedEventIds.includes(event.id)),
    );

    if (status === 'attending') {
      confirmedHouseholds++;
      if (evResp) {
        confirmedAdults += evResp.adultsCount;
        confirmedChildren += evResp.childrenCount;
        confirmedSeniors += evResp.seniorsCount;
        for (const m of activeMembers) {
          if (evResp.attendingPersonIds.length === 0 || evResp.attendingPersonIds.includes(m.id)) {
            const pref = evResp.mealPreferences[m.id] ?? m.diet;
            byDiet[pref]++;
            if (m.mobilityNeeds) specialSeatingPeople++;
          }
        }
        if (evResp.needsAccommodation) accommodationPeople += evResp.adultsCount + evResp.childrenCount + evResp.seniorsCount;
        if (evResp.needsTransport) transportPeople += evResp.adultsCount + evResp.childrenCount + evResp.seniorsCount;
      } else {
        for (const m of activeMembers) {
          if (m.ageGroup === 'adult') confirmedAdults++;
          else if (m.ageGroup === 'child') confirmedChildren++;
          else confirmedSeniors++;
          byDiet[m.diet]++;
          if (m.needsAccommodation) accommodationPeople++;
          if (m.needsTransport) transportPeople++;
          if (m.mobilityNeeds) specialSeatingPeople++;
        }
      }
    } else if (status === 'declined') {
      declinedHouseholds++;
    } else if (status === 'tentative') {
      tentativeHouseholds++;
      tentativeGuests += invitedMembersCount;
    } else {
      noReplyHouseholds++;
      noReplyGuests += invitedMembersCount;
    }
  }

  const confirmedTotal = confirmedAdults + confirmedChildren + confirmedSeniors;
  const expected =
    confirmedTotal * assumptions.confirmedShowUpRate +
    tentativeGuests * assumptions.tentativeShowUpRate +
    noReplyGuests * assumptions.noReplyShowUpRate;

  const low =
    confirmedTotal * Math.max(0.8, assumptions.confirmedShowUpRate - 0.08) +
    tentativeGuests * Math.max(0.2, assumptions.tentativeShowUpRate - 0.2) +
    noReplyGuests * Math.max(0.05, assumptions.noReplyShowUpRate - 0.15);

  const high =
    confirmedTotal * Math.min(1, assumptions.confirmedShowUpRate + 0.05) +
    tentativeGuests * Math.min(0.95, assumptions.tentativeShowUpRate + 0.25) +
    noReplyGuests * Math.min(0.6, assumptions.noReplyShowUpRate + 0.2);

  const expectedPlates = Math.round(expected);
  const recommendedCateringOrderWithBuffer = Math.ceil(
    expectedPlates * (1 + assumptions.cateringBufferPercent / 100),
  );

  let thamboolamCount = 0;
  if (event.thamboolamRule === 'per_household') {
    thamboolamCount = confirmedHouseholds + Math.round(tentativeHouseholds * assumptions.tentativeShowUpRate);
  } else if (event.thamboolamRule === 'per_adult') {
    thamboolamCount = confirmedAdults + confirmedSeniors;
  }

  return {
    eventId: event.id,
    eventNameEn: event.nameEn,
    eventNameTa: event.nameTa,
    invitedHouseholds: invited.length,
    confirmedHouseholds,
    declinedHouseholds,
    tentativeHouseholds,
    noReplyHouseholds,
    confirmedPeople: {
      total: confirmedTotal,
      adults: confirmedAdults,
      children: confirmedChildren,
      seniors: confirmedSeniors,
      byDiet,
    },
    logisticsNeeds: {
      accommodationPeople,
      transportPeople,
      specialSeatingPeople,
    },
    forecast: {
      lowPlates: Math.round(low),
      expectedPlates,
      highPlates: Math.round(high),
      recommendedCateringOrderWithBuffer,
      assumptionsLabelEn: `Assumption-based estimate (${Math.round(assumptions.confirmedShowUpRate * 100)}% confirmed, ${Math.round(assumptions.tentativeShowUpRate * 100)}% tentative, ${Math.round(assumptions.noReplyShowUpRate * 100)}% no-reply, +${assumptions.cateringBufferPercent}% buffer)`,
      assumptionsLabelTa: `மதிப்பீட்டு அனுமானம் (உறுதி ${Math.round(assumptions.confirmedShowUpRate * 100)}%, நிச்சயமில்லாதது ${Math.round(assumptions.tentativeShowUpRate * 100)}%, பதிலில்லாதது ${Math.round(assumptions.noReplyShowUpRate * 100)}%, +${assumptions.cateringBufferPercent}% கூடுதல்)`,
    },
    thamboolamCount,
  };
}

/**
 * Compares pre-wedding forecast with actual post-wedding attendance and calibrates future assumptions.
 */
export function calibrateForecastFromActuals(
  dashboards: EventHeadcountDashboard[],
  actuals: ActualAttendanceRecord[],
  currentAssumptions: ForecastAssumptions,
): { reports: ForecastCalibrationReport[]; updatedAssumptions: ForecastAssumptions } {
  const reports: ForecastCalibrationReport[] = [];
  let ratioSum = 0;
  let count = 0;

  for (const actual of actuals) {
    const dash = dashboards.find((d) => d.eventId === actual.eventId);
    if (!dash || dash.forecast.expectedPlates === 0) continue;
    const absErr = Math.abs(actual.actualPlatesServed - dash.forecast.expectedPlates);
    const pctErr = (absErr / Math.max(1, actual.actualPlatesServed)) * 100;
    const ratio = actual.actualPlatesServed / dash.forecast.expectedPlates;
    ratioSum += ratio;
    count++;

    reports.push({
      eventId: actual.eventId,
      forecastExpected: dash.forecast.expectedPlates,
      actualServed: actual.actualPlatesServed,
      absoluteError: absErr,
      percentageError: Number(pctErr.toFixed(2)),
      suggestedAssumptions: currentAssumptions,
    });
  }

  if (count === 0) {
    return { reports, updatedAssumptions: currentAssumptions };
  }

  const avgRatio = ratioSum / count;
  const clamp = (v: number, min: number, max: number) => Number(Math.min(max, Math.max(min, v)).toFixed(3));
  const updatedAssumptions: ForecastAssumptions = {
    confirmedShowUpRate: clamp(currentAssumptions.confirmedShowUpRate * avgRatio, 0.75, 0.99),
    tentativeShowUpRate: clamp(currentAssumptions.tentativeShowUpRate * avgRatio, 0.25, 0.85),
    noReplyShowUpRate: clamp(currentAssumptions.noReplyShowUpRate * avgRatio, 0.05, 0.55),
    cateringBufferPercent: currentAssumptions.cateringBufferPercent,
    calibratedFromPastWeddings: currentAssumptions.calibratedFromPastWeddings + 1,
  };

  for (const r of reports) {
    r.suggestedAssumptions = updatedAssumptions;
  }

  return { reports, updatedAssumptions };
}
