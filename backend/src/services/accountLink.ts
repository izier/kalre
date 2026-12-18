import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { KalreRepository } from '../db/repository.js';
import type {
  AccountLinkRecord,
  AccountProvider,
  AiQuotaRecord,
  AllowedUserRecord,
  Language,
  LinkedProvidersSummary,
  UserProfile
} from '../types/domain.js';
import { rollQuotaWindows, TRIAL_AI_LIMIT } from './aiQuota.js';

export const ACCOUNT_LINK_LIFETIME_MS = 5 * 60_000;
const idPattern = '[A-Za-z0-9_-]{16}';
const expiryPattern = '[a-z0-9]{6,7}';
const initiatorPattern = '[A-Za-z0-9_-]{11}';
const signaturePattern = '[A-Za-z0-9_-]{12}';
export const ACCOUNT_LINK_PATTERN = `lk1_${idPattern}_${expiryPattern}_${initiatorPattern}_${signaturePattern}`;
const challengePattern = new RegExp(`^(lk1_(${idPattern})_(${expiryPattern})_(${initiatorPattern}))_(${signaturePattern})$`);
const randomToken = /^[A-Za-z0-9_-]{43}$/;

export type AccountLinkDecision =
  | { decision: 'approve'; telegramId: string; username?: string }
  | { decision: 'deny' };

export interface AccountLinkChallenge {
  id: string;
  expiresAt: number;
  initiatorHash: string;
  code: string;
}

export function accountLinkDocId(provider: AccountProvider, providerId: string): string {
  return `${provider === 'telegram' ? 'tg' : 'fb'}:${providerId}`;
}

export function defaultAccountId(provider: AccountProvider, providerId: string): string {
  return provider === 'telegram'
    ? providerId
    : `web_${Buffer.from(providerId).toString('base64url')}`;
}

function hmac(key: string, scope: string, value: string): Buffer {
  return createHmac('sha256', key).update(`kalre-account-link:${scope}:${value}`).digest();
}

function proofId(proof: string): string {
  return createHash('sha256').update(proof).digest().subarray(0, 12).toString('base64url');
}

function initiatorDigest(accountId: string): string {
  return createHash('sha256').update(accountId).digest().subarray(0, 8).toString('base64url');
}

function confirmationCode(key: string, payload: string): string {
  return String(hmac(key, 'match', payload).readUInt32BE(0) % 1_000_000).padStart(6, '0');
}

export function createAccountLinkChallenge(key: string, initiatorAccountId: string, now = Date.now()) {
  const proof = randomBytes(32).toString('base64url');
  const expiresAt = Math.floor((now + ACCOUNT_LINK_LIFETIME_MS) / 1000) * 1000;
  const initHash = initiatorDigest(initiatorAccountId);
  const payload = `lk1_${proofId(proof)}_${(expiresAt / 1000).toString(36)}_${initHash}`;
  const signature = hmac(key, 'link', payload).subarray(0, 9).toString('base64url');
  return { challenge: `${payload}_${signature}`, proof, expiresAt, code: confirmationCode(key, payload) };
}

export function readAccountLinkChallenge(key: string, token: string): AccountLinkChallenge | null {
  const match = challengePattern.exec(token);
  if (!match) return null;
  const [, payload, id, expiry, initiatorHash, signature] = match;
  const expected = hmac(key, 'link', payload).subarray(0, 9).toString('base64url');
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  return { id, expiresAt: Number.parseInt(expiry, 36) * 1000, initiatorHash, code: confirmationCode(key, payload) };
}

export function matchesAccountLinkProof(
  challenge: AccountLinkChallenge,
  proof: string,
  initiatorAccountId: string
): boolean {
  const expectedInit = initiatorDigest(initiatorAccountId);
  return (
    randomToken.test(proof) &&
    timingSafeEqual(Buffer.from(challenge.id), Buffer.from(proofId(proof))) &&
    timingSafeEqual(Buffer.from(challenge.initiatorHash), Buffer.from(expectedInit))
  );
}

export interface AccountSnapshot {
  accountId: string;
  hasProfile: boolean;
  firstName?: string;
  goal?: string;
  foodLogsCount: number;
  activityLogsCount: number;
  weightLogsCount: number;
  savedMealsCount: number;
  paymentsCount: number;
  accessSource: AllowedUserRecord['source'] | null;
  accessStatus: 'active' | 'expired' | 'revoked' | 'none';
  accessExpiresAt: string | null;
}

export interface AccountLinkPreview {
  status: 'ready' | 'already_linked' | 'conflict_other_account' | 'revoked';
  primary?: AccountSnapshot;
  secondary?: AccountSnapshot;
  recommendedKeep?: 'primary' | 'secondary';
  conflicts?: {
    bothHaveProfiles: boolean;
    bothHaveLogs: boolean;
    bothHaveTrials: boolean;
  };
  mergedEntitlement?: {
    source: AllowedUserRecord['source'];
    status: 'active';
    expiresAt: string | null;
  } | null;
}

