import type { KalreRepository } from '../db/repository.js';
import type { AiFeature, AiQuotaRecord, AiQuotaStatus, AllowedUserRecord, Language } from '../types/domain.js';
import { DEFAULT_TIMEZONE, getLocalDateParts } from './nutrition.js';

export const TRIAL_AI_LIMIT = 15;
export const PAID_DAILY_AI_LIMIT = 40;
export const PAID_MONTHLY_AI_LIMIT = 400;
export const BURST_WINDOW_MS = 60_000;
export const BURST_AI_LIMIT = 10;
export const AI_RESERVATION_MS = 3 * 60_000;

export const PAID_FEATURE_LIMITS: Partial<Record<AiFeature, { daily: number; monthly: number }>> = {
  meal_plan: { daily: 3, monthly: 20 },
  activity_plan: { daily: 3, monthly: 20 },
  meal_compare: { daily: 15, monthly: 150 },
  consult: { daily: 15, monthly: 150 },
  food_photo: { daily: 15, monthly: 200 },
  meal_check_photo: { daily: 15, monthly: 200 },
  daily_insight: { daily: 4, monthly: 60 },
  weekly_review: { daily: 3, monthly: 15 }
};

export type QuotaReason = 'trial_limit' | 'daily_limit' | 'monthly_limit' | 'feature_limit' | 'burst_limit';

export class AiQuotaExceededError extends Error {
  readonly code = 'AI_QUOTA_EXCEEDED';
  readonly reason: QuotaReason;
  readonly status = 429;
  readonly remaining: number;
  readonly limit: number;
  readonly isTrial: boolean;

  constructor(params: {
    message: string;
    reason: QuotaReason;
    remaining: number;
    limit: number;
    isTrial: boolean;
  }) {
    super(params.message);
    this.name = 'AiQuotaExceededError';
    this.reason = params.reason;
    this.remaining = params.remaining;
    this.limit = params.limit;
    this.isTrial = params.isTrial;
  }
}

export function quotaExceededMessage(reason: QuotaReason, lang: Language, isTrial: boolean): string {
  if (lang === 'id') {
    switch (reason) {
      case 'trial_limit':
        return `Batas ${TRIAL_AI_LIMIT} pemeriksaan AI selama uji coba 7 hari sudah tercapai. Kamu masih bisa mencatat ulang makanan tersimpan, memilih referensi TKPI/USDA, dan mengedit porsi tanpa batas, atau lanjutkan dengan paket berbayar.`;
      case 'burst_limit':
        return 'Terlalu banyak permintaan AI dalam satu menit. Tunggu sebentar sebelum mencoba lagi.';
      case 'feature_limit':
        return 'Batas harian atau bulanan fitur AI ini sudah tercapai. Coba lagi nanti atau gunakan makanan tersimpan.';
      case 'daily_limit':
      case 'monthly_limit':
        return isTrial
          ? `Batas AI uji coba (${TRIAL_AI_LIMIT} kali) sudah tercapai.`
          : 'Batas pemakaian wajar AI periode ini sudah tercapai. Catatan ulang dan edit manual tetap bisa dipakai tanpa batas.';
    }
  }
  switch (reason) {
    case 'trial_limit':
      return `You have reached the ${TRIAL_AI_LIMIT} AI checks included in your 7-day trial. You can still repeat saved meals, use TKPI/USDA references, and edit portions without limits, or upgrade your plan to continue.`;
    case 'burst_limit':
      return 'Too many AI requests in one minute. Please wait a moment and try again.';
    case 'feature_limit':
      return 'You have reached the fair-use limit for this AI feature for now. Try again later or use saved meals.';
    case 'daily_limit':
    case 'monthly_limit':
      return isTrial
        ? `You have reached the ${TRIAL_AI_LIMIT}-action AI trial limit.`
        : 'You have reached the fair-use AI allowance for this period. Saved repeats and manual edits remain unlimited.';
  }
}

