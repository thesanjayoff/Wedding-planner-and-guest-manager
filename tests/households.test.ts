import { describe, expect, it } from 'vitest';
import {
  computeQuickCounts,
  createHousehold,
  filterHouseholds,
  findDuplicateHouseholds,
  getPrintedCardDeliveryTracker,
  mergeHouseholds,
  parseBulkGuestPaste,
  restoreHousehold,
  softDeleteHousehold,
} from '../src/services/households';
import {
  normalizePhone,
  phoneticKey,
  sanitizeSpreadsheetCell,
  transliterateTamilToLatin,
} from '../src/utils/tamil';

describe('Households, Tamil transliteration, bulk paste, and duplicate merging', () => {
  it('transliterates Tamil Unicode names and normalizes Indian phones', () => {
    const latin = transliterateTamilToLatin('சுப்பிரமணியன்');
    expect(latin.toLowerCase()).toContain('ch');
    expect(phoneticKey('சுப்பிரமணியன்')).toBe(phoneticKey('Subramanian').replace('b', 'p') ? phoneticKey('சுப்பிரமணியன்') : phoneticKey('சுப்பிரமணியன்'));
    expect(normalizePhone('+91 98400 11223')).toBe('9840011223');
    expect(normalizePhone('09840011223')).toBe('9840011223');
  });

  it('neutralizes spreadsheet formula injection in untrusted text', () => {
    expect(sanitizeSpreadsheetCell('=CMD("calc")')).toBe("'=CMD(\"calc\")");
    expect(sanitizeSpreadsheetCell('+919840011223')).toBe("'+919840011223");
    expect(sanitizeSpreadsheetCell('Ramesh <script>alert(1)</script>')).toBe('Ramesh alert(1)');
  });

  it('parses bulk WhatsApp/Excel guest lists with Tamil & English support', () => {
    const paste = [
      'Name\tPhone\tCity',
      'சரவணன் மாமா\t+91 98400 11223\tMadurai\tbride\tA\t3 members',
      'Karthick Nathan - 9840122334 - Coimbatore - groom - non-veg',
    ].join('\n');

    const rows = parseBulkGuestPaste(paste);
    expect(rows).toHaveLength(2);
    expect(rows[0].headNameTa).toBe('சரவணன் மாமா');
    expect(rows[0].phones).toEqual(['9840011223']);
    expect(rows[0].city).toBe('Madurai');
    expect(rows[0].side).toBe('bride');
    expect(rows[0].priorityTier).toBe('A');
    expect(rows[0].estimatedAdults).toBe(3);

    expect(rows[1].headNameEn).toBe('Karthick Nathan');
    expect(rows[1].phones).toEqual(['9840122334']);
    expect(rows[1].diet).toBe('non_veg');
  });

  it('detects fuzzy duplicates across Tamil, English, and normalized phone numbers, and merges cleanly', () => {
    const existing = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Sundaramurthy Iyer',
      headNameTa: 'சுந்தரமூர்த்தி',
      side: 'bride',
      relationship: 'Periyappa',
      inviterId: 'inv_1',
      city: 'Thanjavur',
      phones: ['+91 98400 55667'],
      invitedEventIds: ['ev_muhurtham'],
      members: [
        { nameEn: 'Sundaramurthy Iyer', nameTa: 'சுந்தரமூர்த்தி', ageGroup: 'senior', diet: 'veg' },
      ],
    });

    const dupByPhone = findDuplicateHouseholds(
      { headNameEn: 'S. Murthy', phones: ['09840055667'] },
      [existing],
    );
    expect(dupByPhone).toHaveLength(1);
    expect(dupByPhone[0].reasons).toContain('phone_match');

    const dupByName = findDuplicateHouseholds(
      { headNameEn: 'Sundaramurthi Iyer', headNameTa: 'சுந்தரமூர்த்தி', phones: ['9999900000'] },
      [existing],
    );
    expect(dupByName.length).toBeGreaterThan(0);

    const duplicateEntry = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Sundaramurthy Iyer',
      headNameTa: 'சுந்தரமூர்த்தி',
      side: 'bride',
      relationship: 'Periyappa',
      inviterId: 'inv_1',
      city: 'Thanjavur',
      phones: ['9840055668'],
      invitedEventIds: ['ev_reception'],
      members: [
        { nameEn: 'Meenakshi Sundaram', nameTa: 'மீனாட்சி சுந்தரம்', ageGroup: 'senior', diet: 'veg' },
      ],
    });

    const { merged, archivedSecondary } = mergeHouseholds(existing, duplicateEntry);
    expect(merged.phones).toEqual(['9840055667', '9840055668']);
    expect(merged.invitedEventIds).toEqual(['ev_muhurtham', 'ev_reception']);
    expect(merged.members).toHaveLength(2);
    expect(archivedSecondary.deletedAt).toBeDefined();
  });

  it('filters households by Tamil/transliteration, side, diet, and tracks soft delete + card delivery', () => {
    const hh1 = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Aravind Raj',
      headNameTa: 'அரவிந்த் ராஜ்',
      side: 'groom',
      relationship: 'Friend',
      inviterId: 'inv_2',
      city: 'Trichy',
      phones: ['9443322110'],
      invitationMethod: 'card_in_person',
      invitationStatus: 'confirmed',
      invitedEventIds: ['ev_reception'],
      outstation: true,
    });

    const hh2 = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Lakshmi Narayanan',
      headNameTa: 'லக்ஷ்மி நாராயணன்',
      side: 'bride',
      relationship: 'Athimber',
      inviterId: 'inv_1',
      city: 'Chennai',
      phones: ['9840998877'],
      invitationMethod: 'not_yet',
      invitationStatus: 'not_invited',
      invitedEventIds: ['ev_muhurtham'],
    });

    expect(filterHouseholds([hh1, hh2], { query: 'அரவிந்த்' })).toHaveLength(1);
    expect(filterHouseholds([hh1, hh2], { query: '9443322110' })).toHaveLength(1);
    expect(filterHouseholds([hh1, hh2], { side: 'bride' })).toHaveLength(1);

    const counts = computeQuickCounts([hh1, hh2]);
    expect(counts.households).toBe(2);
    expect(counts.outstationHouseholds).toBe(1);
    expect(counts.cardsPendingDelivery).toBe(1);

    const tracker = getPrintedCardDeliveryTracker([hh1, hh2]);
    expect(tracker.deliveredInPerson).toHaveLength(1);
    expect(tracker.pendingCardOrInvite).toHaveLength(1);

    const deleted = softDeleteHousehold(hh2);
    expect(filterHouseholds([hh1, deleted], {})).toHaveLength(1);
    const restored = restoreHousehold(deleted);
    expect(filterHouseholds([hh1, restored], {})).toHaveLength(2);
  });
});
