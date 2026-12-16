import type { AppLocale } from '../config/app';
import type {
  Household,
  PriorityTier,
  RunOfShowItem,
  Side,
  WeddingEvent,
} from '../types/domain';

export interface EventCapacityReport {
  eventId: string;
  eventNameEn: string;
  eventNameTa: string;
  venueCapacity: number;
  diningSittingCapacity: number;
  invitedHouseholdsCount: number;
  invitedGuestsCount: number;
  confirmedGuestsCount: number;
  overflowByInvited: number;
  overflowByConfirmed: number;
  withinCapacity: boolean;
  areaBreakdown: Array<{
    areaId: string;
    nameEn: string;
    nameTa: string;
    capacity: number;
    isDiningHall: boolean;
  }>;
}

export interface WhatIfExclusionRule {
  tiers?: PriorityTier[];
  sides?: Side[];
  notInvitedYetOnly?: boolean;
}

export interface WhatIfReconciliationResult {
  ruleDescriptionEn: string;
  ruleDescriptionTa: string;
  excludedHouseholdIds: string[];
  excludedHouseholdsCount: number;
  excludedGuestsCount: number;
  perEventImpact: Array<{
    eventId: string;
    eventNameEn: string;
    eventNameTa: string;
    beforeInvitedGuests: number;
    afterInvitedGuests: number;
    capacity: number;
    overflowAfter: number;
    fitsWithinCapacity: boolean;
  }>;
  neutralFamilySummaryEn: string;
  neutralFamilySummaryTa: string;
}

export interface EventScheduleConflict {
  eventAId: string;
  eventBId: string;
  reason: string;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * Checks master event timeline for overlapping times or insufficient travel time between venues.
 */
export function detectEventScheduleConflicts(events: WeddingEvent[]): EventScheduleConflict[] {
  const sorted = [...events].sort((a, b) =>
    `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`),
  );
  const conflicts: EventScheduleConflict[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (a.date !== b.date) continue;

    const aEnd = toMinutes(a.endTime);
    const bStart = toMinutes(b.startTime);
    const gap = bStart - aEnd;
    const travelNeeded = a.venueNameEn === b.venueNameEn ? 0 : (b.travelMinutesFromMain ?? 30);

    if (gap < 0) {
      conflicts.push({
        eventAId: a.id,
        eventBId: b.id,
        reason: `${a.nameEn} (${a.endTime}) overlaps with ${b.nameEn} (${b.startTime})`,
      });
    } else if (gap < travelNeeded) {
      conflicts.push({
        eventAId: a.id,
        eventBId: b.id,
        reason: `Only ${gap} min gap between ${a.venueNameEn} and ${b.venueNameEn}; ${travelNeeded} min travel buffer needed`,
      });
    }
  }

  return conflicts;
}

/**
 * Returns households and active members invited to a specific event.
 */
export function getEventInvitationList(
  eventId: string,
  households: Household[],
): Array<{ household: Household; invitedMembersCount: number }> {
  const list: Array<{ household: Household; invitedMembersCount: number }> = [];
  for (const hh of households) {
    if (hh.deletedAt) continue;
    const activeMembers = hh.members.filter(
      (m) => !m.deletedAt && (m.invitedEventIds.includes(eventId) || hh.invitedEventIds.includes(eventId)),
    );
    if (hh.invitedEventIds.includes(eventId) || activeMembers.length > 0) {
      list.push({
        household: hh,
        invitedMembersCount: activeMembers.length > 0 ? activeMembers.length : hh.members.filter((m) => !m.deletedAt).length,
      });
    }
  }
  return list;
}

/**
 * Reconciles current guest counts against each event's venue & dining hall capacity.
 */
export function reconcileEventCapacities(
  events: WeddingEvent[],
  households: Household[],
): EventCapacityReport[] {
  return events.map((ev) => {
    const invited = getEventInvitationList(ev.id, households);
    let invitedGuestsCount = 0;
    let confirmedGuestsCount = 0;

    for (const item of invited) {
      if (item.household.invitationStatus === 'declined') continue;
      invitedGuestsCount += item.invitedMembersCount;
      if (item.household.invitationStatus === 'confirmed') {
        confirmedGuestsCount += item.invitedMembersCount;
      }
    }

    const diningAreas = ev.areas.filter((a) => a.isDiningHall);
    const diningSittingCapacity = diningAreas.reduce(
      (sum, a) => sum + (a.sittingCapacity ?? a.capacity),
      0,
    );

    const overflowByInvited = Math.max(0, invitedGuestsCount - ev.capacity);
    const overflowByConfirmed = Math.max(0, confirmedGuestsCount - ev.capacity);

    return {
      eventId: ev.id,
      eventNameEn: ev.nameEn,
      eventNameTa: ev.nameTa,
      venueCapacity: ev.capacity,
      diningSittingCapacity,
      invitedHouseholdsCount: invited.filter((i) => i.household.invitationStatus !== 'declined').length,
      invitedGuestsCount,
      confirmedGuestsCount,
      overflowByInvited,
      overflowByConfirmed,
      withinCapacity: overflowByInvited === 0,
      areaBreakdown: ev.areas.map((a) => ({
        areaId: a.id,
        nameEn: a.nameEn,
        nameTa: a.nameTa,
        capacity: a.capacity,
        isDiningHall: Boolean(a.isDiningHall),
      })),
    };
  });
}

/**
 * Non-destructive what-if capacity simulation using private priority tiers and sides.
 * Never deletes any household; produces a neutral family-meeting summary.
 */
