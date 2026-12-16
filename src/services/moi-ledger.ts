import { createHash } from 'node:crypto';
import type { AppLocale } from '../config/app';
import type {
  Household,
  MoiItemType,
  MoiLedgerEntry,
  MoiSessionReconciliation,
} from '../types/domain';
import { normalizePhone, phoneticKey, sanitizeImportedText, transliterateTamilToLatin } from '../utils/tamil';

export function computeMoiEntryHash(entry: Omit<MoiLedgerEntry, 'hash'>): string {
  const payload = JSON.stringify({
    id: entry.id,
    deviceId: entry.deviceId,
    serialNumber: entry.serialNumber,
    seq: entry.seq,
    weddingId: entry.weddingId,
    eventId: entry.eventId,
    householdId: entry.householdId ?? null,
    giverNameEn: entry.giverNameEn,
    giverNameTa: entry.giverNameTa,
    giverCity: entry.giverCity ?? null,
    itemType: entry.itemType,
    amountInr: entry.amountInr,
    goldGrams: entry.goldGrams ?? null,
    itemDescription: entry.itemDescription ?? null,
    kind: entry.kind,
    reversesEntryId: entry.reversesEntryId ?? null,
    reversalReason: entry.reversalReason ?? null,
    recordedByUserId: entry.recordedByUserId,
    recordedAt: entry.recordedAt,
    notes: entry.notes ?? null,
    prevHash: entry.prevHash,
  });
  return createHash('sha256').update(payload).digest('hex');
}

/**
 * Appends a new Moi gift entry onto a device's local append-only hash chain.
 */
export function appendMoiEntry(
  deviceLedger: MoiLedgerEntry[],
  input: {
    id?: string;
    deviceId: string;
    deviceCode?: string;
    weddingId: string;
    eventId: string;
    householdId?: string;
    giverNameEn: string;
    giverNameTa?: string;
    giverCity?: string;
    itemType: MoiItemType;
    amountInr: number;
    goldGrams?: number;
    itemDescription?: string;
    recordedByUserId: string;
    recordedAt?: string;
    notes?: string;
    needsReturnGesture?: boolean;
  },
): MoiLedgerEntry[] {
  if (input.amountInr < 0) {
    throw new Error('Gift amount cannot be negative; use reverseMoiEntry for corrections.');
  }
  if (input.itemType === 'cash' && input.amountInr <= 0) {
    throw new Error('Cash gift amount must be greater than zero.');
  }

  const deviceEntries = deviceLedger.filter((e) => e.deviceId === input.deviceId);
  const prev = deviceEntries[deviceEntries.length - 1];
  const seq = prev ? prev.seq + 1 : 1;
  const prevHash = prev ? prev.hash : `MOI_GENESIS_${input.deviceId}`;
  const code = input.deviceCode ?? input.deviceId.toUpperCase().slice(0, 6);
  const serialNumber = `${code}-${String(seq).padStart(4, '0')}`;
  const id = input.id ?? `moi_${input.deviceId}_${seq}_${Date.now().toString(36)}`;

  const partial: Omit<MoiLedgerEntry, 'hash'> = {
    id,
    deviceId: input.deviceId,
    serialNumber,
    seq,
    weddingId: input.weddingId,
    eventId: input.eventId,
    householdId: input.householdId,
    giverNameEn: sanitizeImportedText(input.giverNameEn, 140),
    giverNameTa: sanitizeImportedText(input.giverNameTa ?? input.giverNameEn, 140),
    giverCity: input.giverCity ? sanitizeImportedText(input.giverCity, 80) : undefined,
    itemType: input.itemType,
    amountInr: input.amountInr,
    goldGrams: input.goldGrams,
    itemDescription: input.itemDescription ? sanitizeImportedText(input.itemDescription, 200) : undefined,
    kind: 'gift',
    recordedByUserId: input.recordedByUserId,
    recordedAt: input.recordedAt ?? new Date().toISOString(),
    notes: input.notes ? sanitizeImportedText(input.notes, 300) : undefined,
    thankYouDone: false,
    needsReturnGesture: Boolean(input.needsReturnGesture),
    prevHash,
  };

  return [...deviceLedger, { ...partial, hash: computeMoiEntryHash(partial) }];
}

/**
 * Creates a reversing entry with an explicit reason (no silent edits or deletions).
 */
