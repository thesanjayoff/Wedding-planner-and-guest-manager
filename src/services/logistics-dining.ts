import type {
  DiningSitting,
  Household,
  Room,
  TransportTrip,
  WeddingEvent,
} from '../types/domain';

export interface DiningSittingPlanResult {
  eventId: string;
  sittings: DiningSitting[];
  unassignedHouseholdIds: string[];
  totalAssignedGuests: number;
  totalDurationMinutes: number;
  fitsWithinEventWindow: boolean;
}

export interface RoomAllocationResult {
  rooms: Room[];
  unassignedHouseholdIds: string[];
  seniorLowerFloorViolations: string[];
  accessibilityViolations: string[];
}

export interface OutstationCitySummary {
  city: string;
  householdsCount: number;
  guestsCount: number;
}

function addMinutes(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = (h || 0) * 60 + (m || 0) + mins;
  const nh = Math.floor(total / 60) % 24;
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * Constraint-based heuristic solver for dining hall sittings (panthi).
 * Keeps households and `mustSitTogetherGroups` in the same sitting, prioritizes seniors & mobility-needs
 * households for earlier sittings, respects sitting capacity, and verifies event window fit.
 */
export function planDiningSittings(input: {
  event: WeddingEvent;
  households: Household[];
  hallCapacityPerSitting: number;
  numberOfSittings: number;
  minutesPerSitting: number;
  sittingStartTime?: string;
  mustSitTogetherGroups?: string[][]; // arrays of householdIds
}): DiningSittingPlanResult {
  const startBase = input.sittingStartTime ?? input.event.startTime;
  const activeHouseholds = input.households.filter(
    (h) =>
      !h.deletedAt &&
      h.invitationStatus !== 'declined' &&
      (h.invitedEventIds.length === 0 || h.invitedEventIds.includes(input.event.id)),
  );

  const hhMap = new Map(activeHouseholds.map((h) => [h.id, h]));

  const guestCount = (h: Household) =>
    Math.max(1, h.members.filter((m) => !m.deletedAt).length);

  const hasSeniorOrMobility = (h: Household) =>
    h.members.some((m) => !m.deletedAt && (m.ageGroup === 'senior' || Boolean(m.mobilityNeeds)));

  // Build atomic seating units (grouped households stay together)
  const assignedToGroup = new Set<string>();
  const units: Array<{ householdIds: string[]; guests: number; priority: number }> = [];

  for (const group of input.mustSitTogetherGroups ?? []) {
    const validIds = group.filter((id) => hhMap.has(id) && !assignedToGroup.has(id));
    if (validIds.length === 0) continue;
    let guests = 0;
    let priority = 0;
    for (const id of validIds) {
      assignedToGroup.add(id);
      const h = hhMap.get(id)!;
      guests += guestCount(h);
      if (hasSeniorOrMobility(h)) priority = 2;
      else if (h.priorityTier === 'A') priority = Math.max(priority, 1);
    }
    units.push({ householdIds: validIds, guests, priority });
  }

  for (const h of activeHouseholds) {
    if (assignedToGroup.has(h.id)) continue;
    const priority = hasSeniorOrMobility(h) ? 2 : h.priorityTier === 'A' ? 1 : 0;
    units.push({
      householdIds: [h.id],
      guests: guestCount(h),
      priority,
    });
  }

  // Sort: seniors/accessibility first, then tier A, then larger units first (Best-Fit Decreasing)
  units.sort((a, b) => b.priority - a.priority || b.guests - a.guests);

  const sittings: DiningSitting[] = Array.from({ length: input.numberOfSittings }, (_, idx) => ({
    id: `sit_${input.event.id}_${idx + 1}`,
    eventId: input.event.id,
    sittingNumber: idx + 1,
    startTime: addMinutes(startBase, idx * input.minutesPerSitting),
    durationMinutes: input.minutesPerSitting,
    capacity: input.hallCapacityPerSitting,
    assignedHouseholdIds: [],
    assignedGuestsCount: 0,
  }));

  const unassignedHouseholdIds: string[] = [];

  for (const unit of units) {
    // First-fit into earliest sitting with enough capacity (respecting senior priority order)
    const target = sittings.find(
      (s) => s.assignedGuestsCount + unit.guests <= s.capacity,
    );
    if (target) {
      target.assignedHouseholdIds.push(...unit.householdIds);
      target.assignedGuestsCount += unit.guests;
    } else {
      unassignedHouseholdIds.push(...unit.householdIds);
    }
  }

  const totalAssignedGuests = sittings.reduce((s, sit) => s + sit.assignedGuestsCount, 0);
  const totalDurationMinutes = input.numberOfSittings * input.minutesPerSitting;
  const lastEnd = toMinutes(startBase) + totalDurationMinutes;
  const eventEnd = toMinutes(input.event.endTime);

  return {
    eventId: input.event.id,
    sittings,
    unassignedHouseholdIds,
    totalAssignedGuests,
    totalDurationMinutes,
    fitsWithinEventWindow: lastEnd <= eventEnd || eventEnd < toMinutes(startBase),
  };
}

/**
 * Allocates accommodation rooms to households needing stay, keeping families together
 * and prioritizing lower-floor/accessible rooms for seniors and mobility needs.
 */
export function allocateAccommodationRooms(
  rooms: Room[],
  households: Household[],
): RoomAllocationResult {
  const workingRooms: Room[] = rooms.map((r) => ({
    ...r,
    assignedHouseholdIds: [...r.assignedHouseholdIds],
  }));

  const needsRoom = households.filter(
    (h) =>
      !h.deletedAt &&
      h.invitationStatus !== 'declined' &&
      h.members.some((m) => !m.deletedAt && m.needsAccommodation),
  );

  const needInfo = needsRoom.map((h) => {
    const active = h.members.filter((m) => !m.deletedAt);
    const bedsNeeded = active.filter((m) => m.needsAccommodation).length || active.length;
    const needsAccessible = active.some((m) => Boolean(m.mobilityNeeds));
    const hasSenior = active.some((m) => m.ageGroup === 'senior');
    return { household: h, bedsNeeded, needsAccessible, hasSenior };
  });

  // Accessibility & seniors first, then larger families
  needInfo.sort(
    (a, b) =>
      Number(b.needsAccessible) - Number(a.needsAccessible) ||
      Number(b.hasSenior) - Number(a.hasSenior) ||
      b.bedsNeeded - a.bedsNeeded,
  );

  const usedCapacity = (r: Room) => {
    const hhMap = new Map(households.map((h) => [h.id, h]));
    return r.assignedHouseholdIds.reduce((sum, id) => {
      const hh = hhMap.get(id);
      if (!hh) return sum;
      return sum + Math.max(1, hh.members.filter((m) => !m.deletedAt && m.needsAccommodation).length);
    }, 0);
  };

  const unassignedHouseholdIds: string[] = [];
  const seniorLowerFloorViolations: string[] = [];
  const accessibilityViolations: string[] = [];

  for (const item of needInfo) {
    const candidates = workingRooms.filter(
      (r) => r.capacity - usedCapacity(r) >= item.bedsNeeded && r.assignedHouseholdIds.length === 0,
    );
    const sharedCandidates = workingRooms.filter(
      (r) => r.capacity - usedCapacity(r) >= item.bedsNeeded,
    );
    const pool = candidates.length > 0 ? candidates : sharedCandidates;

    if (pool.length === 0) {
      unassignedHouseholdIds.push(item.household.id);
      continue;
    }

    // Score rooms: prefer accessible & lower floor for seniors/mobility, and tightest capacity fit
    pool.sort((a, b) => {
      if (item.needsAccessible && a.accessible !== b.accessible) {
        return Number(b.accessible) - Number(a.accessible);
      }
      if ((item.hasSenior || item.needsAccessible) && a.floor !== b.floor) {
        return a.floor - b.floor;
      }
      return a.capacity - b.capacity;
    });

    const chosen = pool[0];
    chosen.assignedHouseholdIds.push(item.household.id);

    if (item.needsAccessible && !chosen.accessible) {
      accessibilityViolations.push(item.household.id);
    }
    if (item.hasSenior && chosen.floor > 1) {
      seniorLowerFloorViolations.push(item.household.id);
    }
  }

  return {
    rooms: workingRooms,
    unassignedHouseholdIds,
    seniorLowerFloorViolations,
    accessibilityViolations,
  };
}

export function getOutstationGuestSummaryByCity(households: Household[]): OutstationCitySummary[] {
  const byCity = new Map<string, OutstationCitySummary>();
  for (const hh of households) {
    if (hh.deletedAt || !hh.outstation || hh.invitationStatus === 'declined') continue;
    const city = hh.city || 'Unknown';
    const existing = byCity.get(city) ?? { city, householdsCount: 0, guestsCount: 0 };
    existing.householdsCount++;
    existing.guestsCount += hh.members.filter((m) => !m.deletedAt).length;
    byCity.set(city, existing);
  }
  return Array.from(byCity.values()).sort((a, b) => b.guestsCount - a.guestsCount);
}

export function getArrivalsTimeline(trips: TransportTrip[]): TransportTrip[] {
  return [...trips].sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));
}
