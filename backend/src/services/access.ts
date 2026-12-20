import { createHash } from 'node:crypto';
import type { KalreRepository } from '../db/repository.js';
import type { AccessMode, AccountProvider, AllowedUserRecord } from '../types/domain.js';

export const TRIAL_DAYS = 7;

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org',
  '10minutemail.com', 'temp-mail.org', 'tempmail.com', 'tempmail.net',
  'yopmail.com', 'yopmail.fr', 'throwawaymail.com', 'trashmail.com',
  'sharklasers.com', 'getnada.com', 'dispostable.com', 'maildrop.cc',
  'mohmal.com', 'fakeinbox.com', 'burnermail.io', 'emailondeck.com',
  'mintemail.com', 'mailnesia.com', 'mytemp.email', 'tempail.com'
]);

export function normalizeEmailForTrial(email: string | undefined): string | null {
  if (!email) return null;
  const cleaned = email.trim().toLowerCase();
  const at = cleaned.indexOf('@');
  if (at <= 0 || at === cleaned.length - 1) return null;
  let local = cleaned.slice(0, at);
  let domain = cleaned.slice(at + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  const plus = local.indexOf('+');
  if (plus > 0) local = local.slice(0, plus);
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return `${local}@${domain}`;
}

export function isDisposableEmail(email: string | undefined): boolean {
  if (!email) return false;
  const domain = email.trim().toLowerCase().split('@')[1] ?? '';
  return DISPOSABLE_EMAIL_DOMAINS.has(domain);
}

export function emailTrialClaimId(email: string | undefined): string | null {
  const normalized = normalizeEmailForTrial(email);
  if (!normalized) return null;
  return `em_${createHash('sha256').update(normalized).digest('hex').slice(0, 32)}`;
}

export function buildTrialClaimKeys(params: {
  provider?: AccountProvider;
  providerId?: string;
  email?: string;
}): string[] {
  const keys: string[] = [];
  if (params.provider && params.providerId) {
    keys.push(`${params.provider === 'telegram' ? 'tg' : 'fb'}_${params.providerId}`);
  }
  const emailKey = emailTrialClaimId(params.email);
  if (emailKey) keys.push(emailKey);
  return keys;
}

export async function startFreeTrial(
  repo: KalreRepository, accountId: string, displayName?: string, now = new Date(), extraClaimIds?: string[]
): Promise<boolean> {
  const createdAt = now.toISOString();
  return repo.claimTrial({
    id: `id_${accountId}`, telegramId: accountId, displayName, status: 'active', source: 'trial',
    createdAt, updatedAt: createdAt, expiresAt: new Date(now.getTime() + TRIAL_DAYS * 86_400_000).toISOString()
  }, extraClaimIds);
}

export function normalizeUsername(raw: string): string {
  return raw.replace(/^@/, '').trim().toLowerCase();
}

export function isDirectAccountId(raw: string): boolean {
  return /^\d+$/.test(raw) || /^web_[A-Za-z0-9_-]+$/.test(raw);
}

export function parseAdminIds(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isAdminUser(telegramId: string, adminIds: string[]): boolean {
  return adminIds.includes(telegramId);
}

export interface AccessCheckResult {
  allowed: boolean;
  isAdmin: boolean;
  reason?: 'not_allowed' | 'expired' | 'revoked';
  expiresAt: string | null;
  record?: AllowedUserRecord;
}

export async function getEffectiveAccessMode(
  repo: KalreRepository,
  defaultMode: AccessMode
): Promise<AccessMode> {
  const cfg = await repo.getAppConfig();
  return cfg?.accessMode ?? defaultMode;
}

export async function checkUserAccess(params: {
  repo: KalreRepository;
  telegramId: string;
  linkedTelegramId?: string;
  username?: string;
  adminIds: string[];
  defaultAccessMode: AccessMode;
}): Promise<AccessCheckResult> {
  const { repo, telegramId, linkedTelegramId, username, adminIds, defaultAccessMode } = params;

  if (isAdminUser(telegramId, adminIds) || Boolean(linkedTelegramId && isAdminUser(linkedTelegramId, adminIds))) {
    return { allowed: true, isAdmin: true, expiresAt: null };
  }

  let record = await repo.getAllowedUserByTelegramId(telegramId);
  const cleanUsername = username ? normalizeUsername(username) : '';

  if (!record && cleanUsername) {
    const byUsername = await repo.getAllowedUserByUsername(cleanUsername);
    if (byUsername && (!byUsername.telegramId || byUsername.telegramId === telegramId)) {
      if (byUsername.id.startsWith('u_')) {
        const migrated: AllowedUserRecord = {
          ...byUsername,
          id: `id_${telegramId}`,
          telegramId,
          username: cleanUsername,
          updatedAt: new Date().toISOString()
        };
        await repo.upsertAllowedUser(migrated);
        await repo.deleteAllowedUser(byUsername.id);
        record = migrated;
      } else {
        record = byUsername;
      }
    }
  }

  if (record?.status === 'revoked') {
    return { allowed: false, isAdmin: false, reason: 'revoked', expiresAt: null, record };
  }

  const mode = await getEffectiveAccessMode(repo, defaultAccessMode);
  if (mode === 'open') {
    return {
      allowed: true,
      isAdmin: false,
      expiresAt: record?.expiresAt ?? null,
      record: record ?? undefined
    };
  }

  if (record && record.status === 'active') {
    if (record.expiresAt === null) {
      return { allowed: true, isAdmin: false, expiresAt: null, record };
    }
    if (new Date(record.expiresAt).getTime() > Date.now()) {
      return { allowed: true, isAdmin: false, expiresAt: record.expiresAt, record };
    }
    return {
      allowed: false,
      isAdmin: false,
      reason: 'expired',
      expiresAt: record.expiresAt,
      record
    };
  }

  return { allowed: false, isAdmin: false, reason: 'not_allowed', expiresAt: null };
}

export async function grantUserAccess(params: {
  repo: KalreRepository;
  telegramId?: string;
  username?: string;
  displayName?: string;
  days: number | null;
  source: AllowedUserRecord['source'];
  note?: string;
}): Promise<AllowedUserRecord> {
  const { repo, telegramId, username, displayName, days, source, note } = params;
  if (days !== null && (!Number.isInteger(days) || days <= 0)) {
    throw new RangeError('days must be a positive integer or null');
  }
  const cleanUsername = username ? normalizeUsername(username) : undefined;
  const nowIso = new Date().toISOString();

  let existing: AllowedUserRecord | null = null;
  if (telegramId) {
    existing = await repo.getAllowedUserByTelegramId(telegramId);
  }
  if (!existing && cleanUsername) {
    existing = await repo.getAllowedUserByUsername(cleanUsername);
  }

  let profileUsername: string | undefined;
  let profileDisplayName: string | undefined;
  if (telegramId && (!cleanUsername || !displayName)) {
    const profile = await repo.getUser(telegramId);
    if (profile?.username) profileUsername = normalizeUsername(profile.username);
    if (profile?.firstName) profileDisplayName = profile.firstName;
  }

  const id = telegramId
    ? `id_${telegramId}`
    : existing?.id ?? `u_${cleanUsername}`;

  if (existing && existing.id !== id && existing.id.startsWith('u_') && telegramId) {
    await repo.deleteAllowedUser(existing.id);
  }

  let expiresAt: string | null = null;
  if (days !== null && days > 0) {
    const existingMs =
      existing?.expiresAt && new Date(existing.expiresAt).getTime() > Date.now()
        ? new Date(existing.expiresAt).getTime()
        : Date.now();
    expiresAt = new Date(existingMs + days * 86400_000).toISOString();
  }

  const resolvedTelegramId = telegramId ?? existing?.telegramId;
  const resolvedUsername = cleanUsername ?? existing?.username ?? profileUsername;
  const resolvedDisplayName = displayName ?? existing?.displayName ?? profileDisplayName;
  const resolvedNote = note ?? existing?.note;

  const record: AllowedUserRecord = {
    id,
    status: 'active',
    source,
    expiresAt,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso
  };
  if (resolvedTelegramId !== undefined) record.telegramId = resolvedTelegramId;
  if (resolvedUsername !== undefined) record.username = resolvedUsername;
  if (resolvedDisplayName !== undefined) record.displayName = resolvedDisplayName;
  if (resolvedNote !== undefined) record.note = resolvedNote;

  return repo.upsertAllowedUser(record);
}

export async function revokeUserAccess(params: {
  repo: KalreRepository;
  identifier: string;
}): Promise<AllowedUserRecord | null> {
  const raw = params.identifier.trim();
  const normalizedAccountId = raw.startsWith('id_') ? raw.slice(3) : raw;
  const isAccountId = isDirectAccountId(normalizedAccountId);
  const nowIso = new Date().toISOString();

  let existing = isAccountId
    ? await params.repo.getAllowedUserByTelegramId(normalizedAccountId)
    : await params.repo.getAllowedUserByUsername(raw);

  if (!existing) {
    existing = await params.repo.getAllowedUser(raw);
  }

  if (existing) {
    const revoked: AllowedUserRecord = {
      ...existing,
      status: 'revoked',
      updatedAt: nowIso
    };
    return params.repo.upsertAllowedUser(revoked);
  }

  const cleanUsername = isAccountId ? undefined : normalizeUsername(raw);
  const id = isAccountId ? `id_${normalizedAccountId}` : `u_${cleanUsername}`;
  const revoked: AllowedUserRecord = {
    id,
    status: 'revoked',
    source: 'manual',
    expiresAt: null,
    createdAt: nowIso,
    updatedAt: nowIso
  };
  if (isAccountId) revoked.telegramId = normalizedAccountId;
  if (cleanUsername !== undefined) revoked.username = cleanUsername;

  return params.repo.upsertAllowedUser(revoked);
}
