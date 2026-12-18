import { randomUUID } from 'node:crypto';
import type { KalreRepository } from '../db/repository.js';
import type { AiQuotaRecord, AllowedUserRecord, MealPlan, UserProfile } from '../types/domain.js';
import { finishAiCheck, reserveAiCheck } from './aiQuota.js';

export interface MealPlanGenerationState {
  user: UserProfile | null;
  quota: AiQuotaRecord | null;
  plan: MealPlan | null;
}

export interface MealPlanGenerationChange<T> {
  value: T;
  quota?: AiQuotaRecord;
  plan?: MealPlan;
}

export class MealPlanGenerationError extends Error {
  constructor(readonly reason: 'processing' | 'conflict' | 'profile_changed') { super(reason); }
}

export async function generateMealPlanOnce(params: {
  repo: KalreRepository;
  user: UserProfile;
  requestId: string;
  period: MealPlan['period'];
  isAdmin: boolean;
  accessRecord?: AllowedUserRecord | null;
  matchesProfile: (current: UserProfile | null) => boolean;
  validate?: () => void;
  build: (onModelInvoke: () => void) => Promise<Omit<MealPlan, 'id'>>;
}): Promise<{ plan: MealPlan; created: boolean }> {
  const { repo, user, period, build, matchesProfile } = params;
  const owner = user.telegramId;
  const key = `generation-${params.requestId}`;
  const attempt = randomUUID();
  const replay = await repo.transactMealPlanGeneration(owner, key, ({ user: current, quota, plan }) => {
    if (plan) {
      if (plan.period !== period) throw new MealPlanGenerationError('conflict');
      return { value: plan };
    }
    if (!matchesProfile(current)) throw new MealPlanGenerationError('profile_changed');
    const now = new Date();
    const pending = quota?.reservations?.[key];
    if (pending && pending.expiresAt > now.getTime()) {
      throw new MealPlanGenerationError(pending.purpose === period ? 'processing' : 'conflict');
    }
    params.validate?.();
    return { value: null, quota: reserveAiCheck(quota, {
      feature: 'meal_plan', userId: owner, language: user.language, isAdmin: params.isAdmin, accessRecord: params.accessRecord, timezone: user.timezone
    }, key, attempt, now, period) };
  });
  if (replay) return { plan: replay, created: false };

  let invoked = false;
  try {
    const generated = await build(() => { invoked = true; });
    if (!generated.days.length || generated.days.some((day) => !day.meals.length)) throw new Error('Empty generated meal plan');
    const plan: MealPlan = { ...generated, id: key };
    return await repo.transactMealPlanGeneration(owner, key, ({ user: current, quota }) => {
      if (!matchesProfile(current)) throw new MealPlanGenerationError('profile_changed');
      const settled = finishAiCheck(quota, owner, key, attempt, new Date(), true, user.timezone);
      if (!settled) throw new MealPlanGenerationError('processing');
      return { value: { plan, created: true }, plan, quota: settled };
    });
  } catch (error) {
    // If the commit completed but its acknowledgement was lost, the saved plan still serves as the receipt.
    await repo.consumeAiQuota(owner, (existing) => finishAiCheck(existing, owner, key, attempt, new Date(), invoked, user.timezone))
      .catch((releaseError) => console.warn('[Kalre] AI reservation release failed:', releaseError instanceof Error ? releaseError.name : 'Unknown'));
    throw error;
  }
}
