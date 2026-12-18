import { AsyncLocalStorage } from 'node:async_hooks';
import type { AiChannel, AiEntitlementTier, AiFeature, AiUsageEvent, AiUsageSummary, AllowedUserRecord } from '../types/domain.js';

export interface GeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  cachedContentTokenCount?: number;
  totalTokenCount?: number;
}

export interface ModelRate {
  inputPer1M: number;
  outputPer1M: number;
  cachedInputPer1M: number;
}

// Standard Gemini API pricing (USD per 1M tokens) reviewed 13 Dec 2026.
// Thinking tokens (`thoughtsTokenCount`) are billed at the output token rate.
export const GEMINI_MODEL_RATES: Record<string, ModelRate> = {
  'gemini-3.5-flash-lite': { inputPer1M: 0.30, outputPer1M: 2.50, cachedInputPer1M: 0.03 },
  'gemini-3.8-flash': { inputPer1M: 0.75, outputPer1M: 3.75, cachedInputPer1M: 0.075 },
  'gemini-3.1-pro': { inputPer1M: 2.00, outputPer1M: 12.00, cachedInputPer1M: 0.20 },
  'gemini-4-hydrogen': { inputPer1M: 1.50, outputPer1M: 7.50, cachedInputPer1M: 0.15 },
  'gemini-4-neon': { inputPer1M: 3.00, outputPer1M: 15.00, cachedInputPer1M: 0.30 },
  'gemini-4-carbon': { inputPer1M: 4.00, outputPer1M: 20.00, cachedInputPer1M: 0.40 },
  'gemini-4-argon': { inputPer1M: 4.00, outputPer1M: 20.00, cachedInputPer1M: 0.40 }
};

export const USD_TO_IDR_APPROX = 16_500;
export const AI_USAGE_RETENTION_DAYS = 90;

export interface AiCallContext {
  userId: string;
  channel: AiChannel;
  entitlement?: AiEntitlementTier;
  feature?: AiFeature;
  checkQuota?: (feature: AiFeature) => Promise<void>;
  checkedFeatures?: Set<AiFeature>;
  onModelInvoke?: () => void;
}

const aiContextStorage = new AsyncLocalStorage<AiCallContext>();

export function runWithAiContext<T>(context: AiCallContext, fn: () => T): T {
  return aiContextStorage.run(context, fn);
}

export function getAiContext(): AiCallContext | undefined {
  return aiContextStorage.getStore();
}

export function resolveModelRate(model: string): ModelRate | null {
  const normalized = model.trim().toLowerCase();
  if (GEMINI_MODEL_RATES[normalized]) return GEMINI_MODEL_RATES[normalized];
  const prefix = Object.keys(GEMINI_MODEL_RATES).find((key) => normalized.startsWith(key));
  return prefix ? GEMINI_MODEL_RATES[prefix] : null;
}

export function calculateAiCostUsd(
  model: string,
  usage?: GeminiUsageMetadata
): {
  promptTokens: number;
  outputTokens: number;
  thoughtsTokens: number;
  cachedTokens: number;
  usageMissing: boolean;
  costUsd: number | null;
} {
  if (
    !usage ||
    typeof usage.promptTokenCount !== 'number' ||
    typeof usage.candidatesTokenCount !== 'number'
  ) {
    return {
      promptTokens: 0,
      outputTokens: 0,
      thoughtsTokens: 0,
      cachedTokens: 0,
      usageMissing: true,
      costUsd: null
    };
  }
  const promptTokens = Math.max(0, usage.promptTokenCount);
  const candidatesTokens = Math.max(0, usage.candidatesTokenCount);
  const thoughtsTokens = Math.max(0, usage.thoughtsTokenCount ?? 0);
  const cachedTokens = Math.min(promptTokens, Math.max(0, usage.cachedContentTokenCount ?? 0));
  const uncachedPrompt = Math.max(0, promptTokens - cachedTokens);
  const totalOutput = candidatesTokens + thoughtsTokens;
  const rate = resolveModelRate(model);
  const costUsd = rate
    ? Math.round(
        ((uncachedPrompt * rate.inputPer1M +
          cachedTokens * rate.cachedInputPer1M +
          totalOutput * rate.outputPer1M) /
          1_000_000) *
          1_000_000_000
      ) / 1_000_000_000
    : null;

  return {
    promptTokens,
    outputTokens: candidatesTokens,
    thoughtsTokens,
    cachedTokens,
    usageMissing: false,
    costUsd
  };
}

function percentile(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return sorted[idx];
}