function accessState(record: AllowedUserRecord | null): AccountSnapshot['accessStatus'] {
  if (!record) return 'none';
  if (record.status === 'revoked') return 'revoked';
  if (record.expiresAt && Date.parse(record.expiresAt) <= Date.now()) return 'expired';
  return 'active';
}

function isPaidActive(record: AllowedUserRecord | null): boolean {
  return Boolean(record && record.status === 'active' && record.source !== 'trial' &&
    (record.expiresAt === null || Date.parse(record.expiresAt) > Date.now()));
}

function isTrialActive(record: AllowedUserRecord | null): boolean {
  return Boolean(record && record.status === 'active' && record.source === 'trial' &&
    record.expiresAt !== null && Date.parse(record.expiresAt) > Date.now());
}

export function mergeAllowedRecords(
  a: AllowedUserRecord | null,
  b: AllowedUserRecord | null,
  canonicalAccountId: string,
  nowIso: string
): AllowedUserRecord | null {
  if (a?.status === 'revoked' || b?.status === 'revoked') return null;

  const paid = [a, b].filter((rec): rec is AllowedUserRecord => isPaidActive(rec));
  if (paid.length > 0) {
    const lifetime = paid.find((rec) => rec.expiresAt === null);
    if (lifetime) {
      return {
        id: `id_${canonicalAccountId}`,
        telegramId: canonicalAccountId,
        status: 'active',
        source: lifetime.source,
        expiresAt: null,
        displayName: lifetime.displayName ?? a?.displayName ?? b?.displayName,
        username: lifetime.username ?? a?.username ?? b?.username,
        note: lifetime.note,
        createdAt: a?.createdAt ?? b?.createdAt ?? nowIso,
        updatedAt: nowIso
      };
    }
    const bestPaid = paid.sort((x, y) => Date.parse(y.expiresAt!) - Date.parse(x.expiresAt!))[0];
    return {
      id: `id_${canonicalAccountId}`,
      telegramId: canonicalAccountId,
      status: 'active',
      source: bestPaid.source,
      expiresAt: bestPaid.expiresAt,
      displayName: bestPaid.displayName ?? a?.displayName ?? b?.displayName,
      username: bestPaid.username ?? a?.username ?? b?.username,
      note: bestPaid.note,
      createdAt: a?.createdAt ?? b?.createdAt ?? nowIso,
      updatedAt: nowIso
    };
  }

  const trials = [a, b].filter((rec): rec is AllowedUserRecord => isTrialActive(rec));
  if (trials.length > 0) {
    // Take the earlier expiry so linking two trial accounts never extends trial length.
    const earliestTrial = trials.sort((x, y) => Date.parse(x.expiresAt!) - Date.parse(y.expiresAt!))[0];
    return {
      id: `id_${canonicalAccountId}`,
      telegramId: canonicalAccountId,
      status: 'active',
      source: 'trial',
      expiresAt: earliestTrial.expiresAt,
      displayName: a?.displayName ?? b?.displayName,
      username: a?.username ?? b?.username,
      createdAt: earliestTrial.createdAt,
      updatedAt: nowIso
    };
  }

  // Both expired or missing: keep latest expired record if present so history/billing status stays truthful.
  const anyRec = [a, b].filter((rec): rec is AllowedUserRecord => Boolean(rec))
    .sort((x, y) => (y.expiresAt ?? '').localeCompare(x.expiresAt ?? ''))[0];
  if (!anyRec) return null;
  return {
    ...anyRec,
    id: `id_${canonicalAccountId}`,
    telegramId: canonicalAccountId,
    updatedAt: nowIso
  };
}

export function mergeAiQuotas(
  a: AiQuotaRecord | null,
  b: AiQuotaRecord | null,
  canonicalAccountId: string,
  now = new Date()
): AiQuotaRecord {
  const rolledA = rollQuotaWindows(a, canonicalAccountId, now);
  const rolledB = rollQuotaWindows(b, canonicalAccountId, now);
  const dayFeatures: AiQuotaRecord['dayFeatures'] = { ...rolledA.dayFeatures };
  for (const [k, v] of Object.entries(rolledB.dayFeatures)) {
    const key = k as keyof AiQuotaRecord['dayFeatures'];
    dayFeatures[key] = (dayFeatures[key] ?? 0) + (v ?? 0);
  }
  const monthFeatures: AiQuotaRecord['monthFeatures'] = { ...rolledA.monthFeatures };
  for (const [k, v] of Object.entries(rolledB.monthFeatures)) {
    const key = k as keyof AiQuotaRecord['monthFeatures'];
    monthFeatures[key] = (monthFeatures[key] ?? 0) + (v ?? 0);
  }
  return {
    userId: canonicalAccountId,
    trialUsed: Math.min(TRIAL_AI_LIMIT, rolledA.trialUsed + rolledB.trialUsed),
    dayKey: rolledA.dayKey,
    dayUsed: rolledA.dayUsed + rolledB.dayUsed,
    dayFeatures,
    monthKey: rolledA.monthKey,
    monthUsed: rolledA.monthUsed + rolledB.monthUsed,
    monthFeatures,
    burstWindowStartMs: Math.max(rolledA.burstWindowStartMs, rolledB.burstWindowStartMs),
    burstCount: rolledA.burstCount + rolledB.burstCount,
    updatedAt: now.toISOString()
  };
}

