import { createHash } from 'node:crypto';
import type {
  BudgetCategory,
  BudgetLine,
  PaymentEntry,
  PaymentMode,
  Side,
  Vendor,
} from '../types/domain';

export const DEFAULT_BUDGET_CATEGORIES: Array<{
  category: BudgetCategory;
  labelEn: string;
  labelTa: string;
}> = [
  { category: 'venue_mandapam', labelEn: 'Venue & Mandapam', labelTa: 'மண்டபம் & அரங்கம்' },
  { category: 'catering', labelEn: 'Catering', labelTa: 'உணவு / சமையல்' },
  { category: 'decoration', labelEn: 'Decoration', labelTa: 'அலங்காரம்' },
  { category: 'flowers', labelEn: 'Flowers', labelTa: 'பூ அலங்காரம்' },
  { category: 'photography_video', labelEn: 'Photography & Video', labelTa: 'புகைப்படம் & வீடியோ' },
  { category: 'music', labelEn: 'Music & Nadaswaram', labelTa: 'மங்கள இசை / நாதஸ்வரம்' },
  { category: 'makeup_styling', labelEn: 'Makeup & Styling', labelTa: 'ஒப்பனை' },
  { category: 'attire', labelEn: 'Wedding Attire', labelTa: 'முகூர்த்தப் புடவை & உடை' },
  { category: 'jewellery', labelEn: 'Jewellery', labelTa: 'நகைகள்' },
  { category: 'invitations_printing', labelEn: 'Invitations & Printing', labelTa: 'பத்திரிகை அச்சு' },
  { category: 'return_gifts', labelEn: 'Return Gifts (Thamboolam)', labelTa: 'தாம்பூலப் பை' },
  { category: 'rituals_priest', labelEn: 'Rituals & Priest', labelTa: 'சடங்கு & அர்ச்சகர்' },
  { category: 'transport', labelEn: 'Transport', labelTa: 'போக்குவரத்து' },
  { category: 'accommodation', labelEn: 'Accommodation', labelTa: 'தங்குமிடம்' },
  { category: 'gifts', labelEn: 'Gifts', labelTa: 'பரிசுகள்' },
  { category: 'miscellaneous', labelEn: 'Miscellaneous', labelTa: 'பிற செலவுகள்' },
];

export interface BudgetSummaryRow {
  budgetLineId: string;
  category: BudgetCategory;
  labelEn: string;
  labelTa: string;
  plannedInr: number;
  contingencyInr: number;
  committedInr: number;
  paidNetInr: number;
  remainingToPayInr: number;
  varianceVsPlannedInr: number;
  overBudgetWarning: boolean;
}

export interface BudgetReport {
  totalPlannedInr: number;
  totalContingencyInr: number;
  totalCommittedInr: number;
  totalPaidNetInr: number;
  totalRemainingInr: number;
  costPerGuestPlannedInr: number;
  costPerGuestCommittedInr: number;
  overBudgetCategories: BudgetCategory[];
  byPaymentMode: Record<PaymentMode, number>;
  lines: BudgetSummaryRow[];
  settlement: CostSharingSettlement;
}

export interface CostSharingSettlement {
  brideExpectedShareInr: number;
  groomExpectedShareInr: number;
  brideActuallyPaidInr: number;
  groomActuallyPaidInr: number;
  sharedPoolPaidInr: number;
  /** Positive => groom owes bride; Negative => bride owes groom */
  netTransferGroomToBrideInr: number;
  summaryEn: string;
  summaryTa: string;
  payerBreakdown: Array<{ paidByName: string; side: Side; netPaidInr: number }>;
}

function computePaymentHash(entry: Omit<PaymentEntry, 'hash'>): string {
  const payload = JSON.stringify({
    id: entry.id,
    seq: entry.seq,
    weddingId: entry.weddingId,
    vendorId: entry.vendorId ?? null,
    budgetLineId: entry.budgetLineId,
    kind: entry.kind,
    reversesEntryId: entry.reversesEntryId ?? null,
    reversalReason: entry.reversalReason ?? null,
    amountInr: entry.amountInr,
    date: entry.date,
    mode: entry.mode,
    paidByName: entry.paidByName,
    paidBySide: entry.paidBySide,
    recordedByUserId: entry.recordedByUserId,
    recordedAt: entry.recordedAt,
    prevHash: entry.prevHash,
  });
  return createHash('sha256').update(payload).digest('hex');
}

/**
 * Appends an immutable payment/refund record (record-keeping only; never processes money).
 */
