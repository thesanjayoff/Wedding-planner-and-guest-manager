import { DEFAULT_BUDGET_CATEGORIES, appendPaymentEntry } from '../services/budget-vendors';
import { buildPlanningTimelineTasks } from '../services/checkin-checklists';
import { createHousehold } from '../services/households';
import { appendMoiEntry } from '../services/moi-ledger';
import { createRsvpRecord, recordManualRsvp } from '../services/rsvp';
import type {
  BudgetLine,
  Collaborator,
  Household,
  InviterProfile,
  MoiLedgerEntry,
  PaymentEntry,
  Room,
  RsvpRecord,
  TransportTrip,
  Vendor,
  Wedding,
  WeddingEvent,
} from '../types/domain';

export interface DemoWeddingBundle {
  wedding: Wedding;
  events: WeddingEvent[];
  inviters: InviterProfile[];
  collaborators: Collaborator[];
  households: Household[];
  rsvpRecords: RsvpRecord[];
  budgetLines: BudgetLine[];
  vendors: Vendor[];
  payments: PaymentEntry[];
  moiEntries: MoiLedgerEntry[];
  rooms: Room[];
  trips: TransportTrip[];
  tasks: ReturnType<typeof buildPlanningTimelineTasks>;
}

const TAMIL_FIRST_NAMES: Array<[string, string]> = [
  ['Sundaram', 'சுந்தரம்'],
  ['Meenakshi', 'மீனாட்சி'],
  ['Karthikeyan', 'கார்த்திகேயன்'],
  ['Lakshmi', 'லக்ஷ்மி'],
  ['Subramanian', 'சுப்பிரமணியன்'],
  ['Anandhi', 'ஆனந்தி'],
  ['Muruganandam', 'முருகானந்தம்'],
  ['Kavitha', 'கவிதா'],
  ['Senthil', 'செந்தில்'],
  ['Deepa', 'தீபா'],
  ['Raghavan', 'ராகவன்'],
  ['Valli', 'வள்ளி'],
  ['Natarajan', 'நடராஜன்'],
  ['Priyadharshini', 'பிரியதர்ஷினி'],
  ['Balasubramanian', 'பாலசுப்பிரமணியன்'],
  ['Gayathri', 'காயத்ரி'],
  ['Aravind', 'அரவிந்த்'],
  ['Revathi', 'ரேவதி'],
  ['Sivakumar', 'சிவகுமார்'],
  ['Nandhini', 'நந்தினி'],
];

const CITIES = ['Madurai', 'Chennai', 'Coimbatore', 'Trichy', 'Thanjavur', 'Salem', 'Tirunelveli', 'Erode'];

/**
 * Generates a realistic demo wedding with 600 households across 4 events,
 * 6 delegated inviters, partial RSVPs, budget, vendors, payments, 120 rooms,
 * transport trips, checklists, and a Moi desk session.
 */
