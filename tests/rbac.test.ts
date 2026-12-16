import { describe, expect, it } from 'vitest';
import { createHousehold } from '../src/services/households';
import {
  assertCanMutateHousehold,
  changeCollaboratorRole,
  computeInviterProgress,
  getScopedWorkspace,
  resolveVendorScheduleView,
  revokeCollaborator,
} from '../src/services/rbac';
import { generateHighEntropyToken } from '../src/services/rsvp';
import type { Collaborator, MoiLedgerEntry, Vendor } from '../src/types/domain';

describe('Delegated inviter access and least-privilege RBAC', () => {
  const hhList = Array.from({ length: 6 }, (_, idx) => {
    const h = createHousehold({
      weddingId: 'w1',
      headNameEn: `Family ${idx + 1}`,
      side: idx < 3 ? 'bride' : 'groom',
      relationship: 'Relative',
      inviterId: `inv_${idx + 1}`,
      city: 'Madurai',
      phones: [`984000000${idx}`],
      invitationStatus: idx % 2 === 0 ? 'confirmed' : 'invited',
    });
    h.privateNotesByUser[`user_inv_${idx + 1}`] = `Secret note ${idx + 1}`;
    return h;
  });

  const moiEntry: MoiLedgerEntry = {
    id: 'moi_1',
    deviceId: 'dev_1',
    serialNumber: 'M-001',
    seq: 1,
    weddingId: 'w1',
    eventId: 'ev1',
    giverNameEn: 'Senthil',
    giverNameTa: 'செந்தில்',
    itemType: 'cash',
    amountInr: 2001,
    kind: 'gift',
    recordedByUserId: 'vol_1',
    recordedAt: '2026-06-14T10:00:00Z',
    thankYouDone: false,
    needsReturnGesture: false,
    prevHash: 'GENESIS',
    hash: 'abc',
  };

  const { token: vendorToken, tokenHash: vendorTokenHash } = generateHighEntropyToken();
  const vendors: Vendor[] = [
    {
      id: 'ven_1',
      weddingId: 'w1',
      name: 'Madurai Catering Co',
      category: 'catering',
      phone: '9840077777',
      agreedAmountInr: 250000,
      scopeAndDeliverables: 'Muhurtham breakfast + lunch',
      quotes: [],
      eventIds: ['ev1'],
      coordinatorContactName: 'Ravi',
      coordinatorContactPhone: '9840088888',
      privateNotes: 'Negotiated 10% discount',
      privateRating: 4,
      paymentSchedule: [],
      vendorAccessTokenHash: vendorTokenHash,
    },
    {
      id: 'ven_2',
      weddingId: 'w1',
      name: 'Nadaswaram Troupe',
      category: 'music',
      phone: '9840066666',
      agreedAmountInr: 35000,
      scopeAndDeliverables: 'Morning mangala isai',
      quotes: [],
      eventIds: ['ev1'],
      coordinatorContactName: 'Ravi',
      coordinatorContactPhone: '9840088888',
      privateNotes: 'Keep tip ready',
      paymentSchedule: [],
    },
  ];

  it('isolates 6 delegated inviters so none can view or edit outside their own circle', () => {
    for (let i = 1; i <= 6; i++) {
      const inviter: Collaborator = {
        userId: `user_inv_${i}`,
        nameEn: `Inviter ${i}`,
        nameTa: `அழைப்பாளர் ${i}`,
        role: 'inviter',
        inviterId: `inv_${i}`,
        canViewMoiLedger: false,
      };

      const ws = getScopedWorkspace({
        actor: inviter,
        households: hhList,
        vendors,
        budgetLines: [],
        payments: [],
        moiEntries: [moiEntry],
        tasks: [],
      });

      expect(ws.households).toHaveLength(1);
      expect(ws.households[0].inviterId).toBe(`inv_${i}`);
      expect(ws.canViewFullGuestTotals).toBe(false);
      expect(ws.canViewMoiLedger).toBe(false);
      expect(ws.moiEntries).toHaveLength(0);

      for (const other of hhList) {
        if (other.inviterId !== `inv_${i}`) {
          expect(() => assertCanMutateHousehold(inviter, other)).toThrow();
        } else {
          expect(() => assertCanMutateHousehold(inviter, other)).not.toThrow();
        }
      }
    }
  });

  it('hides moi ledger from coordinator by default and requires PIN unlock even for couple/parents', () => {
    const coordinator: Collaborator = {
      userId: 'coord_1',
      nameEn: 'Coordinator',
      nameTa: 'ஒருங்கிணைப்பாளர்',
      role: 'coordinator',
      canViewMoiLedger: false,
    };
    const coordWs = getScopedWorkspace({
      actor: coordinator,
      households: hhList,
      vendors,
      budgetLines: [],
      payments: [],
      moiEntries: [moiEntry],
      tasks: [],
      hasMoiPinUnlocked: true,
    });
    expect(coordWs.canViewMoiLedger).toBe(false);
    expect(coordWs.moiEntries).toHaveLength(0);
    expect(coordWs.vendors[0].privateNotes).toBeUndefined();

    const parent: Collaborator = {
      userId: 'parent_1',
      nameEn: 'Appa',
      nameTa: 'அப்பா',
      role: 'parent',
      canViewMoiLedger: true,
    };
    const lockedParentWs = getScopedWorkspace({
      actor: parent,
      households: hhList,
      vendors,
      budgetLines: [],
      payments: [],
      moiEntries: [moiEntry],
      tasks: [],
      hasMoiPinUnlocked: false,
    });
    expect(lockedParentWs.canViewMoiLedger).toBe(false);
    expect(lockedParentWs.moiEntries).toHaveLength(0);

    const unlockedParentWs = getScopedWorkspace({
      actor: parent,
      households: hhList,
      vendors,
      budgetLines: [],
      payments: [],
      moiEntries: [moiEntry],
      tasks: [],
      hasMoiPinUnlocked: true,
    });
    expect(unlockedParentWs.canViewMoiLedger).toBe(true);
    expect(unlockedParentWs.moiEntries).toHaveLength(1);
  });

  it('restricts moi volunteer, vendor portal, role downgrades, and instant revocation', () => {
    const volunteer: Collaborator = {
      userId: 'vol_1',
      nameEn: 'Volunteer',
      nameTa: 'தன்னார்வலர்',
      role: 'moi_volunteer',
      canViewMoiLedger: false,
    };
    const volWs = getScopedWorkspace({
      actor: volunteer,
      households: hhList,
      vendors,
      budgetLines: [],
      payments: [],
      moiEntries: [
        moiEntry,
        { ...moiEntry, id: 'moi_2', recordedByUserId: 'vol_2', amountInr: 5001 },
      ],
      tasks: [],
    });
    expect(volWs.households).toHaveLength(0);
    expect(volWs.moiEntries.map((e) => e.id)).toEqual(['moi_1']);

    const vendorView = resolveVendorScheduleView(vendorToken, vendors);
    expect(vendorView?.id).toBe('ven_1');
    expect((vendorView as unknown as Vendor).privateNotes).toBeUndefined();
    expect(resolveVendorScheduleView('bad-token', vendors)).toBeNull();

    const downgraded = changeCollaboratorRole(
      { userId: 'u1', nameEn: 'A', nameTa: 'அ', role: 'parent', canViewMoiLedger: true },
      'coordinator',
    );
    expect(downgraded.canViewMoiLedger).toBe(false);

    const revoked = revokeCollaborator(downgraded);
    expect(() =>
      getScopedWorkspace({
        actor: revoked,
        households: hhList,
        vendors,
        budgetLines: [],
        payments: [],
        moiEntries: [],
        tasks: [],
      }),
    ).toThrow();

    const progress = computeInviterProgress(hhList);
    expect(progress).toHaveLength(6);
    expect(progress[0].privateNotesExcluded).toBe(true);
    expect(JSON.stringify(progress)).not.toContain('Secret note');
  });
});
