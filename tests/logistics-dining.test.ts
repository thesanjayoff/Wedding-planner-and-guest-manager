import { describe, expect, it } from 'vitest';
import { createHousehold } from '../src/services/households';
import {
  allocateAccommodationRooms,
  getOutstationGuestSummaryByCity,
  planDiningSittings,
} from '../src/services/logistics-dining';
import type { Room, WeddingEvent } from '../src/types/domain';

const event: WeddingEvent = {
  id: 'ev1',
  weddingId: 'w1',
  nameEn: 'Muhurtham Sadya',
  nameTa: 'முகூர்த்த விருந்து',
  date: '2026-06-14',
  startTime: '11:30',
  endTime: '14:00',
  venueNameEn: 'Mahal',
  venueNameTa: 'மஹால்',
  venueAddress: 'Madurai',
  capacity: 750,
  areas: [],
  rituals: [],
  publishToGuests: true,
  thamboolamRule: 'per_household',
};

describe('Dining sitting planner, room allocator, and outstation logistics', () => {
  it('plans dining sittings with senior priority and must-sit-together groups', () => {
    const seniorHh = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Thatha Paatti',
      side: 'bride',
      relationship: 'Grandparents',
      inviterId: 'inv1',
      city: 'Madurai',
      phones: ['9840011111'],
      invitedEventIds: ['ev1'],
      members: [
        { nameEn: 'Thatha', ageGroup: 'senior', diet: 'veg' },
        { nameEn: 'Paatti', ageGroup: 'senior', diet: 'veg', mobilityNeeds: 'Walker' },
      ],
    });
    const groupA = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Friend A',
      side: 'groom',
      relationship: 'Friend',
      inviterId: 'inv2',
      city: 'Chennai',
      phones: ['9840022222'],
      invitedEventIds: ['ev1'],
      outstation: true,
      members: [
        { nameEn: 'F1', ageGroup: 'adult', diet: 'veg', needsAccommodation: true },
        { nameEn: 'F2', ageGroup: 'adult', diet: 'veg', needsAccommodation: true },
      ],
    });
    const groupB = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Friend B',
      side: 'groom',
      relationship: 'Friend',
      inviterId: 'inv2',
      city: 'Chennai',
      phones: ['9840033333'],
      invitedEventIds: ['ev1'],
      outstation: true,
      members: [
        { nameEn: 'F3', ageGroup: 'adult', diet: 'veg', needsAccommodation: true },
        { nameEn: 'F4', ageGroup: 'adult', diet: 'veg', needsAccommodation: true },
      ],
    });

    const plan = planDiningSittings({
      event,
      households: [groupA, groupB, seniorHh],
      hallCapacityPerSitting: 4,
      numberOfSittings: 2,
      minutesPerSitting: 40,
      sittingStartTime: '11:45',
      mustSitTogetherGroups: [[groupA.id, groupB.id]],
    });

    expect(plan.unassignedHouseholdIds).toHaveLength(0);
    expect(plan.fitsWithinEventWindow).toBe(true);
    // Seniors prioritized into Sitting 1
    expect(plan.sittings[0].assignedHouseholdIds).toContain(seniorHh.id);
    // Friend A and Friend B kept in same sitting
    expect(plan.sittings[1].assignedHouseholdIds).toEqual([groupA.id, groupB.id]);
  });

  it('allocates lower-floor accessible rooms to seniors & mobility guests and summarizes outstation cities', () => {
    const elderStay = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Elder Uncle',
      side: 'bride',
      relationship: 'Periyappa',
      inviterId: 'inv1',
      city: 'Coimbatore',
      phones: ['9840044444'],
      outstation: true,
      members: [
        {
          nameEn: 'Elder',
          ageGroup: 'senior',
          diet: 'veg',
          mobilityNeeds: 'Knee pain',
          needsAccommodation: true,
        },
        { nameEn: 'Spouse', ageGroup: 'senior', diet: 'veg', needsAccommodation: true },
      ],
    });
    const youngStay = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Cousin',
      side: 'groom',
      relationship: 'Cousin',
      inviterId: 'inv2',
      city: 'Coimbatore',
      phones: ['9840055555'],
      outstation: true,
      members: [
        { nameEn: 'C1', ageGroup: 'adult', diet: 'veg', needsAccommodation: true },
        { nameEn: 'C2', ageGroup: 'adult', diet: 'veg', needsAccommodation: true },
      ],
    });

    const rooms: Room[] = [
      { id: 'r1', buildingName: 'Annex', roomNumber: '301', floor: 3, capacity: 2, accessible: false, assignedHouseholdIds: [], keysHandedOver: false },
      { id: 'r2', buildingName: 'Main', roomNumber: '101', floor: 0, capacity: 2, accessible: true, assignedHouseholdIds: [], keysHandedOver: false },
    ];

    const alloc = allocateAccommodationRooms(rooms, [youngStay, elderStay]);
    expect(alloc.unassignedHouseholdIds).toHaveLength(0);
    expect(alloc.accessibilityViolations).toHaveLength(0);
    expect(alloc.seniorLowerFloorViolations).toHaveLength(0);
    const groundRoom = alloc.rooms.find((r) => r.id === 'r2')!;
    expect(groundRoom.assignedHouseholdIds).toEqual([elderStay.id]);

    const cities = getOutstationGuestSummaryByCity([elderStay, youngStay]);
    expect(cities[0]).toEqual({ city: 'Coimbatore', householdsCount: 2, guestsCount: 4 });
  });
});