export function createDemoWeddingData(householdCount = 600): DemoWeddingBundle {
  const wedding: Wedding = {
    id: 'wed_kalyanam_demo',
    titleEn: 'Siddharth & Yazhini Wedding',
    titleTa: 'சித்தார்த் & யாழினி திருமணம்',
    coupleNamesEn: ['Siddharth', 'Yazhini'],
    coupleNamesTa: ['சித்தார்த்', 'யாழினி'],
    weddingDate: '2027-06-14',
    tradition: 'tamil_hindu',
    primaryCity: 'Madurai',
    familyHomeSafetyReminderAck: true,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-16T00:00:00Z',
  };

  const events: WeddingEvent[] = [
    {
      id: 'ev_nichayathartham',
      weddingId: wedding.id,
      nameEn: 'Nichayathartham (Engagement)',
      nameTa: 'நிச்சயதார்த்தம்',
      date: '2027-06-13',
      startTime: '10:00',
      endTime: '13:00',
      muhurthamWindow: '10:30 - 11:30',
      venueNameEn: 'Meenakshi Hall',
      venueNameTa: 'மீனாட்சி அரங்கம்',
      venueAddress: 'KK Nagar, Madurai',
      capacity: 350,
      areas: [{ id: 'ar_n1', nameEn: 'Main Hall', nameTa: 'பிரதான அரங்கம்', capacity: 350 }],
      dressCodeEn: 'Traditional Silk',
      dressCodeTa: 'பாரம்பரிய பட்டு',
      rituals: [],
      publishToGuests: true,
      rsvpDeadline: '2027-06-01T23:59:59Z',
      thamboolamRule: 'per_household',
    },
    {
      id: 'ev_nalangu',
      weddingId: wedding.id,
      nameEn: 'Nalangu & Sangeet',
      nameTa: 'நலங்கு & இசை மாலை',
      date: '2027-06-13',
      startTime: '17:30',
      endTime: '21:30',
      venueNameEn: 'Pandian Courtyard',
      venueNameTa: 'பாண்டியன் முற்றம்',
      venueAddress: 'KK Nagar, Madurai',
      travelMinutesFromMain: 10,
      capacity: 450,
      areas: [{ id: 'ar_nal1', nameEn: 'Courtyard', nameTa: 'முற்றம்', capacity: 450 }],
      rituals: [],
      publishToGuests: true,
      rsvpDeadline: '2027-06-01T23:59:59Z',
      thamboolamRule: 'none',
    },
    {
      id: 'ev_muhurtham',
      weddingId: wedding.id,
      nameEn: 'Muhurtham & Sadya',
      nameTa: 'முகூர்த்தம் & விருந்து',
      date: '2027-06-14',
      startTime: '07:30',
      endTime: '14:00',
      muhurthamWindow: '09:05 - 10:15',
      venueNameEn: 'Sri Lakshmi Mahal',
      venueNameTa: 'ஸ்ரீ லக்ஷ்மி மஹால்',
      venueAddress: 'Bypass Road, Madurai',
      travelMinutesFromMain: 20,
      capacity: 1200,
      areas: [
        { id: 'ar_m1', nameEn: 'Main Mandapam', nameTa: 'பிரதான மண்டபம்', capacity: 1200 },
        { id: 'ar_m2', nameEn: 'Panthi Dining Hall', nameTa: 'பந்தி மண்டபம்', capacity: 400, isDiningHall: true, sittingCapacity: 400 },
      ],
      rituals: [],
      publishToGuests: true,
      rsvpDeadline: '2027-06-01T23:59:59Z',
      thamboolamRule: 'per_household',
    },
    {
      id: 'ev_reception',
      weddingId: wedding.id,
      nameEn: 'Evening Reception',
      nameTa: 'வரவேற்பு',
      date: '2027-06-14',
      startTime: '18:30',
      endTime: '22:30',
      venueNameEn: 'Sri Lakshmi Mahal',
      venueNameTa: 'ஸ்ரீ லக்ஷ்மி மஹால்',
      venueAddress: 'Bypass Road, Madurai',
      travelMinutesFromMain: 0,
      capacity: 1500,
      areas: [
        { id: 'ar_r1', nameEn: 'Reception Lawn', nameTa: 'வரவேற்பு அரங்கம்', capacity: 1500 },
      ],
      rituals: [],
      publishToGuests: true,
      rsvpDeadline: '2027-06-05T23:59:59Z',
      thamboolamRule: 'per_adult',
    },
  ];

  const inviters: InviterProfile[] = Array.from({ length: 6 }, (_, i) => ({
    id: `inv_${i + 1}`,
    userId: `user_inv_${i + 1}`,
    nameEn: `Inviter ${i + 1} (${i < 3 ? 'Bride Side' : 'Groom Side'})`,
    nameTa: `அழைப்பாளர் ${i + 1}`,
    side: i < 3 ? 'bride' : 'groom',
    phone: `984010000${i}`,
  }));

  const collaborators: Collaborator[] = [
    { userId: 'user_couple', nameEn: 'Siddharth & Yazhini', nameTa: 'சித்தார்த் & யாழினி', role: 'couple', canViewMoiLedger: true },
    { userId: 'user_parent', nameEn: 'Appa & Amma', nameTa: 'அப்பா & அம்மா', role: 'parent', canViewMoiLedger: true },
    { userId: 'user_coord', nameEn: 'Ravi Coordinator', nameTa: 'ரவி ஒருங்கிணைப்பாளர்', role: 'coordinator', canViewMoiLedger: false },
    { userId: 'user_moi_vol_1', nameEn: 'Kumar (Moi Desk)', nameTa: 'குமார் (மொய் மேசை)', role: 'moi_volunteer', canViewMoiLedger: false },
    ...inviters.map((inv) => ({
      userId: inv.userId,
      nameEn: inv.nameEn,
      nameTa: inv.nameTa,
      role: 'inviter' as const,
      inviterId: inv.id,
      canViewMoiLedger: false,
    })),
  ];

  const households: Household[] = [];
  const rsvpRecords: RsvpRecord[] = [];

  for (let i = 0; i < householdCount; i++) {
    const [enFirst, taFirst] = TAMIL_FIRST_NAMES[i % TAMIL_FIRST_NAMES.length];
    const city = CITIES[i % CITIES.length];
    const outstation = city !== 'Madurai';
    const inviter = inviters[i % inviters.length];
    const side = inviter.side;
    const tier = i % 5 === 0 ? 'A' : i % 3 === 0 ? 'C' : 'B';

    const invitedEventIds =
      tier === 'A'
        ? ['ev_nichayathartham', 'ev_nalangu', 'ev_muhurtham', 'ev_reception']
        : tier === 'B'
          ? ['ev_muhurtham', 'ev_reception']
          : ['ev_reception'];

    const status =
      i % 10 < 5
        ? 'confirmed'
        : i % 10 < 7
          ? 'invited'
          : i % 10 === 7
            ? 'tentative'
            : i % 10 === 8
              ? 'declined'
              : 'not_invited';

    const hh = createHousehold({
      weddingId: wedding.id,
      headNameEn: `${enFirst} Family #${i + 1}`,
      headNameTa: `${taFirst} குடும்பம் #${i + 1}`,
      side,
      relationship: side === 'bride' ? 'Maternal Relative' : 'Paternal / Friend',
      inviterId: inviter.id,
      priorityTier: tier,
      city,
      phones: [`9840${String(100000 + i).slice(-6)}`],
      preferredLanguage: i % 3 === 0 ? 'en' : 'ta',
      invitationMethod: status === 'not_invited' ? 'not_yet' : i % 2 === 0 ? 'whatsapp' : 'card_in_person',
      invitationStatus: status,
      invitedEventIds,
      outstation,
      members: [
        {
          nameEn: `${enFirst} #${i + 1}`,
          nameTa: `${taFirst} #${i + 1}`,
          ageGroup: i % 6 === 0 ? 'senior' : 'adult',
          diet: i % 4 === 0 ? 'non_veg' : i % 15 === 0 ? 'jain' : 'veg',
          mobilityNeeds: i % 18 === 0 ? 'Wheelchair / ground seating' : undefined,
          needsAccommodation: outstation && i % 4 === 0,
          needsTransport: outstation && i % 5 === 0,
          invitedEventIds,
        },
        {
          nameEn: `Spouse ${i + 1}`,
          nameTa: `துணை ${i + 1}`,
          ageGroup: i % 6 === 0 ? 'senior' : 'adult',
          diet: i % 4 === 0 ? 'non_veg' : 'veg',
          needsAccommodation: outstation && i % 4 === 0,
          needsTransport: outstation && i % 5 === 0,
          invitedEventIds,
        },
      ],
    });

    households.push(hh);

    const { record } = createRsvpRecord({
      weddingId: wedding.id,
      householdId: hh.id,
      expiresAt: '2027-07-01T00:00:00Z',
    });

    if (status === 'confirmed' || status === 'declined' || status === 'tentative') {
      const rsvpStatus =
        status === 'confirmed' ? 'attending' : status === 'declined' ? 'declined' : 'tentative';
      rsvpRecords.push(
        recordManualRsvp(record, {
          source: 'whatsapp_reply',
          recordedByUserId: inviter.userId,
          responses: invitedEventIds.map((evId) => ({
            eventId: evId,
            status: rsvpStatus,
            attendingPersonIds: rsvpStatus === 'attending' ? hh.members.map((m) => m.id) : [],
            adultsCount: rsvpStatus === 'attending' ? hh.members.filter((m) => m.ageGroup === 'adult').length : 0,
            childrenCount: 0,
            seniorsCount: rsvpStatus === 'attending' ? hh.members.filter((m) => m.ageGroup === 'senior').length : 0,
            mealPreferences: {},
            needsAccommodation: hh.members.some((m) => m.needsAccommodation),
            needsTransport: hh.members.some((m) => m.needsTransport),
          })),
        }),
      );
    } else {
      rsvpRecords.push(record);
    }
  }

  const budgetLines: BudgetLine[] = DEFAULT_BUDGET_CATEGORIES.slice(0, 8).map((c, idx) => ({
    id: `bl_${c.category}`,
    weddingId: wedding.id,
    category: c.category,
    labelEn: c.labelEn,
    labelTa: c.labelTa,
    plannedInr: (idx + 1) * 75_000,
    contingencyInr: 15_000,
    costShareRule: idx % 2 === 0 ? { bridePercent: 50, groomPercent: 50 } : { bridePercent: 60, groomPercent: 40 },
  }));

  const vendors: Vendor[] = [
    {
      id: 'ven_mahal',
      weddingId: wedding.id,
      name: 'Sri Lakshmi Mahal',
      category: 'venue_mandapam',
      phone: '9842111222',
      agreedAmountInr: 350_000,
      scopeAndDeliverables: 'Main mandapam, 120 lodge rooms, dining hall',
      quotes: [],
      eventIds: ['ev_muhurtham', 'ev_reception'],
      coordinatorContactName: 'Ravi',
      coordinatorContactPhone: '9840088888',
      paymentSchedule: [
        { id: 'ps_1', label: 'Advance', dueDate: '2027-01-15', amountInr: 150_000 },
        { id: 'ps_2', label: 'Balance', dueDate: '2027-06-05', amountInr: 200_000 },
      ],
    },
    {
      id: 'ven_catering',
      weddingId: wedding.id,
      name: 'Madurai Annapoorna Catering',
      category: 'catering',
      phone: '9842333444',
      agreedAmountInr: 420_000,
      scopeAndDeliverables: 'Morning tiffin, Muhurtham banana leaf lunch, evening snacks',
      quotes: [],
      eventIds: ['ev_muhurtham', 'ev_reception'],
      coordinatorContactName: 'Ravi',
      coordinatorContactPhone: '9840088888',
      paymentSchedule: [{ id: 'ps_3', label: 'Advance', dueDate: '2027-03-01', amountInr: 150_000 }],
    },
  ];

  let payments: PaymentEntry[] = [];
  payments = appendPaymentEntry(payments, {
    weddingId: wedding.id,
    vendorId: 'ven_mahal',
    budgetLineId: 'bl_venue_mandapam',
    kind: 'payment',
    amountInr: 150_000,
    date: '2027-01-10',
    mode: 'bank_transfer',
    paidByName: 'Bride Father',
    paidBySide: 'bride',
    recordedByUserId: 'user_parent',
  });
  payments = appendPaymentEntry(payments, {
    weddingId: wedding.id,
    vendorId: 'ven_catering',
    budgetLineId: 'bl_catering',
    kind: 'payment',
    amountInr: 150_000,
    date: '2027-03-01',
    mode: 'upi',
    paidByName: 'Groom Father',
    paidBySide: 'groom',
    recordedByUserId: 'user_parent',
  });

  let moiEntries: MoiLedgerEntry[] = [];
  const moiSampleCount = Math.min(12, households.length);
  for (let i = 0; i < moiSampleCount; i++) {
    const hh = households[i];
    moiEntries = appendMoiEntry(moiEntries, {
      deviceId: 'desk_1',
      deviceCode: 'D1',
      weddingId: wedding.id,
      eventId: 'ev_muhurtham',
      householdId: hh.id,
      giverNameEn: hh.headNameEn,
      giverNameTa: hh.headNameTa,
      giverCity: hh.city,
      itemType: 'cash',
      amountInr: i % 3 === 0 ? 5001 : 2001,
      recordedByUserId: 'user_moi_vol_1',
    });
  }

  const rooms: Room[] = Array.from({ length: 120 }, (_, i) => ({
    id: `room_${i + 1}`,
    buildingName: i < 60 ? 'Mahal Lodge Block A' : 'Residency Block B',
    roomNumber: `${Math.floor(i / 20) + 1}${String((i % 20) + 1).padStart(2, '0')}`,
    floor: Math.floor(i / 30),
    capacity: i % 4 === 0 ? 4 : 2,
    accessible: i < 20,
    assignedHouseholdIds: [],
    keysHandedOver: false,
  }));

  const trips: TransportTrip[] = [
    {
      id: 'trip_1',
      weddingId: wedding.id,
      direction: 'pickup',
      hubType: 'railway_station',
      hubName: 'Madurai Junction',
      scheduledTime: '2027-06-13T06:30:00',
      vehicleLabel: 'Innova #1 (TN 58 AB 1234)',
      vehicleCapacity: 6,
      driverName: 'Pandian',
      driverPhone: '9842100001',
      householdIds: households.slice(0, 2).map((h) => h.id),
      passengerCount: 4,
      status: 'scheduled',
    },
  ];

  const tasks = buildPlanningTimelineTasks(wedding);

  return {
    wedding,
    events,
    inviters,
    collaborators,
    households,
    rsvpRecords,
    budgetLines,
    vendors,
    payments,
    moiEntries,
    rooms,
    trips,
    tasks,
  };
}
