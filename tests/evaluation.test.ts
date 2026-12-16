import { describe, expect, it } from 'vitest';
import { createDemoWeddingData } from '../src/data/demo-wedding';
import { computeBudgetReport } from '../src/services/budget-vendors';
import { reconcileEventCapacities } from '../src/services/events-capacity';
import { calibrateForecastFromActuals, computeEventHeadcount, DEFAULT_FORECAST_ASSUMPTIONS } from '../src/services/headcounts';
import { createHousehold, filterHouseholds } from '../src/services/households';
import { allocateAccommodationRooms, planDiningSittings } from '../src/services/logistics-dining';
import { appendMoiEntry, mergeOfflineMoiLedgers, reconcileMoiSessionCash, verifyMoiLedgerIntegrity } from '../src/services/moi-ledger';
import { getScopedWorkspace } from '../src/services/rbac';
import type { MoiLedgerEntry } from '../src/types/domain';

describe('Kalyanam simulated evaluation benchmarks', () => {
  it('loads 600-household demo wedding across 4 events and validates capacity & budget reports', () => {
    const demo = createDemoWeddingData(600);
    expect(demo.households).toHaveLength(600);
    expect(demo.events).toHaveLength(4);
    expect(demo.inviters).toHaveLength(6);
    expect(demo.rooms).toHaveLength(120);

    const capacities = reconcileEventCapacities(demo.events, demo.households);
    expect(capacities).toHaveLength(4);

    const budget = computeBudgetReport({
      budgetLines: demo.budgetLines,
      vendors: demo.vendors,
      payments: demo.payments,
      expectedGuestCount: 1000,
    });
    expect(budget.totalPaidNetInr).toBe(300_000);

    // Verify all 6 delegated inviters strictly isolated
    const inviterCollabs = demo.collaborators.filter((c) => c.role === 'inviter');
    expect(inviterCollabs).toHaveLength(6);
    for (const inv of inviterCollabs) {
      const ws = getScopedWorkspace({
        actor: inv,
        households: demo.households,
        vendors: demo.vendors,
        budgetLines: demo.budgetLines,
        payments: demo.payments,
        moiEntries: demo.moiEntries,
        tasks: demo.tasks,
      });
      expect(ws.households.every((h) => h.inviterId === inv.inviterId)).toBe(true);
      expect(ws.moiEntries).toHaveLength(0);
    }
  });

  it('solves dining sittings (700 guests, 3 sittings) and room allocation (120 rooms) under 200ms', () => {
    const demo = createDemoWeddingData(350); // 700 guests (2 per household)
    const start = performance.now();
    const diningPlan = planDiningSittings({
      event: demo.events[2],
      households: demo.households,
      hallCapacityPerSitting: 260,
      numberOfSittings: 3,
      minutesPerSitting: 45,
      sittingStartTime: '11:30',
    });
    const roomAlloc = allocateAccommodationRooms(demo.rooms, demo.households);
    const elapsedMs = performance.now() - start;

    expect(diningPlan.unassignedHouseholdIds).toHaveLength(0);
    expect(roomAlloc.unassignedHouseholdIds).toHaveLength(0);
    expect(roomAlloc.accessibilityViolations).toHaveLength(0);
    expect(elapsedMs).toBeLessThan(200);
  });

  it('handles 2,000-household Tamil/English search queries smoothly under 200ms', () => {
    const largeList = Array.from({ length: 2000 }, (_, i) =>
      createHousehold({
        weddingId: 'w_perf',
        headNameEn: i === 1888 ? 'Thirunavukkarasu' : `Guest ${i}`,
        headNameTa: i === 1888 ? 'திருநாவுக்கரசு' : `விருந்தினர் ${i}`,
        side: i % 2 === 0 ? 'bride' : 'groom',
        relationship: 'Friend',
        inviterId: 'inv_1',
        city: 'Chennai',
        phones: [`9840${String(100000 + i).slice(-6)}`],
        invitedEventIds: ['ev1'],
      }),
    );

    const start = performance.now();
    const hits = filterHouseholds(largeList, { query: 'திருநாவு' });
    const elapsedMs = performance.now() - start;

    expect(hits).toHaveLength(1);
    expect(hits[0].headNameEn).toBe('Thirunavukkarasu');
    expect(elapsedMs).toBeLessThan(200);
  });

  it('verifies 3-device 600-entry offline Moi ledger reliability & forecast calibration across 3 events', () => {
    const demo = createDemoWeddingData(100);
    const dashboards = demo.events.slice(0, 3).map((ev) =>
      computeEventHeadcount(ev, demo.households, demo.rsvpRecords, DEFAULT_FORECAST_ASSUMPTIONS),
    );
    const actuals = dashboards.map((d) => ({
      eventId: d.eventId,
      actualAdults: Math.max(1, Math.round(d.forecast.expectedPlates * 0.9)),
      actualChildren: 0,
      actualSeniors: 0,
      actualPlatesServed: Math.max(1, Math.round(d.forecast.expectedPlates * 0.9)),
      recordedAt: '2027-06-15T10:00:00Z',
    }));

    const cal = calibrateForecastFromActuals(dashboards, actuals, DEFAULT_FORECAST_ASSUMPTIONS);
    expect(cal.reports).toHaveLength(3);
    expect(cal.updatedAssumptions.calibratedFromPastWeddings).toBe(1);

    // 3-device offline simulation
    const dLists: MoiLedgerEntry[][] = [[], [], []];
    for (let i = 0; i < 600; i++) {
      const idx = i % 3;
      dLists[idx] = appendMoiEntry(dLists[idx], {
        id: `eval_moi_${i}`,
        deviceId: `eval_dev_${idx + 1}`,
        weddingId: demo.wedding.id,
        eventId: 'ev_muhurtham',
        giverNameEn: `Guest ${i + 1}`,
        giverNameTa: `விருந்தினர் ${i + 1}`,
        itemType: 'cash',
        amountInr: 1001,
        recordedByUserId: `vol_${idx + 1}`,
      });
    }
    const merged = mergeOfflineMoiLedgers(dLists);
    expect(merged).toHaveLength(600);
    expect(verifyMoiLedgerIntegrity(merged).valid).toBe(true);

    const rec = reconcileMoiSessionCash({
      weddingId: demo.wedding.id,
      eventId: 'ev_muhurtham',
      deviceId: 'eval_dev_1',
      entries: merged,
      physicalCashCountedInr: 200 * 1001,
      closedByUserId: 'user_parent',
      signatureLabel: 'Elder verification',
    });
    expect(rec.differenceInr).toBe(0);
  });
});