export function appendPaymentEntry(
  ledger: PaymentEntry[],
  input: {
    weddingId: string;
    vendorId?: string;
    budgetLineId: string;
    kind: 'payment' | 'refund';
    amountInr: number;
    date: string;
    mode: PaymentMode;
    paidByName: string;
    paidBySide: Side;
    accountLabel?: string;
    receiptRef?: string;
    note?: string;
    recordedByUserId: string;
    recordedAt?: string;
  },
): PaymentEntry[] {
  if (input.amountInr <= 0) {
    throw new Error('Payment or refund amount must be positive; use reversePaymentEntry for corrections.');
  }
  const prev = ledger[ledger.length - 1];
  const seq = prev ? prev.seq + 1 : 1;
  const prevHash = prev ? prev.hash : 'PAYMENT_GENESIS';
  const signedAmount = input.kind === 'refund' ? -Math.abs(input.amountInr) : Math.abs(input.amountInr);
  const partial: Omit<PaymentEntry, 'hash'> = {
    id: `pay_${seq}_${Date.now().toString(36)}`,
    seq,
    weddingId: input.weddingId,
    vendorId: input.vendorId,
    budgetLineId: input.budgetLineId,
    kind: input.kind,
    amountInr: signedAmount,
    date: input.date,
    mode: input.mode,
    paidByName: input.paidByName,
    paidBySide: input.paidBySide,
    accountLabel: input.accountLabel,
    receiptRef: input.receiptRef,
    note: input.note,
    recordedByUserId: input.recordedByUserId,
    recordedAt: input.recordedAt ?? new Date().toISOString(),
    prevHash,
  };
  return [...ledger, { ...partial, hash: computePaymentHash(partial) }];
}

/**
 * Appends a reversing entry to correct an earlier payment without mutating or deleting history.
 */
export function reversePaymentEntry(
  ledger: PaymentEntry[],
  targetEntryId: string,
  reason: string,
  recordedByUserId: string,
  recordedAt = new Date().toISOString(),
): PaymentEntry[] {
  if (!reason.trim()) {
    throw new Error('A reversal reason is required');
  }
  const target = ledger.find((e) => e.id === targetEntryId);
  if (!target) {
    throw new Error(`Payment entry ${targetEntryId} not found`);
  }
  if (ledger.some((e) => e.reversesEntryId === targetEntryId)) {
    throw new Error(`Payment entry ${targetEntryId} has already been reversed`);
  }
  const prev = ledger[ledger.length - 1];
  const seq = prev.seq + 1;
  const partial: Omit<PaymentEntry, 'hash'> = {
    id: `pay_rev_${seq}_${Date.now().toString(36)}`,
    seq,
    weddingId: target.weddingId,
    vendorId: target.vendorId,
    budgetLineId: target.budgetLineId,
    kind: 'reversal',
    reversesEntryId: target.id,
    reversalReason: reason.trim(),
    amountInr: -target.amountInr,
    date: recordedAt.slice(0, 10),
    mode: target.mode,
    paidByName: target.paidByName,
    paidBySide: target.paidBySide,
    recordedByUserId,
    recordedAt,
    prevHash: prev.hash,
  };
  return [...ledger, { ...partial, hash: computePaymentHash(partial) }];
}

export function verifyPaymentLedgerChain(ledger: PaymentEntry[]): { valid: boolean; brokenAtSeq?: number } {
  let expectedPrev = 'PAYMENT_GENESIS';
  for (let i = 0; i < ledger.length; i++) {
    const entry = ledger[i];
    if (entry.seq !== i + 1 || entry.prevHash !== expectedPrev) {
      return { valid: false, brokenAtSeq: entry.seq };
    }
    const { hash, ...rest } = entry;
    if (computePaymentHash(rest) !== hash) {
      return { valid: false, brokenAtSeq: entry.seq };
    }
    expectedPrev = hash;
  }
  return { valid: true };
}

