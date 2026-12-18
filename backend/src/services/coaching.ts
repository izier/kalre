import type { KalreRepository } from '../db/repository.js';
import { t } from '../i18n/index.js';
import { EvidenceInputError } from './evidence.js';
import type { GeminiService } from './gemini.js';
import { diaryDay } from './diary.js';
import { GoalTargetConflictError, goalTargetConflict } from './goalTarget.js';
import type {
  DailyTargets, DiaryDay, FoodLog, Gender, GoalType, IntakeProgress, MacroTotals, TargetSuggestion, UserProfile, WeightLog, WeightTrend
} from '../types/domain.js';
import {
  boundGainCalories, calculateProfileTargets, DEFAULT_DAILY_TARGETS, DEFAULT_QUICK_TARGETS, DEFAULT_TIMEZONE, effectiveGoal, getLocalDateKey,
  hasCoachingProfile, hasFullEerProfile, roundMacro, shiftDateKey, sumMacros, targetsForCalories
} from './nutrition.js';

export function intakeProgress(totals: MacroTotals, targets = DEFAULT_DAILY_TARGETS): IntakeProgress {
  return {
    caloriesEaten: totals.calories,
    caloriesTarget: targets.calories,
    caloriesRemaining: targets.calories - totals.calories,
    proteinEatenG: totals.proteinG,
    proteinTargetG: targets.proteinG,
    proteinRemainingG: Math.max(0, roundMacro(targets.proteinG - totals.proteinG))
  };
}

export async function dailyIntakeProgress(repo: KalreRepository, user: UserProfile): Promise<IntakeProgress> {
  const today = getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE);
  const logs = await repo.listFoodLogsByDateRange(user.telegramId, today, today, true);
  return intakeProgress(sumMacros(logs), user.targets);
}

export async function suggestDailyMeal(repo: KalreRepository, gemini: GeminiService, user: UserProfile, kind: 'meal' | 'snack') {
  const today = getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE);
  const [logs, days] = await Promise.all([
    repo.listFoodLogsByDateRange(user.telegramId, today, today, true),
    repo.listDiaryDays(user.telegramId, today, today)
  ]);
  const basedOnPartialDiary = diaryDay(today, days).status !== 'complete';
  const progress = intakeProgress(sumMacros(logs), user.targets);
  if (progress.caloriesRemaining < 1) return { status: 'target_met' as const, proteinRemainingG: progress.proteinRemainingG, basedOnPartialDiary };
  const meal = await gemini.suggestMeal(user, progress.caloriesRemaining, progress.proteinRemainingG, kind);
  if (meal) {
    const latest = await repo.getUser(user.telegramId);
    if (!latest || (latest.dietaryPreferences ?? '') !== (user.dietaryPreferences ?? '')) {
      throw new EvidenceInputError(t(user.language, 'mealPlanPreferencesChanged'));
    }
  }
  return meal ? { status: 'suggested' as const, meal, basedOnPartialDiary } : { status: 'no_suggestion' as const, basedOnPartialDiary };
}

function weeklyWeightAverage(weights: WeightLog[], end: string): number | null {
  const start = shiftDateKey(end, -6);
  const week = weights.filter((weight) => weight.dateKey >= start && weight.dateKey <= end);
  return week.length >= 3 ? week.reduce((sum, weight) => sum + weight.weightKg, 0) / week.length : null;
}

export function weightTrend(weights: WeightLog[], today: string): WeightTrend {
  const average = weeklyWeightAverage(weights, today);
  const previous = weeklyWeightAverage(weights, shiftDateKey(today, -7));
  return {
    averageKg: average === null ? null : roundMacro(average),
    weeklyChangeKg: average === null || previous === null ? null : roundMacro(average - previous)
  };
}

function boundLoseCalories(tdee: number, gender: Gender, calories: number): number {
  const floor = gender === 'male' ? 1500 : 1200;
  return Math.max(floor, Math.min(Math.max(floor, tdee), calories));
}

export function targetSuggestion(
  user: UserProfile, weights: WeightLog[], logs: FoodLog[], today: string, diary: DiaryDay[] = []
): TargetSuggestion | null {
  const target = user.targets;
  if (!hasFullEerProfile(user) || !target) return null;
  const goal = effectiveGoal(user.weightKg, user.heightCm, user.goal, user.targetWeightKg);
  if (goal !== 'gain' && goal !== 'lose') return null;
  if (user.targetReviewDismissedUntil && today < user.targetReviewDismissedUntil) return null;

  const start = shiftDateKey(today, -14);
  const updatedDate = user.targetUpdatedAt && getLocalDateKey(new Date(user.targetUpdatedAt), user.timezone || DEFAULT_TIMEZONE);
  if (updatedDate && updatedDate >= start) return null;

  const recentStart = shiftDateKey(today, -7);
  const complete = new Set<string>();
  for (let i = 0; i < 7; i++) {
    const dateKey = shiftDateKey(recentStart, i);
    if (diaryDay(dateKey, diary, logs, target.calories).status === 'complete') {
      complete.add(dateKey);
    }
  }
  const caloriesByDay = new Map<string, number>();
  for (const log of logs) {
    if (log.status !== 'confirmed' || !complete.has(log.dateKey) || log.dateKey < recentStart || log.dateKey >= today) continue;
    caloriesByDay.set(log.dateKey, (caloriesByDay.get(log.dateKey) ?? 0) + log.totals.calories);
  }
  if (caloriesByDay.size < 5) return null;
  const averageIntake = [...caloriesByDay.values()].reduce((sum, value) => sum + value, 0) / caloriesByDay.size;
  if (Math.abs(averageIntake - target.calories) > 100) return null;

  const currentWeight = weeklyWeightAverage(weights, shiftDateKey(today, -1));
  const previousWeight = weeklyWeightAverage(weights, shiftDateKey(today, -8));
  if (currentWeight === null || previousWeight === null) return null;
  const change = currentWeight - previousWeight;
  const weeklyRate = change / previousWeight;
  const adjustment = goal === 'gain'
    ? (weeklyRate < 0.0025 ? 100 : weeklyRate > 0.005 ? -100 : 0)
    : (weeklyRate > -0.0025 ? -100 : weeklyRate < -0.01 ? 100 : 0);
  const proposed = goal === 'gain'
    ? boundGainCalories(target.tdee, target.calories + adjustment)
    : boundLoseCalories(target.tdee, user.gender, target.calories + adjustment);
  if (!adjustment || Math.sign(proposed - target.calories) !== Math.sign(adjustment)) return null;
  return { currentCalories: target.calories, proposedCalories: proposed, weeklyChangeKg: roundMacro(change) };
}