export function simulateCapacityWhatIf(
  events: WeddingEvent[],
  households: Household[],
  rule: WhatIfExclusionRule,
): WhatIfReconciliationResult {
  const excludedIds = new Set<string>();
  let excludedGuestsCount = 0;

  for (const hh of households) {
    if (hh.deletedAt || hh.invitationStatus === 'declined') continue;
    const tierMatch = !rule.tiers || rule.tiers.includes(hh.priorityTier);
    const sideMatch = !rule.sides || rule.sides.includes(hh.side);
    const notInvitedMatch = !rule.notInvitedYetOnly || hh.invitationStatus === 'not_invited';

    if (tierMatch && sideMatch && notInvitedMatch) {
      excludedIds.add(hh.id);
      excludedGuestsCount += hh.members.filter((m) => !m.deletedAt).length;
    }
  }

  const perEventImpact = events.map((ev) => {
    const invited = getEventInvitationList(ev.id, households).filter(
      (item) => item.household.invitationStatus !== 'declined',
    );
    const beforeInvitedGuests = invited.reduce((sum, item) => sum + item.invitedMembersCount, 0);
    const afterInvitedGuests = invited
      .filter((item) => !excludedIds.has(item.household.id))
      .reduce((sum, item) => sum + item.invitedMembersCount, 0);
    const overflowAfter = Math.max(0, afterInvitedGuests - ev.capacity);

    return {
      eventId: ev.id,
      eventNameEn: ev.nameEn,
      eventNameTa: ev.nameTa,
      beforeInvitedGuests,
      afterInvitedGuests,
      capacity: ev.capacity,
      overflowAfter,
      fitsWithinCapacity: overflowAfter === 0,
    };
  });

  const tierText = rule.tiers?.join('/') ?? 'All';
  const sideText = rule.sides?.join('/') ?? 'All sides';
  const ruleDescriptionEn = `What-if scenario: pause ${tierText} tier (${sideText})${rule.notInvitedYetOnly ? ', not yet invited' : ''}`;
  const ruleDescriptionTa = `மாதிரித் திட்டம்: ${tierText} பிரிவு (${sideText})${rule.notInvitedYetOnly ? ', இன்னும் அழைக்காதவர்கள்' : ''} ஒத்திவைப்பு`;

  const fittingCount = perEventImpact.filter((e) => e.fitsWithinCapacity).length;
  const neutralFamilySummaryEn = `If the family pauses ${excludedIds.size} households (${excludedGuestsCount} guests) under this option, ${fittingCount} of ${perEventImpact.length} events fit within venue capacity. No guests are deleted.`;
  const neutralFamilySummaryTa = `இந்த விருப்பத்தில் ${excludedIds.size} குடும்பங்களை (${excludedGuestsCount} விருந்தினர்கள்) ஒத்திவைத்தால், ${perEventImpact.length} நிகழ்வுகளில் ${fittingCount} நிகழ்வுகள் மண்டப கொள்ளளவிற்குள் அடங்கும். எந்தப் பெயரும் நீக்கப்படாது.`;

  return {
    ruleDescriptionEn,
    ruleDescriptionTa,
    excludedHouseholdIds: Array.from(excludedIds),
    excludedHouseholdsCount: excludedIds.size,
    excludedGuestsCount,
    perEventImpact,
    neutralFamilySummaryEn,
    neutralFamilySummaryTa,
  };
}

/**
 * Generates an iCalendar (.ics) feed for family schedules and run-of-show items.
 */
export function generateEventsICalendar(
  events: WeddingEvent[],
  locale: AppLocale = 'en',
  calendarName = 'Kalyanam Wedding Schedule',
): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kalyanam//Family Wedding Planner//EN',
    `X-WR-CALNAME:${escapeIcs(calendarName)}`,
  ];

  for (const ev of events) {
    const dtDate = ev.date.replace(/-/g, '');
    const dtStart = `${dtDate}T${ev.startTime.replace(':', '')}00`;
    const dtEnd = `${dtDate}T${ev.endTime.replace(':', '')}00`;
    const summary = locale === 'ta' ? `${ev.nameTa} (${ev.nameEn})` : ev.nameEn;
    const location = locale === 'ta' ? `${ev.venueNameTa}, ${ev.venueAddress}` : `${ev.venueNameEn}, ${ev.venueAddress}`;
    const descParts = [
      ev.muhurthamWindow ? `Muhurtham: ${ev.muhurthamWindow}` : '',
      ev.dressCodeEn ? `Dress code: ${locale === 'ta' ? (ev.dressCodeTa ?? ev.dressCodeEn) : ev.dressCodeEn}` : '',
    ].filter(Boolean);

    lines.push(
      'BEGIN:VEVENT',
      `UID:${ev.id}@kalyanam.local`,
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      `SUMMARY:${escapeIcs(summary)}`,
      `LOCATION:${escapeIcs(location)}`,
      `DESCRIPTION:${escapeIcs(descParts.join(' | '))}`,
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

function escapeIcs(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/**
 * Filters run-of-show items for a specific role (e.g., vendor sees only their own items).
 */
export function getVisibleRunOfShow(
  items: RunOfShowItem[],
  role: RunOfShowItem['visibleToRoles'][number],
  vendorId?: string,
): RunOfShowItem[] {
  return items
    .filter((item) => {
      if (role === 'vendor') {
        return Boolean(vendorId && item.vendorId === vendorId);
      }
      return item.visibleToRoles.includes(role);
    })
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}
