import { describe, expect, it } from 'vitest';
import {
  appendPaymentEntry,
  computeBudgetReport,
  getUpcomingVendorPayments,
  reversePaymentEntry,
  verifyPaymentLedgerChain,
} from '../src/services/budget-vendors';
import type { BudgetLine, PaymentEntry, Vendor } from '../src/types/domain';

describe('Budget, vendors, append-only payment records, and cost-sharing settlement', () => {
  const budgetLines: BudgetLine[] = [
    {
      id: 'bl_venue',
      weddingId: 'w1',
      category: 'venue_mandapam',
      labelEn: 'Venue & Mandapam',
      labelTa: 'மண்டபம்',
      plannedInr: 300000,
      contingencyInr: 20000,
      costShareRule: { bridePercent: 50, groomPercent: 50 },
    },
    {
      id: 'bl_catering',
      weddingId: 'w1',
      category: 'catering',
      labelEn: 'Catering',
      labelTa: 'சமையல்',
      plannedInr: 200000,
      contingencyInr: 10000,
      costShareRule: { bridePercent: 100, groomPercent: 0 },
    },
  ];

  const vendors: Vendor[] = [
    {
      id: 'v_venue',
      weddingId: 'w1',
      name: 'Sri Lakshmi Mahal',
      category: 'venue_mandapam',
      phone: '9840011111',
      agreedAmountInr: 350000, // Over planned+contingency (320k)
      scopeAndDeliverables: '2-day hall + AC',
      quotes: [],
      eventIds: ['ev1'],
      coordinatorContactName: 'Ravi',
      coordinatorContactPhone: '9840088888',
      paymentSchedule: [
        { id: 'ps1', label: 'Advance', dueDate: '2026-04-01', amountInr: 100000 },
        { id: 'ps2', label: 'Final', dueDate: '2026-06-10', amountInr: 250000 },
      ],
    },
    {
      id: 'v_cat',
      weddingId: 'w1',
      name: 'Madurai Virundhu',
      category: 'catering',
      phone: '9840022222',
      agreedAmountInr: 200000,
      scopeAndDeliverables: 'Banana leaf sadya',
      quotes: [],
      eventIds: ['ev1'],
      coordinatorContactName: 'Ravi',
      coordinatorContactPhone: '9840088888',
      paymentSchedule: [{ id: 'ps3', label: 'Advance', dueDate: '2026-05-01', amountInr: 100000 }],
    },
  ];

  it('maintains an append-only hash-chained payment ledger with reversals and detects tampering', () => {
    let ledger: PaymentEntry[] = [];
    ledger = appendPaymentEntry(ledger, {
      weddingId: 'w1',
      vendorId: 'v_venue',
      budgetLineId: 'bl_venue',
      kind: 'payment',
      amountInr: 100000,
      date: '2026-04-01',
      mode: 'bank_transfer',
      paidByName: 'Bride Father',
      paidBySide: 'bride',
      recordedByUserId: 'u_bride',
    });
    ledger = appendPaymentEntry(ledger, {
      weddingId: 'w1',
      vendorId: 'v_cat',
      budgetLineId: 'bl_catering',
      kind: 'payment',
      amountInr: 50000,
      date: '2026-04-15',
      mode: 'upi',
      paidByName: 'Groom Uncle',
      paidBySide: 'groom',
      recordedByUserId: 'u_groom',
    });

    // Reverse wrong amount and record corrected entry
    ledger = reversePaymentEntry(ledger, ledger[1].id, 'Entered wrong vendor', 'u_groom');
    ledger = appendPaymentEntry(ledger, {
      weddingId: 'w1',
      vendorId: 'v_cat',
      budgetLineId: 'bl_catering',
      kind: 'payment',
      amountInr: 100000,
      date: '2026-04-16',
      mode: 'cash',
      paidByName: 'Bride Mother',
      paidBySide: 'bride',
      recordedByUserId: 'u_bride',
    });

    expect(verifyPaymentLedgerChain(ledger).valid).toBe(true);

    // Tamper test
    const tampered = ledger.map((e, idx) => (idx === 0 ? { ...e, amountInr: 90000 } : e));
    expect(verifyPaymentLedgerChain(tampered).valid).toBe(false);
    expect(verifyPaymentLedgerChain(tampered).brokenAtSeq).toBe(1);

    const report = computeBudgetReport({
      budgetLines,
      vendors,
      payments: ledger,
      expectedGuestCount: 500,
    });

    // Venue: 100k paid (50/50 => 50k bride, 50k groom)
    // Catering: 100k paid (100% bride => 100k bride)
    // Bride actually paid 200k, expected share 150k => Groom owes Bride ₹50,000
    expect(report.overBudgetCategories).toEqual(['venue_mandapam']);
    expect(report.totalPaidNetInr).toBe(200000);
    expect(report.settlement.netTransferGroomToBrideInr).toBe(50000);
    expect(report.byPaymentMode.bank_transfer).toBe(100000);
    expect(report.byPaymentMode.cash).toBe(100000);

    const upcoming = getUpcomingVendorPayments(vendors, ledger, '2026-05-15');
    expect(upcoming).toHaveLength(1);
    expect(upcoming[0].label).toBe('Final');
    expect(upcoming[0].scheduledAmountInr).toBe(250000);
  });
});
