import type {
  BudgetLine,
  ChecklistTask,
  Collaborator,
  Household,
  MoiLedgerEntry,
  PaymentEntry,
  Role,
  Vendor,
} from '../types/domain';
import { hashToken } from './rsvp';

export interface InviterProgressSummary {
  inviterId: string;
  totalHouseholdsAdded: number;
  invitedCount: number;
  confirmedCount: number;
  declinedCount: number;
  pendingCount: number;
  /** Private notes are explicitly omitted from progress summaries */
  privateNotesExcluded: true;
}

export interface ScopedWorkspace {
  actor: Collaborator;
  households: Household[];
  canViewFullGuestTotals: boolean;
  canViewBudget: boolean;
  canViewMoiLedger: boolean;
  canEnterMoi: boolean;
  canManageRoles: boolean;
  canViewVendorPrivateNotes: boolean;
  vendors: Array<Omit<Vendor, 'privateNotes' | 'privateRating'> & { privateNotes?: string; privateRating?: number }>;
  budgetLines: BudgetLine[];
  payments: PaymentEntry[];
  moiEntries: MoiLedgerEntry[];
  tasks: ChecklistTask[];
}

export function isCollaboratorActive(collaborator: Collaborator): boolean {
  return !collaborator.revokedAt;
}

export function canAccessMoiLedger(collaborator: Collaborator, hasMoiPinUnlocked = false): boolean {
  if (!isCollaboratorActive(collaborator)) return false;
  if (collaborator.role === 'couple' || collaborator.role === 'parent') {
    return collaborator.canViewMoiLedger && hasMoiPinUnlocked;
  }
  return collaborator.canViewMoiLedger && hasMoiPinUnlocked;
}

export function canEnterMoiAtDesk(collaborator: Collaborator): boolean {
  if (!isCollaboratorActive(collaborator)) return false;
  return (
    collaborator.role === 'moi_volunteer' ||
    collaborator.role === 'couple' ||
    collaborator.role === 'parent'
  );
}

/**
 * Strips private notes belonging to other users from households.
 */
function sanitizeHouseholdNotesForActor(hh: Household, actor: Collaborator): Household {
  const ownNote = hh.privateNotesByUser[actor.userId];
  return {
    ...hh,
    privateNotesByUser: ownNote ? { [actor.userId]: ownNote } : {},
  };
}

/**
 * Enforces least-privilege visibility across all collaborator roles.
 */
export function getScopedWorkspace(input: {
  actor: Collaborator;
  households: Household[];
  vendors: Vendor[];
  budgetLines: BudgetLine[];
  payments: PaymentEntry[];
  moiEntries: MoiLedgerEntry[];
  tasks: ChecklistTask[];
  hasMoiPinUnlocked?: boolean;
}): ScopedWorkspace {
  const { actor } = input;
  if (!isCollaboratorActive(actor)) {
    throw new Error('Collaborator access has been revoked');
  }

  const moiUnlocked = Boolean(input.hasMoiPinUnlocked);

  switch (actor.role) {
    case 'couple':
    case 'parent': {
      const canSeeMoi = canAccessMoiLedger(actor, moiUnlocked);
      return {
        actor,
        households: input.households
          .filter((h) => !h.deletedAt)
          .map((h) => sanitizeHouseholdNotesForActor(h, actor)),
        canViewFullGuestTotals: true,
        canViewBudget: true,
        canViewMoiLedger: canSeeMoi,
        canEnterMoi: true,
        canManageRoles: actor.role === 'couple' || actor.role === 'parent',
        canViewVendorPrivateNotes: true,
        vendors: input.vendors,
        budgetLines: input.budgetLines,
        payments: input.payments,
        moiEntries: canSeeMoi ? input.moiEntries : [],
        tasks: input.tasks,
      };
    }

    case 'inviter': {
      if (!actor.inviterId) {
        throw new Error('Inviter role requires inviterId');
      }
      const ownHouseholds = input.households
        .filter((h) => !h.deletedAt && h.inviterId === actor.inviterId)
        .map((h) => sanitizeHouseholdNotesForActor(h, actor));
      return {
        actor,
        households: ownHouseholds,
        canViewFullGuestTotals: false,
        canViewBudget: false,
        canViewMoiLedger: false,
        canEnterMoi: false,
        canManageRoles: false,
        canViewVendorPrivateNotes: false,
        vendors: [],
        budgetLines: [],
        payments: [],
        moiEntries: [],
        tasks: input.tasks.filter((t) => t.assignedUserId === actor.userId),
      };
    }

    case 'coordinator': {
      const canSeeMoi = Boolean(actor.canViewMoiLedger && moiUnlocked);
      return {
        actor,
        households: input.households
          .filter((h) => !h.deletedAt)
          .map((h) => ({
            ...sanitizeHouseholdNotesForActor(h, actor),
            // Coordinator does not need private family gift reciprocity history
            pastMoiGiven: undefined,
          })),
        canViewFullGuestTotals: true,
        canViewBudget: false,
        canViewMoiLedger: canSeeMoi,
        canEnterMoi: false,
        canManageRoles: false,
        canViewVendorPrivateNotes: false,
        vendors: input.vendors.map(({ privateNotes: _pn, privateRating: _pr, ...publicVendor }) => publicVendor),
        budgetLines: [],
        payments: [],
        moiEntries: canSeeMoi ? input.moiEntries : [],
        tasks: input.tasks,
      };
    }

    case 'moi_volunteer': {
      // Volunteer sees ONLY their own recent desk entries and entry screen, never totals/history/guest list
      const ownRecentEntries = input.moiEntries.filter((e) => e.recordedByUserId === actor.userId);
      return {
        actor,
        households: [],
        canViewFullGuestTotals: false,
        canViewBudget: false,
        canViewMoiLedger: false,
        canEnterMoi: true,
        canManageRoles: false,
        canViewVendorPrivateNotes: false,
        vendors: [],
        budgetLines: [],
        payments: [],
        moiEntries: ownRecentEntries,
        tasks: [],
      };
    }

    case 'vendor': {
      if (!actor.vendorId) {
        throw new Error('Vendor role requires vendorId');
      }
      const ownVendor = input.vendors
        .filter((v) => v.id === actor.vendorId && !v.revokedAt)
        .map(({ privateNotes: _pn, privateRating: _pr, ...v }) => v);
      return {
        actor,
        households: [],
        canViewFullGuestTotals: false,
        canViewBudget: false,
        canViewMoiLedger: false,
        canEnterMoi: false,
        canManageRoles: false,
        canViewVendorPrivateNotes: false,
        vendors: ownVendor,
        budgetLines: [],
        payments: [],
        moiEntries: [],
        tasks: [],
      };
    }

    case 'guest_rsvp': {
      if (!actor.householdId) {
        throw new Error('Guest RSVP role requires householdId');
      }
      return {
        actor,
        households: input.households
          .filter((h) => !h.deletedAt && h.id === actor.householdId)
          .map((h) => ({
            ...h,
            privateAddress: undefined,
            privateNotesByUser: {},
            pastMoiGiven: undefined,
          })),
        canViewFullGuestTotals: false,
        canViewBudget: false,
        canViewMoiLedger: false,
        canEnterMoi: false,
        canManageRoles: false,
        canViewVendorPrivateNotes: false,
        vendors: [],
        budgetLines: [],
        payments: [],
        moiEntries: [],
        tasks: [],
      };
    }
  }
}

