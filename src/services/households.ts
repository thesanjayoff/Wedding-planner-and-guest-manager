import type { AppLocale } from '../config/app';
import type {
  AgeGroup,
  DietType,
  Household,
  InvitationMethod,
  InvitationStatus,
  Person,
  PriorityTier,
  Side,
} from '../types/domain';
import {
  normalizePhone,
  phoneticKey,
  sanitizeImportedText,
  stringSimilarity,
  transliterateTamilToLatin,
} from '../utils/tamil';

export interface ParsedImportRow {
  rowNumber: number;
  headNameEn: string;
  headNameTa: string;
  phones: string[];
  city: string;
  side: Side;
  relationship: string;
  estimatedAdults: number;
  estimatedChildren: number;
  diet: DietType;
  priorityTier: PriorityTier;
  preferredLanguage: AppLocale;
  warnings: string[];
}

export interface DuplicateCandidate {
  existingHouseholdId: string;
  existingHeadNameEn: string;
  existingHeadNameTa: string;
  matchScore: number;
  reasons: Array<'phone_match' | 'english_name_fuzzy' | 'tamil_phonetic_fuzzy'>;
}

export interface HouseholdFilter {
  query?: string;
  side?: Side;
  inviterId?: string;
  city?: string;
  status?: InvitationStatus;
  eventId?: string;
  diet?: DietType;
  needsAccommodation?: boolean;
  needsTransport?: boolean;
  priorityTier?: PriorityTier;
  includeDeleted?: boolean;
}

export interface HouseholdQuickCounts {
  households: number;
  people: number;
  adults: number;
  children: number;
  seniors: number;
  outstationHouseholds: number;
  cardsPendingDelivery: number;
  byStatus: Record<InvitationStatus, number>;
  byDiet: Record<DietType, number>;
}

const VALID_SIDES: Side[] = ['bride', 'groom', 'shared'];
const VALID_TIERS: PriorityTier[] = ['A', 'B', 'C'];

function makeId(prefix: string): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

export function createPerson(input: {
  householdId: string;
  nameEn: string;
  nameTa?: string;
  ageGroup?: AgeGroup;
  diet?: DietType;
  allergies?: string;
  mobilityNeeds?: string;
  needsAccommodation?: boolean;
  needsTransport?: boolean;
  invitedEventIds?: string[];
}): Person {
  return {
    id: makeId('per'),
    householdId: input.householdId,
    nameEn: sanitizeImportedText(input.nameEn, 120),
    nameTa: sanitizeImportedText(input.nameTa ?? input.nameEn, 120),
    ageGroup: input.ageGroup ?? 'adult',
    diet: input.diet ?? 'veg',
    allergies: input.allergies ? sanitizeImportedText(input.allergies, 200) : undefined,
    mobilityNeeds: input.mobilityNeeds ? sanitizeImportedText(input.mobilityNeeds, 200) : undefined,
    needsAccommodation: input.needsAccommodation ?? false,
    needsTransport: input.needsTransport ?? false,
    invitedEventIds: input.invitedEventIds ?? [],
  };
}