function safeLocalDateParts(now: Date, timezone = DEFAULT_TIMEZONE) {
  const safeTz = timezone?.trim() || DEFAULT_TIMEZONE;
  try {
    return getLocalDateParts(now, safeTz);
  } catch {
    return getLocalDateParts(now, DEFAULT_TIMEZONE);
  }
}

export function rollQuotaWindows(
  record: AiQuotaRecord | null,
  userId: string,
  now: Date,
  timezone = DEFAULT_TIMEZONE
): AiQuotaRecord {
  const dayKey = safeLocalDateParts(now, timezone).dateKey;
  const monthKey = dayKey.slice(0, 7);
  const nowMs = now.getTime();
  const base: AiQuotaRecord = record
    ? structuredClone(record)
    : {
        userId,
        trialUsed: 0,
        dayKey,
        dayUsed: 0,
        dayFeatures: {},
        monthKey,
        monthUsed: 0,
        monthFeatures: {},
        burstWindowStartMs: nowMs,
        burstCount: 0,
        updatedAt: now.toISOString()
      };

  if (base.dayKey !== dayKey) {
    base.dayKey = dayKey;
    base.dayUsed = 0;
    base.dayFeatures = {};
  }
  if (base.monthKey !== monthKey) {
    base.monthKey = monthKey;
    base.monthUsed = 0;
    base.monthFeatures = {};
  }
  if (nowMs - base.burstWindowStartMs >= BURST_WINDOW_MS) {
    base.burstWindowStartMs = nowMs;
    base.burstCount = 0;
  }
  if (base.reservations) {
    base.reservations = Object.fromEntries(Object.entries(base.reservations)
      .filter(([, reservation]) => reservation.expiresAt > nowMs));
  }
  return base;
}

export function isPaidActiveRecord(record?: AllowedUserRecord | null, nowMs = Date.now()): boolean {
  if (!record || record.status !== 'active' || record.source === 'trial') return false;
  return record.expiresAt === null || Date.parse(record.expiresAt) > nowMs;
}

export function isTrialRecord(record?: AllowedUserRecord | null, nowMs = Date.now()): boolean {
  return !isPaidActiveRecord(record, nowMs);
}

export function buildQuotaStatus(
  quota: AiQuotaRecord | null,
  accessRecord?: AllowedUserRecord | null,
  isAdmin = false,
  now = new Date(),
  timezone = DEFAULT_TIMEZONE
): AiQuotaStatus {
  const rolled = rollQuotaWindows(quota, accessRecord?.telegramId ?? '', now, timezone);
  const isTrial = !isAdmin && isTrialRecord(accessRecord, now.getTime());
  if (isAdmin) {
    return { isTrial: false, isAdmin: true, used: rolled.dayUsed, limit: null, remaining: null };
  }
  if (isTrial) {
    const used = rolled.trialUsed;
    const reserved = pending(rolled, 'trial');
    return {
      isTrial: true,
      isAdmin: false,
      used,
      limit: TRIAL_AI_LIMIT,
      remaining: Math.max(0, TRIAL_AI_LIMIT - used - reserved),
      ...(reserved > 0 && { pending: reserved })
    };
  }
  const used = rolled.dayUsed;
  const reserved = pending(rolled, 'day');
  return {
    isTrial: false,
    isAdmin: false,
    used,
    limit: PAID_DAILY_AI_LIMIT,
    remaining: Math.max(0, PAID_DAILY_AI_LIMIT - used - reserved),
    ...(reserved > 0 && { pending: reserved }),
    monthlyUsed: rolled.monthUsed,
    monthlyLimit: PAID_MONTHLY_AI_LIMIT
  };
}

interface QuotaAccess {
  userId: string;
  feature: AiFeature;
  language: Language;
  isAdmin: boolean;
  accessRecord?: AllowedUserRecord | null;
  timezone?: string;
}