export function reverseMoiEntry(
  deviceLedger: MoiLedgerEntry[],
  input: {
    targetEntryId: string;
    deviceId: string;
    deviceCode?: string;
    reason: string;
    recordedByUserId: string;
    recordedAt?: string;
  },
): MoiLedgerEntry[] {
  if (!input.reason.trim()) {
    throw new Error('Reversal reason is mandatory');
  }
  const target = deviceLedger.find((e) => e.id === input.targetEntryId);
  if (!target) {
    throw new Error(`Moi entry ${input.targetEntryId} not found`);
  }
  if (deviceLedger.some((e) => e.reversesEntryId === target.id)) {
    throw new Error(`Moi entry ${input.targetEntryId} is already reversed`);
  }

  const deviceEntries = deviceLedger.filter((e) => e.deviceId === input.deviceId);
  const prev = deviceEntries[deviceEntries.length - 1];
  const seq = prev ? prev.seq + 1 : 1;
  const prevHash = prev ? prev.hash : `MOI_GENESIS_${input.deviceId}`;
  const code = input.deviceCode ?? input.deviceId.toUpperCase().slice(0, 6);
  const serialNumber = `${code}-${String(seq).padStart(4, '0')}`;

  const partial: Omit<MoiLedgerEntry, 'hash'> = {
    id: `moi_rev_${input.deviceId}_${seq}_${Date.now().toString(36)}`,
    deviceId: input.deviceId,
    serialNumber,
    seq,
    weddingId: target.weddingId,
    eventId: target.eventId,
    householdId: target.householdId,
    giverNameEn: target.giverNameEn,
    giverNameTa: target.giverNameTa,
    giverCity: target.giverCity,
    itemType: target.itemType,
    amountInr: -target.amountInr,
    goldGrams: target.goldGrams ? -target.goldGrams : undefined,
    itemDescription: target.itemDescription,
    kind: 'reversal',
    reversesEntryId: target.id,
    reversalReason: sanitizeImportedText(input.reason, 240),
    recordedByUserId: input.recordedByUserId,
    recordedAt: input.recordedAt ?? new Date().toISOString(),
    thankYouDone: true,
    needsReturnGesture: false,
    prevHash,
  };

  return [...deviceLedger, { ...partial, hash: computeMoiEntryHash(partial) }];
}

/**
 * Verifies integrity of every device hash chain in a merged Moi ledger.
 */
export function verifyMoiLedgerIntegrity(entries: MoiLedgerEntry[]): {
  valid: boolean;
  tamperedEntryIds: string[];
} {
  const byDevice = new Map<string, MoiLedgerEntry[]>();
  for (const e of entries) {
    const list = byDevice.get(e.deviceId) ?? [];
    list.push(e);
    byDevice.set(e.deviceId, list);
  }

  const tamperedEntryIds: string[] = [];

  for (const [deviceId, list] of byDevice.entries()) {
    const sorted = [...list].sort((a, b) => a.seq - b.seq);
    let expectedPrev = `MOI_GENESIS_${deviceId}`;
    let expectedSeq = 1;

    for (const entry of sorted) {
      const { hash, ...rest } = entry;
      const recomputed = computeMoiEntryHash(rest);
      if (entry.seq !== expectedSeq || entry.prevHash !== expectedPrev || recomputed !== hash) {
        tamperedEntryIds.push(entry.id);
      }
      expectedPrev = hash;
      expectedSeq = entry.seq + 1;
    }
  }

  return {
    valid: tamperedEntryIds.length === 0,
    tamperedEntryIds,
  };
}

/**
 * Conflict-free offline merge across multiple Moi desk devices.
 * Deduplicates by immutable entry ID and preserves chronological/device order.
 */
export function mergeOfflineMoiLedgers(ledgers: MoiLedgerEntry[][]): MoiLedgerEntry[] {
  const seen = new Map<string, MoiLedgerEntry>();
  for (const ledger of ledgers) {
    for (const entry of ledger) {
      if (!seen.has(entry.id)) {
        seen.set(entry.id, entry);
      }
    }
  }
  return Array.from(seen.values()).sort((a, b) => {
    const t = a.recordedAt.localeCompare(b.recordedAt);
    return t !== 0 ? t : a.serialNumber.localeCompare(b.serialNumber);
  });
}

/**
 * Fast phonetic & Tamil/English search for Moi desk volunteer lookup.
 */