export function createHousehold(input: {
  weddingId: string;
  headNameEn: string;
  headNameTa?: string;
  side: Side;
  relationship: string;
  inviterId: string;
  priorityTier?: PriorityTier;
  city: string;
  area?: string;
  privateAddress?: string;
  phones: string[];
  preferredLanguage?: AppLocale;
  invitationMethod?: InvitationMethod;
  invitationStatus?: InvitationStatus;
  invitedEventIds?: string[];
  outstation?: boolean;
  members?: Array<Omit<Parameters<typeof createPerson>[0], 'householdId'>>;
}): Household {
  const id = makeId('hh');
  const now = new Date().toISOString();
  const normalizedPhones = Array.from(
    new Set(input.phones.map((p) => normalizePhone(p)).filter(Boolean)),
  );
  const invitedEventIds = input.invitedEventIds ?? [];

  const members: Person[] =
    input.members && input.members.length > 0
      ? input.members.map((m) =>
          createPerson({
            ...m,
            householdId: id,
            invitedEventIds: m.invitedEventIds ?? invitedEventIds,
          }),
        )
      : [
          createPerson({
            householdId: id,
            nameEn: input.headNameEn,
            nameTa: input.headNameTa,
            ageGroup: 'adult',
            diet: 'veg',
            invitedEventIds,
          }),
        ];

  return {
    id,
    weddingId: input.weddingId,
    headNameEn: sanitizeImportedText(input.headNameEn, 140),
    headNameTa: sanitizeImportedText(input.headNameTa ?? input.headNameEn, 140),
    side: input.side,
    relationship: sanitizeImportedText(input.relationship, 100),
    inviterId: input.inviterId,
    priorityTier: input.priorityTier ?? 'B',
    city: sanitizeImportedText(input.city, 100),
    area: input.area ? sanitizeImportedText(input.area, 100) : undefined,
    privateAddress: input.privateAddress ? sanitizeImportedText(input.privateAddress, 300) : undefined,
    phones: normalizedPhones,
    preferredLanguage: input.preferredLanguage ?? 'ta',
    privateNotesByUser: {},
    invitationMethod: input.invitationMethod ?? 'not_yet',
    invitationStatus: input.invitationStatus ?? 'not_invited',
    invitedEventIds,
    members,
    outstation: input.outstation ?? false,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Soft-deletes a household so it can be undone cleanly without losing history.
 */
export function softDeleteHousehold(household: Household, timestamp = new Date().toISOString()): Household {
  return { ...household, deletedAt: timestamp, updatedAt: timestamp };
}

export function restoreHousehold(household: Household, timestamp = new Date().toISOString()): Household {
  const copy = { ...household, updatedAt: timestamp };
  delete copy.deletedAt;
  return copy;
}

/**
 * Parses CSV, TSV (Excel paste), or informal WhatsApp guest list lines into reviewable rows.
 * Treats all text as untrusted and never executes embedded commands or formulas.
 */
export function parseBulkGuestPaste(rawText: string, defaultSide: Side = 'bride'): ParsedImportRow[] {
  const MAX_PASTE_CHARS = 250_000;
  const bounded = rawText.slice(0, MAX_PASTE_CHARS);
  const lines = bounded
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const rows: ParsedImportRow[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Skip header row if detected
    if (
      i === 0 &&
      /(head|name|பெயர்)/i.test(line) &&
      /(phone|mobile|city|தொலைபேசி|ஊர்)/i.test(line)
    ) {
      continue;
    }

    const warnings: string[] = [];
    // Split by tab (Excel), comma (CSV), or pipe/dash (WhatsApp lists)
    const delimiter = line.includes('\t') ? '\t' : line.includes(',') ? ',' : /\s+-\s+|\s*\|\s*/;
    const parts = splitLineRespectingQuotes(line, delimiter).map((p) => sanitizeImportedText(p, 200));

    // Extract phone numbers anywhere in the line if structured columns are incomplete
    const phoneMatches = line.match(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|\b\d{10}\b/g) ?? [];
    const extractedPhones = Array.from(new Set(phoneMatches.map(normalizePhone).filter((p) => p.length >= 8)));

    const rawName = parts[0] ?? '';
    const hasTamil = /[\u0B80-\u0BFF]/.test(rawName);
    const secondLooksTamil = parts[1] && /[\u0B80-\u0BFF]/.test(parts[1]);

    let headNameEn = rawName;
    let headNameTa = rawName;
    let offset = 1;

    if (secondLooksTamil && !hasTamil) {
      headNameEn = rawName;
      headNameTa = parts[1];
      offset = 2;
    } else if (hasTamil && parts[1] && /^[A-Za-z.\s]+$/.test(parts[1])) {
      headNameTa = rawName;
      headNameEn = parts[1];
      offset = 2;
    } else if (hasTamil) {
      headNameTa = rawName;
      headNameEn = transliterateTamilToLatin(rawName);
    }

    // Remove embedded phone from name if user pasted "Sundaram Mama 9840011223 Madurai"
    headNameEn = headNameEn.replace(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/g, '').trim();
    headNameTa = headNameTa.replace(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/g, '').trim();

    if (!headNameEn && !headNameTa) {
      warnings.push('Missing household head name');
    }
    if (extractedPhones.length === 0) {
      warnings.push('No valid phone number detected');
    }

    const cityCandidate =
      parts.slice(offset).find((p) => p && !/^\d+$/.test(p) && normalizePhone(p).length < 8 && !VALID_SIDES.includes(p.toLowerCase() as Side) && !VALID_TIERS.includes(p.toUpperCase() as PriorityTier)) ??
      'Chennai';

    const sideToken = parts.find((p) => VALID_SIDES.includes(p.toLowerCase() as Side))?.toLowerCase() as Side | undefined;
    const tierToken = parts.find((p) => VALID_TIERS.includes(p.toUpperCase() as PriorityTier))?.toUpperCase() as PriorityTier | undefined;
    const explicitCountMatch = line.match(/\b(\d{1,2})\s*(?:members?|pax|பேர்|adults?)\b/i);
    const standaloneCountToken = parts.find((p) => /^\d{1,2}$/.test(p.trim()));
    const parsedCount = explicitCountMatch
      ? Number(explicitCountMatch[1])
      : standaloneCountToken
        ? Number(standaloneCountToken)
        : 2;
    const estimatedAdults = parsedCount > 0 && parsedCount <= 20 ? parsedCount : 2;
    const diet: DietType = /non[\s-]?veg|அசைவம்/i.test(line)
      ? 'non_veg'
      : /jain|ஜெயின்/i.test(line)
        ? 'jain'
        : 'veg';

    rows.push({
      rowNumber: i + 1,
      headNameEn: headNameEn || `Guest Row ${i + 1}`,
      headNameTa: headNameTa || headNameEn || `விருந்தினர் ${i + 1}`,
      phones: extractedPhones,
      city: cityCandidate,
      side: sideToken ?? defaultSide,
      relationship: 'Family / Friend',
      estimatedAdults,
      estimatedChildren: 0,
      diet,
      priorityTier: tierToken ?? 'B',
      preferredLanguage: hasTamil || secondLooksTamil ? 'ta' : 'en',
      warnings,
    });
  }

  return rows;
}

function splitLineRespectingQuotes(line: string, delimiter: string | RegExp): string[] {
  if (delimiter instanceof RegExp) {
    return line.split(delimiter);
  }
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

/**
 * Finds potential duplicates using exact phone normalization plus fuzzy Tamil phonetic & English similarity.
 */
export function findDuplicateHouseholds(
  candidate: { headNameEn: string; headNameTa?: string; phones: string[] },
  existing: Household[],
  threshold = 0.78,
): DuplicateCandidate[] {
  const candidatePhones = new Set(candidate.phones.map(normalizePhone).filter(Boolean));
  const candEnPhon = phoneticKey(candidate.headNameEn);
  const candTaPhon = phoneticKey(candidate.headNameTa ?? candidate.headNameEn);
  const matches: DuplicateCandidate[] = [];

  for (const hh of existing) {
    if (hh.deletedAt) continue;
    const reasons: DuplicateCandidate['reasons'] = [];
    let score = 0;

    const hhPhones = hh.phones.map(normalizePhone).filter(Boolean);
    if (hhPhones.some((p) => candidatePhones.has(p))) {
      reasons.push('phone_match');
      score = 1;
    }

    const enSim = stringSimilarity(candEnPhon, phoneticKey(hh.headNameEn));
    if (enSim >= threshold) {
      reasons.push('english_name_fuzzy');
      score = Math.max(score, enSim);
    }

    const taSim = stringSimilarity(candTaPhon, phoneticKey(hh.headNameTa));
    const crossSim = Math.max(
      stringSimilarity(candTaPhon, phoneticKey(hh.headNameEn)),
      stringSimilarity(candEnPhon, phoneticKey(hh.headNameTa)),
    );
    const bestTaSim = Math.max(taSim, crossSim);
    if (bestTaSim >= threshold) {
      reasons.push('tamil_phonetic_fuzzy');
      score = Math.max(score, bestTaSim);
    }

    if (reasons.length > 0) {
      matches.push({
        existingHouseholdId: hh.id,
        existingHeadNameEn: hh.headNameEn,
        existingHeadNameTa: hh.headNameTa,
        matchScore: Number(score.toFixed(3)),
        reasons,
      });
    }
  }

  return matches.sort((a, b) => b.matchScore - a.matchScore);
}

/**
 * Merges a secondary duplicate household into the primary household, preserving phones,
 * event invitations, private notes, and non-duplicate members, and soft-deleting the secondary.
 */
export function mergeHouseholds(
  primary: Household,
  secondary: Household,
): { merged: Household; archivedSecondary: Household } {
  const now = new Date().toISOString();
  const phones = Array.from(new Set([...primary.phones, ...secondary.phones]));
  const invitedEventIds = Array.from(new Set([...primary.invitedEventIds, ...secondary.invitedEventIds]));

  const existingMemberKeys = new Set(primary.members.map((m) => phoneticKey(m.nameEn)));
  const extraMembers = secondary.members
    .filter((m) => !existingMemberKeys.has(phoneticKey(m.nameEn)))
    .map((m) => ({
      ...m,
      householdId: primary.id,
      invitedEventIds: Array.from(new Set([...m.invitedEventIds, ...invitedEventIds])),
    }));

  const mergedNotes: Record<string, string> = { ...primary.privateNotesByUser };
  for (const [uid, note] of Object.entries(secondary.privateNotesByUser)) {
    mergedNotes[uid] = mergedNotes[uid] ? `${mergedNotes[uid]}\n[Merged]: ${note}` : note;
  }

  const merged: Household = {
    ...primary,
    phones,
    invitedEventIds,
    members: [...primary.members, ...extraMembers],
    privateNotesByUser: mergedNotes,
    privateAddress: primary.privateAddress ?? secondary.privateAddress,
    outstation: primary.outstation || secondary.outstation,
    updatedAt: now,
  };

  return {
    merged,
    archivedSecondary: softDeleteHousehold(secondary, now),
  };
}

/**
 * Searches households across Tamil Unicode, English names, transliteration, city, and phone numbers.
 */
export function filterHouseholds(households: Household[], filter: HouseholdFilter): Household[] {
  const q = filter.query?.trim().toLowerCase() ?? '';
  const qPhonetic = q ? phoneticKey(q) : '';
  const qPhone = q ? normalizePhone(q) : '';

  return households.filter((hh) => {
    if (!filter.includeDeleted && hh.deletedAt) return false;
    if (filter.side && hh.side !== filter.side) return false;
    if (filter.inviterId && hh.inviterId !== filter.inviterId) return false;
    if (filter.city && hh.city.toLowerCase() !== filter.city.toLowerCase()) return false;
    if (filter.status && hh.invitationStatus !== filter.status) return false;
    if (filter.priorityTier && hh.priorityTier !== filter.priorityTier) return false;
    if (filter.eventId && !hh.invitedEventIds.includes(filter.eventId)) return false;

    const activeMembers = hh.members.filter((m) => !m.deletedAt);
    if (filter.diet && !activeMembers.some((m) => m.diet === filter.diet)) return false;
    if (filter.needsAccommodation && !activeMembers.some((m) => m.needsAccommodation)) return false;
    if (filter.needsTransport && !activeMembers.some((m) => m.needsTransport)) return false;

    if (q) {
      const haystacks = [
        hh.headNameEn.toLowerCase(),
        hh.headNameTa.toLowerCase(),
        transliterateTamilToLatin(hh.headNameTa).toLowerCase(),
        hh.city.toLowerCase(),
        hh.relationship.toLowerCase(),
        ...activeMembers.flatMap((m) => [
          m.nameEn.toLowerCase(),
          m.nameTa.toLowerCase(),
          transliterateTamilToLatin(m.nameTa).toLowerCase(),
        ]),
      ];

      const textHit = haystacks.some((h) => h.includes(q));
      const phoneHit = qPhone.length >= 4 && hh.phones.some((p) => p.includes(qPhone));
      const phonHit =
        qPhonetic.length >= 3 &&
        (phoneticKey(hh.headNameEn).includes(qPhonetic) || phoneticKey(hh.headNameTa).includes(qPhonetic));

      if (!textHit && !phoneHit && !phonHit) return false;
    }

    return true;
  });
}

export function computeQuickCounts(households: Household[]): HouseholdQuickCounts {
  const counts: HouseholdQuickCounts = {
    households: 0,
    people: 0,
    adults: 0,
    children: 0,
    seniors: 0,
    outstationHouseholds: 0,
    cardsPendingDelivery: 0,
    byStatus: {
      not_invited: 0,
      invited: 0,
      confirmed: 0,
      declined: 0,
      tentative: 0,
    },
    byDiet: {
      veg: 0,
      non_veg: 0,
      jain: 0,
      egg: 0,
    },
  };

  for (const hh of households) {
    if (hh.deletedAt) continue;
    counts.households++;
    counts.byStatus[hh.invitationStatus]++;
    if (hh.outstation) counts.outstationHouseholds++;
    if (hh.invitationMethod === 'not_yet' || hh.invitationStatus === 'not_invited') {
      counts.cardsPendingDelivery++;
    }

    for (const m of hh.members) {
      if (m.deletedAt) continue;
      counts.people++;
      if (m.ageGroup === 'adult') counts.adults++;
      else if (m.ageGroup === 'child') counts.children++;
      else counts.seniors++;
      counts.byDiet[m.diet]++;
    }
  }

  return counts;
}

export function getPrintedCardDeliveryTracker(households: Household[]): {
  totalHouseholds: number;
  deliveredInPerson: Household[];
  sentByCourier: Household[];
  pendingCardOrInvite: Household[];
} {
  const active = households.filter((h) => !h.deletedAt);
  return {
    totalHouseholds: active.length,
    deliveredInPerson: active.filter((h) => h.invitationMethod === 'card_in_person'),
    sentByCourier: active.filter((h) => h.invitationMethod === 'courier'),
    pendingCardOrInvite: active.filter(
      (h) => h.invitationMethod === 'not_yet' || h.invitationStatus === 'not_invited',
    ),
  };
}