function pending(quota: AiQuotaRecord, window: 'trial' | 'day' | 'month', feature?: AiFeature): number {
  return Object.values(quota.reservations ?? {}).filter((reservation) =>
    (!feature || reservation.feature === feature) && (window === 'trial' ? reservation.trial :
      window === 'day' ? reservation.dayKey === quota.dayKey : reservation.monthKey === quota.monthKey)
  ).length;
}

function checkCapacity(quota: AiQuotaRecord, access: QuotaAccess, trial: boolean) {
  const { feature, language, isAdmin } = access;
  const deny = (reason: QuotaReason, limit: number) => {
    throw new AiQuotaExceededError({ message: quotaExceededMessage(reason, language, trial), reason, limit, remaining: 0, isTrial: trial });
  };
  if (quota.burstCount >= BURST_AI_LIMIT) deny('burst_limit', BURST_AI_LIMIT);
  if (isAdmin) return;
  if (trial) {
    if (quota.trialUsed + pending(quota, 'trial') >= TRIAL_AI_LIMIT) deny('trial_limit', TRIAL_AI_LIMIT);
    return;
  }
  if (quota.dayUsed + pending(quota, 'day') >= PAID_DAILY_AI_LIMIT) deny('daily_limit', PAID_DAILY_AI_LIMIT);
  if (quota.monthUsed + pending(quota, 'month') >= PAID_MONTHLY_AI_LIMIT) deny('monthly_limit', PAID_MONTHLY_AI_LIMIT);
  const rule = PAID_FEATURE_LIMITS[feature];
  if (rule) {
    if ((quota.dayFeatures[feature] ?? 0) + pending(quota, 'day', feature) >= rule.daily) deny('feature_limit', rule.daily);
    if ((quota.monthFeatures[feature] ?? 0) + pending(quota, 'month', feature) >= rule.monthly) deny('feature_limit', rule.monthly);
  }
}

export function reserveAiCheck(existing: AiQuotaRecord | null, access: QuotaAccess, key: string, attempt: string, now: Date, purpose?: string) {
  const next = rollQuotaWindows(existing, access.userId, now, access.timezone);
  const trial = !access.isAdmin && isTrialRecord(access.accessRecord, now.getTime());
  checkCapacity(next, access, trial);
  next.burstCount++;
  next.updatedAt = now.toISOString();
  (next.reservations ??= {})[key] = { attempt, feature: access.feature, expiresAt: now.getTime() + AI_RESERVATION_MS,
    dayKey: next.dayKey, monthKey: next.monthKey, trial, ...(purpose !== undefined && { purpose }) };
  return next;
}

export function finishAiCheck(
  existing: AiQuotaRecord | null,
  userId: string,
  key: string,
  attempt: string,
  now: Date,
  usable: boolean,
  timezone = DEFAULT_TIMEZONE
) {
  const next = rollQuotaWindows(existing, userId, now, timezone);
  const reservation = next.reservations?.[key];
  if (!reservation || reservation.attempt !== attempt) return null;
  delete next.reservations![key];
  if (!Object.keys(next.reservations!).length) delete next.reservations;
  const { feature, trial, dayKey, monthKey } = reservation;
  if (usable) {
    if (trial) next.trialUsed++;
    if (dayKey === next.dayKey) {
      next.dayUsed++;
      next.dayFeatures[feature] = (next.dayFeatures[feature] ?? 0) + 1;
    }
    if (monthKey === next.monthKey) {
      next.monthUsed++;
      next.monthFeatures[feature] = (next.monthFeatures[feature] ?? 0) + 1;
    }
  }
  next.updatedAt = now.toISOString();
  return next;
}

export async function enforceAiQuota(params: QuotaAccess & {
  repo: KalreRepository;
  now?: Date;
}): Promise<void> {
  const { repo, userId, now = new Date() } = params;
  await repo.consumeAiQuota(userId, (existing) => {
    const next = reserveAiCheck(existing, params, 'immediate', 'immediate', now);
    return finishAiCheck(next, userId, 'immediate', 'immediate', now, true, params.timezone);
  });
}
