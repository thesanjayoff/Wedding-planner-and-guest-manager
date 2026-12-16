import type { AppLocale } from '../config/app';

export type Side = 'bride' | 'groom' | 'shared';
export type PriorityTier = 'A' | 'B' | 'C';
export type AgeGroup = 'adult' | 'child' | 'senior';
export type DietType = 'veg' | 'non_veg' | 'jain' | 'egg';

export type InvitationMethod =
  | 'card_in_person'
  | 'courier'
  | 'whatsapp'
  | 'phone_call'
  | 'not_yet';

export type InvitationStatus =
  | 'not_invited'
  | 'invited'
  | 'confirmed'
  | 'declined'
  | 'tentative';

export type Role =
  | 'couple'
  | 'parent'
  | 'inviter'
  | 'coordinator'
  | 'moi_volunteer'
  | 'vendor'
  | 'guest_rsvp';

export type TraditionId = 'tamil_hindu' | 'tamil_christian' | 'tamil_muslim' | 'interfaith_civil';

export interface Wedding {
  id: string;
  titleEn: string;
  titleTa: string;
  coupleNamesEn: [string, string];
  coupleNamesTa: [string, string];
  weddingDate: string; // ISO date YYYY-MM-DD
  tradition: TraditionId;
  primaryCity: string;
  /** Private home absence safety notice; never published on guest pages */
  familyHomeSafetyReminderAck: boolean;
  closedAt?: string;
  dataRetentionDaysAfterClose?: number;
  createdAt: string;
  updatedAt: string;
}

export interface VenueArea {
  id: string;
  nameEn: string;
  nameTa: string;
  capacity: number;
  isDiningHall?: boolean;
  sittingCapacity?: number;
}

export interface RitualItem {
  id: string;
  nameEn: string;
  nameTa: string;
  ownerName: string;
  startTime: string; // HH:mm
  durationMinutes: number;
  notes?: string;
}

export interface WeddingEvent {
  id: string;
  weddingId: string;
  nameEn: string;
  nameTa: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  muhurthamWindow?: string;
  venueNameEn: string;
  venueNameTa: string;
  venueAddress: string;
  venueMapUrl?: string;
  travelMinutesFromMain?: number;
  capacity: number;
  areas: VenueArea[];
  dressCodeEn?: string;
  dressCodeTa?: string;
  rituals: RitualItem[];
  publishToGuests: boolean;
  rsvpDeadline?: string; // ISO datetime
  /** Editable return gift (thamboolam) rule */
  thamboolamRule: 'per_household' | 'per_adult' | 'none';
}

export interface Person {
  id: string;
  householdId: string;
  nameEn: string;
  nameTa: string;
  ageGroup: AgeGroup;
  diet: DietType;
  allergies?: string;
  mobilityNeeds?: string;
  needsAccommodation: boolean;
  needsTransport: boolean;
  invitedEventIds: string[];
  /** Soft delete flag for non-ledger data */
  deletedAt?: string;
}