/**
 * Verifies whether a delegated inviter can mutate a target household.
 */
export function assertCanMutateHousehold(actor: Collaborator, household: Household): void {
  if (!isCollaboratorActive(actor)) {
    throw new Error('Forbidden: collaborator access revoked');
  }
  if (actor.role === 'couple' || actor.role === 'parent') {
    return;
  }
  if (actor.role === 'inviter' && actor.inviterId && household.inviterId === actor.inviterId) {
    return;
  }
  throw new Error(`Forbidden: role ${actor.role} cannot edit household ${household.id}`);
}

/**
 * Computes per-inviter progress for couple/parents without exposing private notes.
 */
export function computeInviterProgress(households: Household[]): InviterProgressSummary[] {
  const map = new Map<string, InviterProgressSummary>();
  for (const hh of households) {
    if (hh.deletedAt) continue;
    const summary = map.get(hh.inviterId) ?? {
      inviterId: hh.inviterId,
      totalHouseholdsAdded: 0,
      invitedCount: 0,
      confirmedCount: 0,
      declinedCount: 0,
      pendingCount: 0,
      privateNotesExcluded: true as const,
    };
    summary.totalHouseholdsAdded++;
    if (hh.invitationStatus === 'confirmed') summary.confirmedCount++;
    else if (hh.invitationStatus === 'declined') summary.declinedCount++;
    else if (hh.invitationStatus === 'not_invited') summary.pendingCount++;
    else summary.invitedCount++;
    map.set(hh.inviterId, summary);
  }
  return Array.from(map.values());
}

/**
 * Verifies a vendor read-only portal token and returns ONLY that vendor's details.
 */
export function resolveVendorScheduleView(vendorAccessToken: string, vendors: Vendor[]): Omit<Vendor, 'privateNotes' | 'privateRating'> | null {
  const tokenHash = hashToken(vendorAccessToken);
  const found = vendors.find((v) => v.vendorAccessTokenHash === tokenHash && !v.revokedAt);
  if (!found) return null;
  const { privateNotes: _pn, privateRating: _pr, ...safeVendor } = found;
  return safeVendor;
}

export function changeCollaboratorRole(
  collaborator: Collaborator,
  newRole: Role,
  options?: { inviterId?: string; canViewMoiLedger?: boolean },
): Collaborator {
  return {
    ...collaborator,
    role: newRole,
    inviterId: newRole === 'inviter' ? (options?.inviterId ?? collaborator.inviterId) : undefined,
    canViewMoiLedger:
      newRole === 'couple' || newRole === 'parent'
        ? (options?.canViewMoiLedger ?? collaborator.canViewMoiLedger)
        : false,
  };
}

export function revokeCollaborator(collaborator: Collaborator, nowIso = new Date().toISOString()): Collaborator {
  return { ...collaborator, revokedAt: nowIso };
}
