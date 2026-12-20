import type { KalreRepository } from '../db/repository.js';
import type { FoodLog, Language, UserProfile } from '../types/domain.js';
import { intakeProgress } from './coaching.js';
import { diaryDay } from './diary.js';
import { EvidenceInputError } from './evidence.js';
import type { FoodEstimateResult } from './gemini.js';
import { completeMealSugar, servingFit, type ServingShare } from './foodComponents.js';
import { getLocalDateParts, inferMealTypeByHour, scaleFoodLog, sumMacros } from './nutrition.js';

export type MealCheckPortion = ServingShare;

export function mealCheckPatch(log: FoodLog, portion: MealCheckPortion, now: string): Partial<FoodLog> {
  return { ...scaleFoodLog(log.items, portion), status: 'confirmed', loggedAt: now, multiplier: portion };
}

export function mealCheckInputError(language: Language) {
  return new EvidenceInputError(language === 'id'
    ? 'Kirim nama makanan dan porsinya, foto porsi, atau foto menu yang terbaca.'
    : 'Send a dish and serving size, a photo of the portion, or a readable menu photo.');
}

export function mealCheckLabel(language: Language) { return language === 'id' ? 'Bisa makan ini?' : 'Can I eat this?'; }

export class MealCheckDateError extends EvidenceInputError {
  constructor(language: Language) {
    super(language === 'id'
      ? 'Tanggal cek berbeda dari hari ini. Buka hari ini dan cek ulang hidangannya.'
      : 'This check is for a different day. Open today and check the meal again.');
  }
}

export function mealCheckDate(user: Pick<UserProfile, 'timezone' | 'language'>, expected?: string, now = new Date()) {
  const parts = getLocalDateParts(now, user.timezone);
  if (expected !== undefined && expected !== parts.dateKey) throw new MealCheckDateError(user.language);
  return parts;
}

export async function prepareMealCheck(repo: KalreRepository, user: UserProfile, estimate: FoodEstimateResult,
  source: 'text' | 'photo', rawInput: string, idempotencyKey?: string, expectedDate?: string) {
  if (!estimate.items.length || !Number.isFinite(estimate.totals.calories) || estimate.totals.calories < 0) throw mealCheckInputError(user.language);
  const now = new Date();
  const { dateKey, hour } = mealCheckDate(user, expectedDate, now);
  const entry = await repo.createFoodLog(user.telegramId, {
    telegramId: user.telegramId, dateKey, loggedAt: now.toISOString(), source, rawInput,
    mealType: estimate.mealTypeSuggestion ?? inferMealTypeByHour(hour), items: estimate.items,
    totals: estimate.totals, multiplier: 1, status: 'pending', mealCheck: true,
    ...(estimate.clarification && { clarification: estimate.clarification }),
    ...(estimate.aiNote && { aiNote: estimate.aiNote })
  }, idempotencyKey);
  return describeMealCheck(repo, user, entry);
}

export async function describeMealCheck(repo: KalreRepository, user: UserProfile, entry: FoodLog) {
  const { dateKey } = entry;
  const [logs, days] = await Promise.all([
    repo.listFoodLogsByDateRange(user.telegramId, dateKey, dateKey, true),
    repo.listDiaryDays(user.telegramId, dateKey, dateKey)
  ]);
  const progress = intakeProgress(sumMacros(logs), user.targets);
  const center = entry.totals.calories;
  const expected = entry.totals.proteinG;
  const sugarG = completeMealSugar(entry.items);
  const half = scaleFoodLog(entry.items, .5).totals;
  return { kind: 'meal' as const, id: entry.id, dateKey, revision: entry.revision ?? 0, items: entry.items, calories: center, proteinG: expected,
    carbsG: entry.totals.carbsG, fatG: entry.totals.fatG, fiberG: entry.totals.fiberG,
    ...(sugarG !== null ? { sugarG } : {}),
    ...servingFit(entry.items, entry.totals, progress.caloriesRemaining, progress.proteinRemainingG), half,
    basedOnPartialDiary: diaryDay(dateKey, days, logs, user.targets?.calories).status !== 'complete',
    clarification: entry.clarification, aiNote: entry.aiNote,
    loggedCount: logs.length, remainingCalories: progress.caloriesRemaining, remainingProteinG: progress.proteinRemainingG,
    checkIngredients: Boolean(user.dietaryPreferences?.trim()) };
}