export function computeBudgetReport(input: {
  budgetLines: BudgetLine[];
  vendors: Vendor[];
  payments: PaymentEntry[];
  expectedGuestCount: number;
}): BudgetReport {
  const byPaymentMode: Record<PaymentMode, number> = {
    cash: 0,
    upi: 0,
    bank_transfer: 0,
    cheque: 0,
  };

  for (const p of input.payments) {
    byPaymentMode[p.mode] += p.amountInr;
  }

  let totalPlannedInr = 0;
  let totalContingencyInr = 0;
  let totalCommittedInr = 0;
  let totalPaidNetInr = 0;
  const overBudgetCategories: BudgetCategory[] = [];

  let brideExpectedShareInr = 0;
  let groomExpectedShareInr = 0;
  let brideActuallyPaidInr = 0;
  let groomActuallyPaidInr = 0;
  let sharedPoolPaidInr = 0;
  const payerMap = new Map<string, { paidByName: string; side: Side; netPaidInr: number }>();

  const lines: BudgetSummaryRow[] = input.budgetLines.map((line) => {
    const lineVendors = input.vendors.filter((v) => v.category === line.category);
    const committedInr = lineVendors.reduce((s, v) => s + v.agreedAmountInr, 0);
    const linePayments = input.payments.filter((p) => p.budgetLineId === line.id);
    const paidNetInr = linePayments.reduce((s, p) => s + p.amountInr, 0);

    const effectiveCommit = Math.max(committedInr, paidNetInr);
    const remainingToPayInr = Math.max(0, committedInr - paidNetInr);
    const varianceVsPlannedInr = effectiveCommit - line.plannedInr;
    const overBudgetWarning = effectiveCommit > line.plannedInr + line.contingencyInr;

    if (overBudgetWarning) {
      overBudgetCategories.push(line.category);
    }

    totalPlannedInr += line.plannedInr;
    totalContingencyInr += line.contingencyInr;
    totalCommittedInr += committedInr;
    totalPaidNetInr += paidNetInr;

    // Cost sharing basis: actual net paid on this category
    brideExpectedShareInr += (paidNetInr * line.costShareRule.bridePercent) / 100;
    groomExpectedShareInr += (paidNetInr * line.costShareRule.groomPercent) / 100;

    for (const p of linePayments) {
      if (p.paidBySide === 'bride') brideActuallyPaidInr += p.amountInr;
      else if (p.paidBySide === 'groom') groomActuallyPaidInr += p.amountInr;
      else sharedPoolPaidInr += p.amountInr;

      const key = `${p.paidBySide}:${p.paidByName}`;
      const existing = payerMap.get(key) ?? { paidByName: p.paidByName, side: p.paidBySide, netPaidInr: 0 };
      existing.netPaidInr += p.amountInr;
      payerMap.set(key, existing);
    }

    return {
      budgetLineId: line.id,
      category: line.category,
      labelEn: line.labelEn,
      labelTa: line.labelTa,
      plannedInr: line.plannedInr,
      contingencyInr: line.contingencyInr,
      committedInr,
      paidNetInr,
      remainingToPayInr,
      varianceVsPlannedInr,
      overBudgetWarning,
    };
  });

  // Shared pool splits 50/50 unless otherwise allocated
  const effectiveBridePaid = brideActuallyPaidInr + sharedPoolPaidInr / 2;
  const netTransferGroomToBrideInr = Math.round(effectiveBridePaid - brideExpectedShareInr);
  const absTransfer = Math.abs(netTransferGroomToBrideInr);

  const summaryEn =
    netTransferGroomToBrideInr > 0
      ? `Groom's side owes Bride's side ₹${absTransfer.toLocaleString('en-IN')} to settle cost-sharing.`
      : netTransferGroomToBrideInr < 0
        ? `Bride's side owes Groom's side ₹${absTransfer.toLocaleString('en-IN')} to settle cost-sharing.`
        : 'Both sides are fully settled.';

  const summaryTa =
    netTransferGroomToBrideInr > 0
      ? `செலவுப் பகிர்வுப்படி மாப்பிள்ளை வீட்டார் பெண் வீட்டாருக்கு ₹${absTransfer.toLocaleString('en-IN')} வழங்க வேண்டும்.`
      : netTransferGroomToBrideInr < 0
        ? `செலவுப் பகிர்வுப்படி பெண் வீட்டார் மாப்பிள்ளை வீட்டாருக்கு ₹${absTransfer.toLocaleString('en-IN')} வழங்க வேண்டும்.`
        : 'இரு வீட்டார் கணக்கும் சமநிலையில் உள்ளது.';

  const guestDenom = Math.max(1, input.expectedGuestCount);

  return {
    totalPlannedInr,
    totalContingencyInr,
    totalCommittedInr,
    totalPaidNetInr,
    totalRemainingInr: Math.max(0, totalCommittedInr - totalPaidNetInr),
    costPerGuestPlannedInr: Math.round(totalPlannedInr / guestDenom),
    costPerGuestCommittedInr: Math.round(totalCommittedInr / guestDenom),
    overBudgetCategories,
    byPaymentMode,
    lines,
    settlement: {
      brideExpectedShareInr: Math.round(brideExpectedShareInr),
      groomExpectedShareInr: Math.round(groomExpectedShareInr),
      brideActuallyPaidInr,
      groomActuallyPaidInr,
      sharedPoolPaidInr,
      netTransferGroomToBrideInr,
      summaryEn,
      summaryTa,
      payerBreakdown: Array.from(payerMap.values()),
    },
  };
}

export function getUpcomingVendorPayments(
  vendors: Vendor[],
  payments: PaymentEntry[],
  asOfDate: string,
): Array<{
  vendorId: string;
  vendorName: string;
  label: string;
  dueDate: string;
  scheduledAmountInr: number;
  overdue: boolean;
}> {
  const paidByVendor = new Map<string, number>();
  for (const p of payments) {
    if (!p.vendorId) continue;
    paidByVendor.set(p.vendorId, (paidByVendor.get(p.vendorId) ?? 0) + p.amountInr);
  }

  const upcoming: Array<{
    vendorId: string;
    vendorName: string;
    label: string;
    dueDate: string;
    scheduledAmountInr: number;
    overdue: boolean;
  }> = [];

  for (const v of vendors) {
    let remainingPaid = paidByVendor.get(v.id) ?? 0;
    const sorted = [...v.paymentSchedule].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    for (const item of sorted) {
      if (remainingPaid >= item.amountInr) {
        remainingPaid -= item.amountInr;
        continue;
      }
      const dueAmount = item.amountInr - remainingPaid;
      remainingPaid = 0;
      upcoming.push({
        vendorId: v.id,
        vendorName: v.name,
        label: item.label,
        dueDate: item.dueDate,
        scheduledAmountInr: dueAmount,
        overdue: item.dueDate < asOfDate,
      });
    }
  }

  return upcoming.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}