export function searchGiverHouseholds(households: Household[], query: string): Household[] {
  const q = query.trim().toLowerCase();
  if (!q) return households.filter((h) => !h.deletedAt).slice(0, 20);
  const qPhon = phoneticKey(q);
  const qPhone = normalizePhone(q);

  return households.filter((h) => {
    if (h.deletedAt) return false;
    if (h.headNameEn.toLowerCase().includes(q) || h.headNameTa.toLowerCase().includes(q)) return true;
    if (transliterateTamilToLatin(h.headNameTa).toLowerCase().includes(q)) return true;
    if (qPhon.length >= 2 && (phoneticKey(h.headNameEn).includes(qPhon) || phoneticKey(h.headNameTa).includes(qPhon))) {
      return true;
    }
    if (qPhone.length >= 4 && h.phones.some((p) => p.includes(qPhone))) return true;
    return false;
  });
}

/**
 * Reconciles physical cash counted at the end of a Moi desk session against ledger cash entries.
 */
export function reconcileMoiSessionCash(input: {
  weddingId: string;
  eventId: string;
  deviceId: string;
  entries: MoiLedgerEntry[];
  physicalCashCountedInr: number;
  closedByUserId: string;
  signatureLabel: string;
  explanation?: string;
  closedAt?: string;
}): MoiSessionReconciliation {
  const ledgerCashTotalInr = input.entries
    .filter((e) => e.deviceId === input.deviceId && e.eventId === input.eventId && e.itemType === 'cash')
    .reduce((sum, e) => sum + e.amountInr, 0);

  const differenceInr = input.physicalCashCountedInr - ledgerCashTotalInr;
  if (differenceInr !== 0 && !input.explanation?.trim()) {
    throw new Error('Explanation is required when physical cash count differs from ledger total.');
  }

  return {
    id: `rec_${input.deviceId}_${Date.now().toString(36)}`,
    weddingId: input.weddingId,
    eventId: input.eventId,
    deviceId: input.deviceId,
    closedByUserId: input.closedByUserId,
    closedAt: input.closedAt ?? new Date().toISOString(),
    ledgerCashTotalInr,
    physicalCashCountedInr: input.physicalCashCountedInr,
    differenceInr,
    explanation: input.explanation?.trim(),
    signatureLabel: input.signatureLabel,
  };
}

/**
 * Builds private thank-you WhatsApp link for a Moi giver (never ranks or compares givers).
 */
export function buildMoiThankYouMessage(input: {
  entry: MoiLedgerEntry;
  household?: Household;
  coupleNamesEn: [string, string];
  coupleNamesTa: [string, string];
  locale?: AppLocale;
}): { message: string; whatsappUrl?: string } {
  const locale = input.locale ?? input.household?.preferredLanguage ?? 'ta';
  const message =
    locale === 'ta'
      ? `அன்புள்ள ${input.entry.giverNameTa} அவர்களுக்கு வணக்கம்,\n${input.coupleNamesTa[0]} & ${input.coupleNamesTa[1]} திருமண விழாவில் நேரில் கலந்துகொண்டு வாழ்த்தியமைக்கும் அன்பான பரிசிற்கும் எங்கள் மனமார்ந்த நன்றிகள்.`
      : `Dear ${input.entry.giverNameEn},\nThank you warmly for blessing ${input.coupleNamesEn[0]} & ${input.coupleNamesEn[1]} with your presence and generous gift.`;

  const phone = normalizePhone(input.household?.phones[0] ?? '');
  const whatsappUrl = phone
    ? `https://wa.me/${phone.length === 10 ? `91${phone}` : phone}?text=${encodeURIComponent(message)}`
    : undefined;

  return { message, whatsappUrl };
}

/**
 * Summarizes Moi ledger totals strictly for authorized elders/couple (never for leaderboards).
 */
export function summarizeMoiTotalsForAuthorized(entries: MoiLedgerEntry[]): {
  netCashInr: number;
  netGoldGrams: number;
  activeGiftCount: number;
  reversalCount: number;
  thankYouPendingCount: number;
} {
  let netCashInr = 0;
  let netGoldGrams = 0;
  let activeGiftCount = 0;
  let reversalCount = 0;
  let thankYouPendingCount = 0;

  const reversedIds = new Set(entries.filter((e) => e.reversesEntryId).map((e) => e.reversesEntryId!));

  for (const e of entries) {
    if (e.itemType === 'cash') netCashInr += e.amountInr;
    if (e.itemType === 'gold') netGoldGrams += e.goldGrams ?? 0;
    if (e.kind === 'reversal') {
      reversalCount++;
    } else if (!reversedIds.has(e.id)) {
      activeGiftCount++;
      if (!e.thankYouDone) thankYouPendingCount++;
    }
  }

  return {
    netCashInr,
    netGoldGrams: Number(netGoldGrams.toFixed(3)),
    activeGiftCount,
    reversalCount,
    thankYouPendingCount,
  };
}