export interface Household {
  id: string;
  weddingId: string;
  headNameEn: string;
  headNameTa: string;
  side: Side;
  relationship: string;
  inviterId: string; // relative responsible
  priorityTier: PriorityTier; // private planning tool only
  city: string;
  area?: string;
  /** Optional and strictly private; never exposed on guest-facing pages */
  privateAddress?: string;
  phones: string[];
  preferredLanguage: AppLocale;
  /** Private per-user notes keyed by userId */
  privateNotesByUser: Record<string, string>;
  invitationMethod: InvitationMethod;
  invitationStatus: InvitationStatus;
  invitedEventIds: string[];
  members: Person[];
  outstation: boolean;
  /** Private reciprocity history entered by the family */
  pastMoiGiven?: Array<{
    id: string;
    eventDescription: string;
    date: string;
    amountInr?: number;
    itemDescription?: string;
  }>;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface InviterProfile {
  id: string;
  userId: string;
  nameEn: string;
  nameTa: string;
  side: Side;
  phone: string;
  /** High-entropy token for delegated scoped access */
  delegationToken?: string;
  revokedAt?: string;
}

export interface RsvpEventResponse {
  eventId: string;
  status: 'attending' | 'declined' | 'tentative';
  attendingPersonIds: string[];
  adultsCount: number;
  childrenCount: number;
  seniorsCount: number;
  mealPreferences: Record<string, DietType>; // personId -> DietType
  needsAccommodation: boolean;
  needsTransport: boolean;
  arrivalNotes?: string;
}

export interface RsvpRecord {
  id: string;
  weddingId: string;
  householdId: string;
  tokenHash: string;
  /** Stored only for creating shareable link on family device; never indexed */
  tokenPreview: string;
  expiresAt: string;
  revokedAt?: string;
  source: 'guest_link' | 'phone_call' | 'in_person' | 'whatsapp_reply';
  recordedByUserId?: string;
  recordedAt: string;
  guestMessage?: string;
  responses: RsvpEventResponse[];
  reminderCount: number;
  lastRemindedAt?: string;
  needsPhoneFollowUp: boolean;
}

export interface ForecastAssumptions {
  confirmedShowUpRate: number; // e.g. 0.94
  tentativeShowUpRate: number; // e.g. 0.55
  noReplyShowUpRate: number; // e.g. 0.25
  cateringBufferPercent: number; // e.g. 10
  calibratedFromPastWeddings: number;
}

export interface ActualAttendanceRecord {
  eventId: string;
  actualAdults: number;
  actualChildren: number;
  actualSeniors: number;
  actualPlatesServed: number;
  recordedAt: string;
  notes?: string;
}

export interface DiningSitting {
  id: string;
  eventId: string;
  sittingNumber: number;
  startTime: string; // HH:mm
  durationMinutes: number;
  capacity: number;
  assignedHouseholdIds: string[];
  assignedGuestsCount: number;
}

export type BudgetCategory =
  | 'venue_mandapam'
  | 'catering'
  | 'decoration'
  | 'flowers'
  | 'photography_video'
  | 'music'
  | 'makeup_styling'
  | 'attire'
  | 'jewellery'
  | 'invitations_printing'
  | 'return_gifts'
  | 'rituals_priest'
  | 'transport'
  | 'accommodation'
  | 'gifts'
  | 'miscellaneous'
  | string;

export interface BudgetLine {
  id: string;
  weddingId: string;
  category: BudgetCategory;
  labelEn: string;
  labelTa: string;
  plannedInr: number;
  contingencyInr: number;
  costShareRule: {
    bridePercent: number;
    groomPercent: number;
  };
}

export interface VendorQuote {
  id: string;
  vendorName: string;
  amountInr: number;
  notes?: string;
  selected: boolean;
}

export interface Vendor {
  id: string;
  weddingId: string;
  name: string;
  category: BudgetCategory;
  phone: string;
  email?: string;
  agreedAmountInr: number;
  scopeAndDeliverables: string;
  quotes: VendorQuote[];
  arrivalTime?: string;
  eventIds: string[];
  coordinatorContactName: string;
  coordinatorContactPhone: string;
  /** Private family rating/notes; never visible to vendor */
  privateNotes?: string;
  privateRating?: number;
  paymentSchedule: Array<{
    id: string;
    label: string;
    dueDate: string;
    amountInr: number;
  }>;
  vendorAccessTokenHash?: string;
  revokedAt?: string;
}

export type PaymentMode = 'cash' | 'upi' | 'bank_transfer' | 'cheque';

/**
 * Append-only payment record (never processes or transfers money).
 */
export interface PaymentEntry {
  id: string;
  seq: number;
  weddingId: string;
  vendorId?: string;
  budgetLineId: string;
  kind: 'payment' | 'refund' | 'reversal';
  reversesEntryId?: string;
  reversalReason?: string;
  amountInr: number;
  date: string;
  mode: PaymentMode;
  paidByName: string;
  paidBySide: Side;
  accountLabel?: string;
  receiptRef?: string;
  note?: string;
  recordedByUserId: string;
  recordedAt: string;
  prevHash: string;
  hash: string;
}

export type MoiItemType = 'cash' | 'gold' | 'other';

/**
 * Append-only, hash-chained Moi (gift) ledger entry.
 */
export interface MoiLedgerEntry {
  id: string;
  deviceId: string;
  serialNumber: string;
  seq: number;
  weddingId: string;
  eventId: string;
  householdId?: string;
  giverNameEn: string;
  giverNameTa: string;
  giverCity?: string;
  itemType: MoiItemType;
  /** Positive for normal gift, negative for reversing entry */
  amountInr: number;
  goldGrams?: number;
  itemDescription?: string;
  kind: 'gift' | 'reversal';
  reversesEntryId?: string;
  reversalReason?: string;
  recordedByUserId: string;
  recordedAt: string;
  notes?: string;
  thankYouDone: boolean;
  needsReturnGesture: boolean;
  prevHash: string;
  hash: string;
}

export interface MoiSessionReconciliation {
  id: string;
  weddingId: string;
  eventId: string;
  deviceId: string;
  closedByUserId: string;
  closedAt: string;
  ledgerCashTotalInr: number;
  physicalCashCountedInr: number;
  differenceInr: number;
  explanation?: string;
  signatureLabel: string;
}

export interface Room {
  id: string;
  buildingName: string;
  roomNumber: string;
  floor: number;
  capacity: number;
  accessible: boolean;
  assignedHouseholdIds: string[];
  keysHandedOver: boolean;
  checkInDate?: string;
  checkOutDate?: string;
}

export interface TransportTrip {
  id: string;
  weddingId: string;
  direction: 'pickup' | 'drop';
  hubType: 'railway_station' | 'airport' | 'bus_stand' | 'other';
  hubName: string;
  scheduledTime: string;
  vehicleLabel: string;
  vehicleCapacity: number;
  driverName: string;
  driverPhone: string;
  householdIds: string[];
  passengerCount: number;
  status: 'scheduled' | 'in_transit' | 'completed';
}

export interface ChecklistTask {
  id: string;
  weddingId: string;
  category: 'ritual' | 'vendor' | 'invitation' | 'shopping' | 'documentation' | 'day_of' | 'post_wedding';
  titleEn: string;
  titleTa: string;
  dueDate?: string;
  daysBeforeWedding?: number;
  assignedUserId?: string;
  status: 'pending' | 'in_progress' | 'done';
  isStarterTemplate: boolean;
  notes?: string;
}

export interface CheckInRecord {
  id: string;
  weddingId: string;
  eventId: string;
  householdId: string;
  arrivedAdults: number;
  arrivedChildren: number;
  arrivedSeniors: number;
  method: 'qr' | 'search';
  checkedInByUserId: string;
  checkedInAt: string;
}

export interface AuditLogEntry {
  id: string;
  seq: number;
  weddingId: string;
  actorUserId: string;
  actorRole: Role;
  action:
    | 'moi_entry_created'
    | 'moi_entry_reversed'
    | 'payment_recorded'
    | 'payment_reversed'
    | 'permission_changed'
    | 'rsvp_link_revoked'
    | 'data_exported'
    | 'device_revoked'
    | 'wedding_closed';
  targetId: string;
  summary: string;
  timestamp: string;
  prevHash: string;
  hash: string;
}

export interface Collaborator {
  userId: string;
  nameEn: string;
  nameTa: string;
  role: Role;
  /** Required when role === 'inviter' */
  inviterId?: string;
  /** Required when role === 'vendor' */
  vendorId?: string;
  /** Required when role === 'guest_rsvp' */
  householdId?: string;
  canViewMoiLedger: boolean;
  revokedAt?: string;
}

export interface RunOfShowItem {
  id: string;
  eventId: string;
  startTime: string;
  endTime: string;
  titleEn: string;
  titleTa: string;
  ownerName: string;
  vendorId?: string;
  visibleToRoles: Role[];
  status: 'upcoming' | 'in_progress' | 'done' | 'delayed';
}
