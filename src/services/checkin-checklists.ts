import { createHash } from 'node:crypto';
import type {
  ActualAttendanceRecord,
  CheckInRecord,
  ChecklistTask,
  Household,
  MoiLedgerEntry,
  PaymentEntry,
  RsvpRecord,
  TraditionId,
  Wedding,
} from '../types/domain';
import { computeBudgetReport } from './budget-vendors';
import type { EventHeadcountDashboard } from './headcounts';

export interface TraditionTemplateInfo {
  tradition: TraditionId;
  labelEn: string;
  labelTa: string;
  starterDisclaimerEn: string;
  starterDisclaimerTa: string;
  tasks: Array<{
    category: ChecklistTask['category'];
    titleEn: string;
    titleTa: string;
    daysBeforeWedding: number;
    notes?: string;
  }>;
}

export const STARTER_TRADITION_TEMPLATES: Record<TraditionId, TraditionTemplateInfo> = {
  tamil_hindu: {
    tradition: 'tamil_hindu',
    labelEn: 'Tamil Hindu Tradition (Starter)',
    labelTa: 'தமிழ் இந்து மரபு (ஆரம்பப் பட்டியல்)',
    starterDisclaimerEn:
      'Starter template only — customs vary across communities and families. Elders should review and edit freely.',
    starterDisclaimerTa:
      'இது ஆரம்ப வழிகாட்டி மட்டுமே — குடும்ப மற்றும் சமூக வழக்கங்களுக்கு ஏற்ப பெரியவர்கள் மாற்றிக்கொள்ளலாம்.',
    tasks: [
      { category: 'ritual', titleEn: 'Lagna Pathirigai & Nichayathartham preparation', titleTa: 'லக்னப் பத்திரிகை & நிச்சயதார்த்த ஏற்பாடு', daysBeforeWedding: 60 },
      { category: 'ritual', titleEn: 'Pandalkal muhurtham & kolam arrangements', titleTa: 'பந்தக்கால் முகூர்த்தம் & கோல ஏற்பாடுகள்', daysBeforeWedding: 5 },
      { category: 'ritual', titleEn: 'Nalangu, Vratham & Kashi Yatra items', titleTa: 'நலங்கு, விரதம் & காசி யாத்திரை பொருட்கள்', daysBeforeWedding: 3 },
      { category: 'shopping', titleEn: 'Koorai saree, Muhurtham veshti & Mangalsutra (Thali)', titleTa: 'கூரைப் புடவை, முகூர்த்த வேஷ்டி & மாங்கல்யம்', daysBeforeWedding: 30 },
      { category: 'shopping', titleEn: 'Thamboolam bags, coconut, betel & turmeric', titleTa: 'தாம்பூலப் பை, தேங்காய், வெற்றிலை, மஞ்சள்', daysBeforeWedding: 7 },
      { category: 'documentation', titleEn: 'Prepare Hindu Marriage Registration documents (verify current steps on official portal)', titleTa: 'திருமணப் பதிவு ஆவணங்கள் (அதிகாரப்பூர்வ இணையதளத்தில் சரிபார்க்கவும்)', daysBeforeWedding: 15, notes: 'Verify latest procedure at https://tnreginet.gov.in/' },
    ],
  },
  tamil_christian: {
    tradition: 'tamil_christian',
    labelEn: 'Tamil Christian Tradition (Starter)',
    labelTa: 'தமிழ் கிறிஸ்தவ மரபு (ஆரம்பப் பட்டியல்)',
    starterDisclaimerEn:
      'Starter template only — parish and denomination practices differ. Elders and clergy should review and edit.',
    starterDisclaimerTa:
      'இது ஆரம்ப வழிகாட்டி மட்டுமே — சபை மற்றும் குடும்ப வழக்கத்திற்கு ஏற்ப மாற்றிக்கொள்ளலாம்.',
    tasks: [
      { category: 'ritual', titleEn: 'Confirm church banns & pre-marital preparation schedule', titleTa: 'தேவாலய அறிவிப்பு (Banns) & திருமண ஆயத்த வகுப்பு', daysBeforeWedding: 45 },
      { category: 'ritual', titleEn: 'Choir hymns, scripture readings & ring bearer plan', titleTa: 'பாடகர் குழு, வேத வாசிப்பு & மோதிர ஏற்பாடு', daysBeforeWedding: 14 },
      { category: 'shopping', titleEn: 'Bridal gown / silk saree, suit & wedding rings', titleTa: 'மணமகள் உடை, மணமகன் உடை & மோதிரங்கள்', daysBeforeWedding: 30 },
      { category: 'documentation', titleEn: 'Christian Marriage Register & official certificate steps (verify official rules)', titleTa: 'தேவாலயப் பதிவு & அரசு திருமணச் சான்றிதழ் (அதிகாரப்பூர்வ விதிகளைச் சரிபார்க்கவும்)', daysBeforeWedding: 20, notes: 'Verify latest procedure at https://tnreginet.gov.in/' },
    ],
  },
  tamil_muslim: {
    tradition: 'tamil_muslim',
    labelEn: 'Tamil Muslim Tradition (Starter)',
    labelTa: 'தமிழ் இஸ்லாமிய மரபு (ஆரம்பப் பட்டியல்)',
    starterDisclaimerEn:
      'Starter template only — jamaath and family customs differ. Elders should adjust as appropriate.',
    starterDisclaimerTa:
      'இது ஆரம்ப வழிகாட்டி மட்டுமே — ஜமாஅத் மற்றும் குடும்ப வழக்கத்திற்கு ஏற்ப பெரியவர்கள் மாற்றிக்கொள்ளலாம்.',
    tasks: [
      { category: 'ritual', titleEn: 'Coordinate Nikah timing & Khazi / Jamaath register', titleTa: 'நிக்காஹ் நேரம் & ஹாஜி / ஜமாஅத் பதிவு ஏற்பாடு', daysBeforeWedding: 30 },
      { category: 'ritual', titleEn: 'Mehr arrangement & witness confirmation', titleTa: 'மஹர் ஏற்பாடு & சாட்சிகள் உறுதி', daysBeforeWedding: 7 },
      { category: 'ritual', titleEn: 'Walima reception dining & hospitality plan', titleTa: 'வலீமா விருந்து & உபசரிப்புத் திட்டம்', daysBeforeWedding: 10 },
      { category: 'documentation', titleEn: 'Jamaath Nikahnama & civil registration check (verify official portal)', titleTa: 'நிக்காஹ்நாமா & அரசுப் பதிவு சரிபார்ப்பு', daysBeforeWedding: 14, notes: 'Verify latest procedure at https://tnreginet.gov.in/' },
    ],
  },
  interfaith_civil: {
    tradition: 'interfaith_civil',
    labelEn: 'Inter-faith / Civil / Self-Respect Wedding (Starter)',
    labelTa: 'சுயமரியாதை / சிவில் / கலப்புத் திருமணம் (ஆரம்பப் பட்டியல்)',
    starterDisclaimerEn:
      'Starter template only — customize rituals, vows, and timelines to honor both families equally.',
    starterDisclaimerTa:
      'இது ஆரம்ப வழிகாட்டி மட்டுமே — இரு குடும்பங்களின் விருப்பத்திற்கேற்ப மாற்றி அமைத்துக்கொள்ளலாம்.',
    tasks: [
      { category: 'documentation', titleEn: 'Special Marriage Act notice / Registrar appointment (verify official 30-day rules)', titleTa: 'சிறப்புத் திருமணச் சட்டம் / பதிவாளர் நேரம் (அதிகாரப்பூர்வ விதிகளைச் சரிபார்க்கவும்)', daysBeforeWedding: 45, notes: 'Verify latest procedure at https://tnreginet.gov.in/' },
      { category: 'ritual', titleEn: 'Finalize bilingual vows, garland exchange & elder blessings order', titleTa: 'இருமொழி உறுதிமொழி, மாலை மாற்றல் & பெரியோர் வாழ்த்து நிரல்', daysBeforeWedding: 14 },
      { category: 'vendor', titleEn: 'Confirm accessible stage, audio & seating for both families', titleTa: 'மேடை, ஒலி அமைப்பு & இருக்கை ஏற்பாடு உறுதி', daysBeforeWedding: 10 },
    ],
  },
};