async function snapshotAccount(repo: KalreRepository, accountId: string): Promise<{
  snapshot: AccountSnapshot;
  user: UserProfile | null;
  access: AllowedUserRecord | null;
}> {
  const [user, access, counts] = await Promise.all([
    repo.getUser(accountId),
    repo.getAllowedUserByTelegramId(accountId),
    repo.countAccountData(accountId)
  ]);

  return {
    user,
    access,
    snapshot: {
      accountId,
      hasProfile: user?.onboardingStep === 'done',
      firstName: user?.firstName,
      goal: user?.goal,
      foodLogsCount: counts.foodLogsCount,
      activityLogsCount: counts.activityLogsCount,
      weightLogsCount: counts.weightLogsCount,
      savedMealsCount: counts.savedMealsCount,
      paymentsCount: counts.paymentsCount,
      accessSource: access?.source ?? null,
      accessStatus: accessState(access),
      accessExpiresAt: access?.expiresAt ?? null
    }
  };
}

export async function buildAccountLinkPreview(params: {
  repo: KalreRepository;
  primaryAccountId: string;
  targetProvider: AccountProvider;
  targetProviderId: string;
}): Promise<AccountLinkPreview> {
  const { repo, primaryAccountId, targetProvider, targetProviderId } = params;
  const existingLink = await repo.getAccountLink(targetProvider, targetProviderId);
  if (existingLink?.accountId === primaryAccountId) {
    return { status: 'already_linked' };
  }
  const targetAccountId = existingLink?.accountId ?? defaultAccountId(targetProvider, targetProviderId);
  if (targetAccountId === primaryAccountId) {
    return { status: 'already_linked' };
  }
  if (existingLink && existingLink.accountId !== targetAccountId) {
    return { status: 'conflict_other_account' };
  }

  // Also ensure the target account isn't already linked to a third provider of the same kind as primary.
  const targetLinks = await repo.listAccountLinksForAccount(targetAccountId);
  const oppositeProvider: AccountProvider = targetProvider === 'telegram' ? 'firebase' : 'telegram';
  if (targetLinks.some((link) => link.provider === oppositeProvider)) {
    return { status: 'conflict_other_account' };
  }

  const [primaryData, secondaryData] = await Promise.all([
    snapshotAccount(repo, primaryAccountId),
    snapshotAccount(repo, targetAccountId)
  ]);

  if (primaryData.snapshot.accessStatus === 'revoked' || secondaryData.snapshot.accessStatus === 'revoked') {
    return { status: 'revoked' };
  }

  const primaryLogs = primaryData.snapshot.foodLogsCount + primaryData.snapshot.activityLogsCount;
  const secondaryLogs = secondaryData.snapshot.foodLogsCount + secondaryData.snapshot.activityLogsCount;
  const secondaryWinsPriority =
    (!primaryData.snapshot.hasProfile && secondaryData.snapshot.hasProfile) ||
    (!isPaidActive(primaryData.access) && isPaidActive(secondaryData.access)) ||
    (isPaidActive(primaryData.access) === isPaidActive(secondaryData.access) &&
      primaryData.snapshot.hasProfile === secondaryData.snapshot.hasProfile &&
      secondaryLogs > primaryLogs);

  const recommendedKeep: 'primary' | 'secondary' = secondaryWinsPriority ? 'secondary' : 'primary';
  const merged = mergeAllowedRecords(primaryData.access, secondaryData.access, primaryAccountId, new Date().toISOString());

  return {
    status: 'ready',
    primary: primaryData.snapshot,
    secondary: secondaryData.snapshot,
    recommendedKeep,
    conflicts: {
      bothHaveProfiles: primaryData.snapshot.hasProfile && secondaryData.snapshot.hasProfile,
      bothHaveLogs: primaryLogs > 0 && secondaryLogs > 0,
      bothHaveTrials: primaryData.snapshot.accessSource === 'trial' && secondaryData.snapshot.accessSource === 'trial'
    },
    mergedEntitlement: merged && merged.status === 'active'
      ? { source: merged.source, status: 'active', expiresAt: merged.expiresAt }
      : null
  };
}

