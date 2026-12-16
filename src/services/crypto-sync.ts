import { createHash } from 'node:crypto';
import type { AuditLogEntry, Household, Role } from '../types/domain';

export interface EncryptedEnvelope {
  version: 1;
  alg: 'AES-GCM-256';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
}

export interface SyncFieldEditEvent {
  eventId: string;
  deviceId: string;
  actorUserId: string;
  entityType: 'household' | 'event' | 'task';
  entityId: string;
  field: string;
  value: unknown;
  timestamp: string;
}

export interface PairedDevice {
  deviceId: string;
  label: string;
  userId: string;
  pairedAt: string;
  revokedAt?: string;
  wipeRequested?: boolean;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const subtle = globalThis.crypto.subtle;
  const enc = new TextEncoder();
  const baseKey = await subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptLocalData(
  plaintextJson: string,
  passphrase: string,
  iterations = 120_000,
): Promise<EncryptedEnvelope> {
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);

  const key = await deriveAesKey(passphrase, salt, iterations);
  const encoded = new TextEncoder().encode(plaintextJson);
  const cipherBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    encoded,
  );

  return {
    version: 1,
    alg: 'AES-GCM-256',
    kdf: 'PBKDF2-SHA256',
    iterations,
    saltB64: Buffer.from(salt).toString('base64'),
    ivB64: Buffer.from(iv).toString('base64'),
    ciphertextB64: Buffer.from(cipherBuf).toString('base64'),
  };
}

export async function decryptLocalData(envelope: EncryptedEnvelope, passphrase: string): Promise<string> {
  const salt = new Uint8Array(Buffer.from(envelope.saltB64, 'base64'));
  const iv = new Uint8Array(Buffer.from(envelope.ivB64, 'base64'));
  const ciphertext = new Uint8Array(Buffer.from(envelope.ciphertextB64, 'base64'));
  const key = await deriveAesKey(passphrase, salt, envelope.iterations);

  const plainBuf = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ciphertext,
  );
  return new TextDecoder().decode(plainBuf);
}

function computeAuditHash(entry: Omit<AuditLogEntry, 'hash'>): string {
  const payload = JSON.stringify({
    id: entry.id,
    seq: entry.seq,
    weddingId: entry.weddingId,
    actorUserId: entry.actorUserId,
    actorRole: entry.actorRole,
    action: entry.action,
    targetId: entry.targetId,
    summary: entry.summary,
    timestamp: entry.timestamp,
    prevHash: entry.prevHash,
  });
  return createHash('sha256').update(payload).digest('hex');
}

export function appendAuditLog(
  log: AuditLogEntry[],
  input: {
    weddingId: string;
    actorUserId: string;
    actorRole: Role;
    action: AuditLogEntry['action'];
    targetId: string;
    summary: string;
    timestamp?: string;
  },
): AuditLogEntry[] {
  const prev = log[log.length - 1];
  const seq = prev ? prev.seq + 1 : 1;
  const prevHash = prev ? prev.hash : 'AUDIT_GENESIS';
  const partial: Omit<AuditLogEntry, 'hash'> = {
    id: `aud_${seq}_${Date.now().toString(36)}`,
    seq,
    weddingId: input.weddingId,
    actorUserId: input.actorUserId,
    actorRole: input.actorRole,
    action: input.action,
    targetId: input.targetId,
    summary: input.summary,
    timestamp: input.timestamp ?? new Date().toISOString(),
    prevHash,
  };
  return [...log, { ...partial, hash: computeAuditHash(partial) }];
}

export function verifyAuditLogChain(log: AuditLogEntry[]): boolean {
  let expectedPrev = 'AUDIT_GENESIS';
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (e.seq !== i + 1 || e.prevHash !== expectedPrev) return false;
    const { hash, ...rest } = e;
    if (computeAuditHash(rest) !== hash) return false;
    expectedPrev = hash;
  }
  return true;
}

/**
 * Conflict-safe field-level merge with full history for offline household edits.
 */
export function mergeFieldEditEvents(
  baseHousehold: Household,
  events: SyncFieldEditEvent[],
): { merged: Household; history: SyncFieldEditEvent[] } {
  const relevant = events
    .filter((e) => e.entityType === 'household' && e.entityId === baseHousehold.id)
    .reduce((acc, ev) => {
      if (!acc.some((x) => x.eventId === ev.eventId)) acc.push(ev);
      return acc;
    }, [] as SyncFieldEditEvent[])
    .sort((a, b) => {
      const t = a.timestamp.localeCompare(b.timestamp);
      return t !== 0 ? t : a.eventId.localeCompare(b.eventId);
    });

  const allowedFields = new Set<keyof Household>([
    'headNameEn',
    'headNameTa',
    'city',
    'area',
    'invitationMethod',
    'invitationStatus',
    'priorityTier',
    'preferredLanguage',
    'outstation',
    'invitedEventIds',
  ]);

  const updated: Record<string, unknown> = { ...baseHousehold };
  for (const ev of relevant) {
    if (allowedFields.has(ev.field as keyof Household)) {
      updated[ev.field] = ev.value;
      updated.updatedAt = ev.timestamp;
    }
  }

  return { merged: updated as unknown as Household, history: relevant };
}

export function createDevicePairingPayload(input: {
  weddingId: string;
  relayUrl?: string;
  inviteCode: string;
  keyFingerprint: string;
}): string {
  return JSON.stringify({
    v: 1,
    app: 'kalyanam-pair',
    weddingId: input.weddingId,
    relayUrl: input.relayUrl ?? 'local-lan',
    inviteCode: input.inviteCode,
    keyFingerprint: input.keyFingerprint,
  });
}

export function revokeAndWipeDevice(device: PairedDevice, nowIso = new Date().toISOString()): PairedDevice {
  return {
    ...device,
    revokedAt: nowIso,
    wipeRequested: true,
  };
}