function subtractDaysIso(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() - days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Generates an editable planning checklist backwards from the wedding date.
 */
export function buildPlanningTimelineTasks(
  wedding: Wedding,
  tradition: TraditionId = wedding.tradition,
): ChecklistTask[] {
  const template = STARTER_TRADITION_TEMPLATES[tradition];
  const baseTasks: ChecklistTask[] = template.tasks.map((item, idx) => ({
    id: `task_${tradition}_${idx + 1}`,
    weddingId: wedding.id,
    category: item.category,
    titleEn: item.titleEn,
    titleTa: item.titleTa,
    daysBeforeWedding: item.daysBeforeWedding,
    dueDate: subtractDaysIso(wedding.weddingDate, item.daysBeforeWedding),
    status: 'pending',
    isStarterTemplate: true,
    notes: item.notes,
  }));

  const universalTasks: Array<{
    category: ChecklistTask['category'];
    titleEn: string;
    titleTa: string;
    daysBeforeWedding: number;
  }> = [
    { category: 'vendor', titleEn: 'Book mandapam, caterer & photographer', titleTa: 'மண்டபம், சமையல் & புகைப்பட ஒப்பந்தம்', daysBeforeWedding: 120 },
    { category: 'invitation', titleEn: 'Finalize household list & print invitations', titleTa: 'குடும்பப் பட்டியல் உறுதி & பத்திரிகை அச்சு', daysBeforeWedding: 45 },
    { category: 'invitation', titleEn: 'Send WhatsApp RSVP links & follow up pending replies', titleTa: 'வாட்ஸ்அப் RSVP இணைப்பு அனுப்புதல் & நினைவூட்டல்', daysBeforeWedding: 21 },
    { category: 'day_of', titleEn: 'Prepare Moi desk offline devices, serial register & cash box', titleTa: 'மொய் மேசை சாதனங்கள் & ரொக்கப் பெட்டி தயார் நிலை', daysBeforeWedding: 1 },
    { category: 'post_wedding', titleEn: 'Send thank-you messages, settle vendor balances & archive wedding', titleTa: 'நன்றிச் செய்தி, கணக்கு முடிவு & ஆவணக் காப்பகம்', daysBeforeWedding: -3 },
  ];

  const mappedUniversal = universalTasks.map((u, idx) => ({
    id: `task_univ_${idx + 1}`,
    weddingId: wedding.id,
    category: u.category,
    titleEn: u.titleEn,
    titleTa: u.titleTa,
    daysBeforeWedding: u.daysBeforeWedding,
    dueDate: subtractDaysIso(wedding.weddingDate, u.daysBeforeWedding),
    status: 'pending' as const,
    isStarterTemplate: true,
  }));

  return [...baseTasks, ...mappedUniversal].sort((a, b) =>
    (a.dueDate ?? '').localeCompare(b.dueDate ?? ''),
  );
}

export function getTodayTasksForUser(
  tasks: ChecklistTask[],
  userId: string,
  todayIso: string,
): ChecklistTask[] {
  return tasks.filter(
    (t) =>
      t.status !== 'done' &&
      (!t.assignedUserId || t.assignedUserId === userId) &&
      (!t.dueDate || t.dueDate <= todayIso),
  );
}

/**
 * Generates an offline-verifiable QR check-in payload for a household's RSVP pass.
 */
export function buildHouseholdQrCheckInCode(householdId: string, rsvpTokenHash: string): string {
  const sig = createHash('sha256').update(`${householdId}:${rsvpTokenHash}`).digest('hex').slice(0, 12);
  return `KLY:${householdId}:${sig}`;
}

export function verifyQrCheckInCode(
  qrCode: string,
  rsvpRecords: RsvpRecord[],
): { valid: boolean; householdId?: string } {
  const parts = qrCode.trim().split(':');
  if (parts.length !== 3 || parts[0] !== 'KLY') {
    return { valid: false };
  }
  const [, householdId, sig] = parts;
  const rsvp = rsvpRecords.find((r) => r.householdId === householdId && !r.revokedAt);
  if (!rsvp) return { valid: false };
  const expected = buildHouseholdQrCheckInCode(householdId, rsvp.tokenHash).split(':')[2];
  return expected === sig ? { valid: true, householdId } : { valid: false };
}

export function recordCheckIn(
  existing: CheckInRecord[],
  input: {
    weddingId: string;
    eventId: string;
    household: Household;
    method: 'qr' | 'search';
    checkedInByUserId: string;
    arrivedAdults?: number;
    arrivedChildren?: number;
    arrivedSeniors?: number;
    checkedInAt?: string;
  },
): CheckInRecord[] {
  const activeMembers = input.household.members.filter((m) => !m.deletedAt);
  const adults = input.arrivedAdults ?? activeMembers.filter((m) => m.ageGroup === 'adult').length;
  const children = input.arrivedChildren ?? activeMembers.filter((m) => m.ageGroup === 'child').length;
  const seniors = input.arrivedSeniors ?? activeMembers.filter((m) => m.ageGroup === 'senior').length;

  const rec: CheckInRecord = {
    id: `chk_${input.eventId}_${input.household.id}_${Date.now().toString(36)}`,
    weddingId: input.weddingId,
    eventId: input.eventId,
    householdId: input.household.id,
    arrivedAdults: adults,
    arrivedChildren: children,
    arrivedSeniors: seniors,
    method: input.method,
    checkedInByUserId: input.checkedInByUserId,
    checkedInAt: input.checkedInAt ?? new Date().toISOString(),
  };
  return [...existing, rec];
}

export function getCheckInDashboard(
  eventId: string,
  households: Household[],
  checkIns: CheckInRecord[],
): {
  arrivedHouseholdsCount: number;
  arrivedPeopleCount: number;
  confirmedNotArrivedHouseholds: Household[];
} {
  const eventCheckIns = checkIns.filter((c) => c.eventId === eventId);
  const arrivedHhIds = new Set(eventCheckIns.map((c) => c.householdId));
  const arrivedPeopleCount = eventCheckIns.reduce(
    (sum, c) => sum + c.arrivedAdults + c.arrivedChildren + c.arrivedSeniors,
    0,
  );

  const confirmedNotArrivedHouseholds = households.filter(
    (h) =>
      !h.deletedAt &&
      h.invitationStatus === 'confirmed' &&
      (h.invitedEventIds.length === 0 || h.invitedEventIds.includes(eventId)) &&
      !arrivedHhIds.has(h.id),
  );

  return {
    arrivedHouseholdsCount: arrivedHhIds.size,
    arrivedPeopleCount,
    confirmedNotArrivedHouseholds,
  };
}

/**
 * Post-wedding close-out: locks the wedding, computes final account reconciliation,
 * forecast vs actual lessons, and schedules optional guest data deletion.
 */
export function closeWeddingArchive(input: {
  wedding: Wedding;
  dashboards: EventHeadcountDashboard[];
  actuals: ActualAttendanceRecord[];
  payments: PaymentEntry[];
  moiEntries: MoiLedgerEntry[];
  retentionDaysBeforeGuestDeletion?: number;
  closedAt?: string;
}): {
  closedWedding: Wedding;
  lessons: Array<{ eventId: string; forecastExpected: number; actualServed: number; delta: number }>;
  totalPaymentsNetInr: number;
  totalMoiCashNetInr: number;
  scheduledGuestDeletionDate?: string;
} {
  const closedAt = input.closedAt ?? new Date().toISOString();
  const closedWedding: Wedding = {
    ...input.wedding,
    closedAt,
    dataRetentionDaysAfterClose: input.retentionDaysBeforeGuestDeletion,
    updatedAt: closedAt,
  };

  const lessons = input.actuals.map((a) => {
    const dash = input.dashboards.find((d) => d.eventId === a.eventId);
    const expected = dash?.forecast.expectedPlates ?? 0;
    return {
      eventId: a.eventId,
      forecastExpected: expected,
      actualServed: a.actualPlatesServed,
      delta: a.actualPlatesServed - expected,
    };
  });

  const budgetSnap = computeBudgetReport({
    budgetLines: [],
    vendors: [],
    payments: input.payments,
    expectedGuestCount: 1,
  });

  const totalPaymentsNetInr = Object.values(budgetSnap.byPaymentMode).reduce((s, n) => s + n, 0);
  const totalMoiCashNetInr = input.moiEntries
    .filter((e) => e.itemType === 'cash')
    .reduce((s, e) => s + e.amountInr, 0);

  const scheduledGuestDeletionDate =
    input.retentionDaysBeforeGuestDeletion !== undefined
      ? subtractDaysIso(closedAt.slice(0, 10), -input.retentionDaysBeforeGuestDeletion)
      : undefined;

  return {
    closedWedding,
    lessons,
    totalPaymentsNetInr,
    totalMoiCashNetInr,
    scheduledGuestDeletionDate,
  };
}
