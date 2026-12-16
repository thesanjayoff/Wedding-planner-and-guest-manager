import { describe, expect, it } from 'vitest';
import { createHousehold } from '../src/services/households';
import {
  appendMoiEntry,
  buildMoiThankYouMessage,
  mergeOfflineMoiLedgers,
  reconcileMoiSessionCash,
  reverseMoiEntry,
  searchGiverHouseholds,
  summarizeMoiTotalsForAuthorized,
  verifyMoiLedgerIntegrity,
} from '../src/services/moi-ledger';
import type { MoiLedgerEntry } from '../src/types/domain';

describe('Append-only hash-chained Moi ledger, offline multi-device merge, and cash reconciliation', () => {
  it('chains entries with SHA-256 hashes, handles reversals, and detects tampering', () => {
    let dev1: MoiLedgerEntry[] = [];
    dev1 = appendMoiEntry(dev1, {
      deviceId: 'tab_1',
      deviceCode: 'D1',
      weddingId: 'w1',
      eventId: 'ev1',
      giverNameEn: 'Senthil Kumar',
      giverNameTa: 'செந்தில் குமார்',
      giverCity: 'Madurai',
      itemType: 'cash',
      amountInr: 2001,
      recordedByUserId: 'vol_1',
    });
    dev1 = appendMoiEntry(dev1, {
      deviceId: 'tab_1',
      deviceCode: 'D1',
      weddingId: 'w1',
      eventId: 'ev1',
      giverNameEn: 'Anand',
      giverNameTa: 'ஆனந்த்',
      itemType: 'gold',
      amountInr: 0,
      goldGrams: 4,
      itemDescription: 'Half sovereign coin',
      recordedByUserId: 'vol_1',
      needsReturnGesture: true,
    });

    // Reverse first entry with reason and re-enter corrected amount
    dev1 = reverseMoiEntry(dev1, {
      targetEntryId: dev1[0].id,
      deviceId: 'tab_1',
      deviceCode: 'D1',
      reason: 'Counted 5001 instead of 2001',
      recordedByUserId: 'vol_1',
    });
    dev1 = appendMoiEntry(dev1, {
      deviceId: 'tab_1',
      deviceCode: 'D1',
      weddingId: 'w1',
      eventId: 'ev1',
      giverNameEn: 'Senthil Kumar',
      giverNameTa: 'செந்தில் குமார்',
      itemType: 'cash',
      amountInr: 5001,
      recordedByUserId: 'vol_1',
    });

    expect(verifyMoiLedgerIntegrity(dev1).valid).toBe(true);
    const totals = summarizeMoiTotalsForAuthorized(dev1);
    expect(totals.netCashInr).toBe(5001);
    expect(totals.netGoldGrams).toBe(4);
    expect(totals.activeGiftCount).toBe(2);
    expect(totals.reversalCount).toBe(1);

    // Tamper detection
    const tampered = dev1.map((e, i) => (i === 3 ? { ...e, amountInr: 1001 } : e));
    const check = verifyMoiLedgerIntegrity(tampered);
    expect(check.valid).toBe(false);
    expect(check.tamperedEntryIds).toContain(dev1[3].id);
  });

  it('merges 3 offline desk devices with 600 total entries without loss or duplication', () => {
    const devices: MoiLedgerEntry[][] = [[], [], []];
    for (let i = 0; i < 600; i++) {
      const d = i % 3;
      devices[d] = appendMoiEntry(devices[d], {
        id: `moi_sim_${i}`,
        deviceId: `desk_${d + 1}`,
        deviceCode: `D${d + 1}`,
        weddingId: 'w1',
        eventId: 'ev1',
        giverNameEn: `Giver ${i + 1}`,
        giverNameTa: `நண்பர் ${i + 1}`,
        itemType: 'cash',
        amountInr: 1001,
        recordedByUserId: `vol_${d + 1}`,
      });
    }

    // Merge twice (simulating sync interruptions & duplicate deliveries)
    const merged = mergeOfflineMoiLedgers([devices[0], devices[1], devices[2], devices[0]]);
    expect(merged).toHaveLength(600);
    expect(verifyMoiLedgerIntegrity(merged).valid).toBe(true);

    const summary = summarizeMoiTotalsForAuthorized(merged);
    expect(summary.netCashInr).toBe(600 * 1001);

    // Cash reconciliation per device
    const rec = reconcileMoiSessionCash({
      weddingId: 'w1',
      eventId: 'ev1',
      deviceId: 'desk_1',
      entries: merged,
      physicalCashCountedInr: 200 * 1001,
      closedByUserId: 'elder_1',
      signatureLabel: 'Signed by Sundaram Mama',
    });
    expect(rec.differenceInr).toBe(0);

    expect(() =>
      reconcileMoiSessionCash({
        weddingId: 'w1',
        eventId: 'ev1',
        deviceId: 'desk_1',
        entries: merged,
        physicalCashCountedInr: 199000,
        closedByUserId: 'elder_1',
        signatureLabel: 'Signed',
      }),
    ).toThrow();
  });

  it('supports Tamil phonetic search for desk volunteers and bilingual thank-you messages', () => {
    const h = createHousehold({
      weddingId: 'w1',
      headNameEn: 'Subramanian',
      headNameTa: 'சுப்பிரமணியன்',
      side: 'bride',
      relationship: 'Mama',
      inviterId: 'inv1',
      city: 'Trichy',
      phones: ['9840012345'],
      preferredLanguage: 'ta',
    });
    expect(searchGiverHouseholds([h], 'சுப்பிர')).toHaveLength(1);
    expect(searchGiverHouseholds([h], '9840012345')).toHaveLength(1);

    let ledger: MoiLedgerEntry[] = [];
    ledger = appendMoiEntry(ledger, {
      deviceId: 'desk_1',
      weddingId: 'w1',
      eventId: 'ev1',
      householdId: h.id,
      giverNameEn: h.headNameEn,
      giverNameTa: h.headNameTa,
      itemType: 'cash',
      amountInr: 1001,
      recordedByUserId: 'vol_1',
    });

    const ty = buildMoiThankYouMessage({
      entry: ledger[0],
      household: h,
      coupleNamesEn: ['Karthik', 'Janani'],
      coupleNamesTa: ['கார்த்திக்', 'ஜனனி'],
    });
    expect(ty.message).toContain('சுப்பிரமணியன்');
    expect(ty.whatsappUrl).toContain('https://wa.me/919840012345');
  });
});