export function summarizeAiUsage(
  events: AiUsageEvent[],
  allowedUsers: AllowedUserRecord[],
  windowDays = 30
): AiUsageSummary {
  const trialUsers = new Set(
    allowedUsers
      .filter((u) => u.source === 'trial' && u.telegramId)
      .map((u) => u.telegramId!)
  );

  let totalCostUsd = 0;
  let cacheHits = 0;
  let missingUsageCount = 0;
  let totalLatencyMs = 0;

  const byFeature: Record<string, { calls: number; cacheHits: number; costUsd: number }> = {};
  const byModel: Record<string, { calls: number; costUsd: number }> = {};
  const byChannel: Record<string, { calls: number; costUsd: number }> = {};
  const costByUser = new Map<string, number>();
  const trialCostByUser = new Map<string, number>();
  const paidCostByUser = new Map<string, number>();

  for (const ev of events) {
    const cost = ev.costUsd ?? 0;
    totalCostUsd += cost;
    if (ev.cacheHit) cacheHits += 1;
    if (ev.usageMissing && !ev.cacheHit) missingUsageCount += 1;
    totalLatencyMs += ev.latencyMs;

    const f = (byFeature[ev.feature] ??= { calls: 0, cacheHits: 0, costUsd: 0 });
    f.calls += 1;
    if (ev.cacheHit) f.cacheHits += 1;
    f.costUsd += cost;

    const m = (byModel[ev.model] ??= { calls: 0, costUsd: 0 });
    m.calls += 1;
    m.costUsd += cost;

    const c = (byChannel[ev.channel] ??= { calls: 0, costUsd: 0 });
    c.calls += 1;
    c.costUsd += cost;

    if (ev.userId && ev.userId !== 'system' && ev.userId !== 'benchmark') {
      costByUser.set(ev.userId, (costByUser.get(ev.userId) ?? 0) + cost);
      const tier = ev.entitlement && ev.entitlement !== 'unknown'
        ? ev.entitlement
        : trialUsers.has(ev.userId)
          ? 'trial'
          : 'paid';
      if (tier === 'trial') {
        trialCostByUser.set(ev.userId, (trialCostByUser.get(ev.userId) ?? 0) + cost);
      } else if (tier === 'paid') {
        paidCostByUser.set(ev.userId, (paidCostByUser.get(ev.userId) ?? 0) + cost);
      }
    }
  }

  const userCosts = [...costByUser.values()].sort((a, b) => a - b);
  const trialCosts = [...trialCostByUser.values()].sort((a, b) => a - b);
  const paidCosts = [...paidCostByUser.values()].sort((a, b) => a - b);

  const roundUsd = (n: number) => Math.round(n * 1_000_000) / 1_000_000;
  const roundEntry = <T extends { costUsd: number }>(obj: Record<string, T>) =>
    Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, { ...v, costUsd: roundUsd(v.costUsd) }]));

  const medianUserCostUsd = percentile(userCosts, 0.5);
  const p90UserCostUsd = percentile(userCosts, 0.9);
  const p99UserCostUsd = percentile(userCosts, 0.99);
  const medianTrialCostUsd = percentile(trialCosts, 0.5);
  const p90TrialCostUsd = percentile(trialCosts, 0.9);
  const medianPaidCostUsd = percentile(paidCosts, 0.5);
  const p90PaidCostUsd = percentile(paidCosts, 0.9);

  return {
    windowDays,
    totalCalls: events.length,
    cacheHits,
    missingUsageCount,
    totalCostUsd: roundUsd(totalCostUsd),
    totalCostIdr: Math.round(totalCostUsd * USD_TO_IDR_APPROX),
    avgLatencyMs: events.length ? Math.round(totalLatencyMs / events.length) : 0,
    activeUsersWithAi: userCosts.length,
    medianUserCostUsd: medianUserCostUsd === null ? null : roundUsd(medianUserCostUsd),
    p90UserCostUsd: p90UserCostUsd === null ? null : roundUsd(p90UserCostUsd),
    p99UserCostUsd: p99UserCostUsd === null ? null : roundUsd(p99UserCostUsd),
    medianUserCostIdr: medianUserCostUsd === null ? null : Math.round(medianUserCostUsd * USD_TO_IDR_APPROX),
    p90UserCostIdr: p90UserCostUsd === null ? null : Math.round(p90UserCostUsd * USD_TO_IDR_APPROX),
    p99UserCostIdr: p99UserCostUsd === null ? null : Math.round(p99UserCostUsd * USD_TO_IDR_APPROX),
    medianTrialCostUsd: medianTrialCostUsd === null ? null : roundUsd(medianTrialCostUsd),
    p90TrialCostUsd: p90TrialCostUsd === null ? null : roundUsd(p90TrialCostUsd),
    medianPaidCostUsd: medianPaidCostUsd === null ? null : roundUsd(medianPaidCostUsd),
    p90PaidCostUsd: p90PaidCostUsd === null ? null : roundUsd(p90PaidCostUsd),
    byFeature: roundEntry(byFeature),
    byModel: roundEntry(byModel),
    byChannel: roundEntry(byChannel)
  };
}