export async function executeAccountLinkMerge(params: {
  repo: KalreRepository;
  primaryAccountId: string;
  primaryProvider: AccountProvider;
  primaryProviderId: string;
  primaryMeta?: { email?: string; signInProvider?: string; username?: string };
  targetProvider: AccountProvider;
  targetProviderId: string;
  targetMeta?: { email?: string; signInProvider?: string; username?: string };
  keepProfileFrom: 'primary' | 'secondary';
}): Promise<{ canonicalAccountId: string; mergedEntitlement: AllowedUserRecord | null }> {
  const {
    repo, primaryAccountId, primaryProvider, primaryProviderId, primaryMeta,
    targetProvider, targetProviderId, targetMeta, keepProfileFrom
  } = params;

  const preview = await buildAccountLinkPreview({
    repo,
    primaryAccountId,
    targetProvider,
    targetProviderId
  });
  if (preview.status !== 'ready' || !preview.secondary) {
    throw new Error(`Account link state is ${preview.status}`);
  }

  const secondaryAccountId = preview.secondary.accountId;
  const canonicalAccountId = keepProfileFrom === 'secondary' ? secondaryAccountId : primaryAccountId;
  const absorbedAccountId = canonicalAccountId === primaryAccountId ? secondaryAccountId : primaryAccountId;
  const now = new Date();
  const nowIso = now.toISOString();

  const [accessA, accessB, quotaA, quotaB] = await Promise.all([
    repo.getAllowedUserByTelegramId(canonicalAccountId),
    repo.getAllowedUserByTelegramId(absorbedAccountId),
    repo.getAiQuota(canonicalAccountId),
    repo.getAiQuota(absorbedAccountId)
  ]);

  const mergedAccess = mergeAllowedRecords(accessA, accessB, canonicalAccountId, nowIso);
  const mergedQuota = mergeAiQuotas(quotaA, quotaB, canonicalAccountId, now);

  const tgProviderId = primaryProvider === 'telegram' ? primaryProviderId : targetProviderId;
  const tgMeta = primaryProvider === 'telegram' ? primaryMeta : targetMeta;
  const fbProviderId = primaryProvider === 'firebase' ? primaryProviderId : targetProviderId;
  const fbMeta = primaryProvider === 'firebase' ? primaryMeta : targetMeta;

  const linkedProviders: LinkedProvidersSummary = {
    telegramId: tgProviderId,
    ...(tgMeta?.username ? { telegramUsername: tgMeta.username } : {}),
    firebaseUid: fbProviderId,
    ...(fbMeta?.email ? { email: fbMeta.email } : {}),
    ...(fbMeta?.signInProvider ? { firebaseProvider: fbMeta.signInProvider } : {}),
    linkedAt: nowIso
  };

  const links: AccountLinkRecord[] = [
    {
      id: accountLinkDocId('telegram', tgProviderId),
      provider: 'telegram',
      providerId: tgProviderId,
      accountId: canonicalAccountId,
      ...(tgMeta?.username ? { username: tgMeta.username } : {}),
      linkedAt: nowIso
    },
    {
      id: accountLinkDocId('firebase', fbProviderId),
      provider: 'firebase',
      providerId: fbProviderId,
      accountId: canonicalAccountId,
      ...(fbMeta?.email ? { email: fbMeta.email } : {}),
      ...(fbMeta?.signInProvider ? { signInProvider: fbMeta.signInProvider } : {}),
      linkedAt: nowIso
    }
  ];

  await repo.mergeAccounts({
    canonicalAccountId,
    absorbedAccountId,
    linkedProviders,
    links,
    mergedAccess,
    mergedQuota,
    trialClaimIds: [`id_${canonicalAccountId}`, `id_${absorbedAccountId}`, `tg_${tgProviderId}`, `fb_${fbProviderId}`]
  });

  return { canonicalAccountId, mergedEntitlement: mergedAccess };
}

export function linkDeniedMessage(status: AccountLinkPreview['status'], lang: Language): string {
  if (lang === 'id') {
    switch (status) {
      case 'already_linked': return 'Akun ini sudah terhubung.';
      case 'conflict_other_account': return 'Salah satu akun sudah terhubung ke akun Kalre lain.';
      case 'revoked': return 'Akun yang dinonaktifkan tidak dapat dihubungkan.';
      default: return 'Akun belum dapat dihubungkan.';
    }
  }
  switch (status) {
    case 'already_linked': return 'These accounts are already linked.';
    case 'conflict_other_account': return 'One of these accounts is already linked to another Kalre profile.';
    case 'revoked': return 'A suspended account cannot be linked.';
    default: return 'Accounts could not be linked.';
  }
}