export async function currentTargetSuggestion(repo: KalreRepository, user: UserProfile): Promise<TargetSuggestion | null> {
  if ((user.goal !== 'gain' && user.goal !== 'lose') || !user.targets) return null;
  const today = getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE);
  const [weights, logs, diary] = await Promise.all([
    repo.listWeightLogs(user.telegramId, 30),
    repo.listFoodLogsByDateRange(user.telegramId, shiftDateKey(today, -7), shiftDateKey(today, -1), true),
    repo.listDiaryDays(user.telegramId, shiftDateKey(today, -7), shiftDateKey(today, -1))
  ]);
  return targetSuggestion(user, weights, logs, today, diary);
}

export async function getCurrentCoachingProfile(repo: KalreRepository, user: UserProfile): Promise<UserProfile | null> {
  if (!hasCoachingProfile(user)) return null;
  if (!hasFullEerProfile(user)) {
    if (user.targets?.method === 'starter-2000') return user;
    const starterTargets = user.goal ? calculateProfileTargets(user, user.goal) : { ...DEFAULT_QUICK_TARGETS };
    const changes = { targets: starterTargets, targetUpdatedAt: new Date().toISOString() };
    await repo.updateNutritionPlan(user, changes);
    return { ...user, ...changes };
  }
  const reached = effectiveGoal(user.weightKg, user.heightCm, user.goal, user.targetWeightKg) === 'maintain';
  if (user.targets?.method === 'eer-2023' && (!reached || user.targets.calories === user.targets.tdee)) return user;
  const changes = { targets: calculateProfileTargets(user, user.goal), targetUpdatedAt: new Date().toISOString() };
  if (await repo.updateNutritionPlan(user, changes)) return { ...user, ...changes };
  const current = await repo.getUser(user.telegramId);
  return current?.onboardingStep === 'done' && hasCoachingProfile(current) && current.targets?.method === 'eer-2023' ? current : null;
}

export async function saveGoal(
  repo: KalreRepository,
  user: UserProfile,
  goal: GoalType,
  weight?: number | null,
  pace?: import('../types/domain.js').GoalPace
): Promise<DailyTargets | null> {
  const targetWeightKg = weight !== undefined ? weight : goal === user.goal ? user.targetWeightKg : null;
  // A later weigh-in can reach or pass an existing goal without changing the user's intent.
  if ((goal !== user.goal || targetWeightKg !== user.targetWeightKg) && goalTargetConflict(goal, targetWeightKg, user.weightKg)) {
    throw new GoalTargetConflictError(goal, user.language);
  }
  const goalPace = goal === 'maintain' ? undefined : (pace ?? user.goalPace);
  if (goal === user.goal && targetWeightKg === user.targetWeightKg && goalPace === user.goalPace && user.targets) {
    return user.targets;
  }
  const targets = calculateProfileTargets(user, goal, targetWeightKg, goalPace);
  const changes = {
    goal,
    targets,
    targetUpdatedAt: new Date().toISOString(),
    ...(targetWeightKg !== undefined && { targetWeightKg }),
    ...(goalPace !== undefined && { goalPace })
  };
  return await repo.updateNutritionPlan(user, changes) ? targets : null;
}

type ExpectedSuggestion = Pick<TargetSuggestion, 'currentCalories' | 'proposedCalories'>;

function matchesSuggestion(suggestion: TargetSuggestion | null, expected: ExpectedSuggestion): boolean {
  return suggestion?.currentCalories === expected.currentCalories && suggestion.proposedCalories === expected.proposedCalories;
}

export async function keepTarget(repo: KalreRepository, user: UserProfile, expected: ExpectedSuggestion): Promise<boolean> {
  if (!matchesSuggestion(await currentTargetSuggestion(repo, user), expected)) return false;
  const today = getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE);
  return repo.updateNutritionPlan(user, { targetReviewDismissedUntil: shiftDateKey(today, 7) });
}

export async function applyTargetSuggestion(
  repo: KalreRepository, user: UserProfile, expected: ExpectedSuggestion
): Promise<DailyTargets | null> {
  if (!user.targets || !matchesSuggestion(await currentTargetSuggestion(repo, user), expected)) return null;

  const { bmr, tdee } = user.targets;
  const targets = targetsForCalories(bmr, tdee, user.weightKg ?? 70, expected.proposedCalories, user.goal ?? 'gain');
  return await repo.updateNutritionPlan(user, { targets, targetUpdatedAt: new Date().toISOString() }) ? targets : null;
}

export async function recordWeighIn(repo: KalreRepository, user: UserProfile, weightKg: number, note?: string) {
  const now = new Date();
  const today = getLocalDateKey(now, user.timezone || DEFAULT_TIMEZONE);
  return repo.recordUserWeight(user.telegramId, {
    dateKey: today, weightKg: roundMacro(weightKg), note, loggedAt: now.toISOString()
  });
}
