import type { KalreRepository } from '../db/repository.js';
import type { DailyTargets, MealType, UserProfile } from '../types/domain.js';
import { weightTrend } from './coaching.js';
import { getLocalDateKey, shiftDateKey } from './nutrition.js';

const mealShares: Record<MealType, number> = { breakfast: .25, lunch: .32, dinner: .30, snack: .13 };
const mealTypes = Object.keys(mealShares) as MealType[];

export async function recentPlanningProgress(repo: KalreRepository, user: UserProfile) {
  const today = getLocalDateKey(new Date(), user.timezone);
  const start = shiftDateKey(today, -6);
  const [meals, activities, weights] = await Promise.all([
    repo.listFoodLogsByDateRange(user.telegramId, start, today, true),
    repo.listActivityLogsByDateRange(user.telegramId, start, today, true),
    repo.listWeightLogs(user.telegramId, 30)
  ]);
  const mealTotals = { breakfast: 0, lunch: 0, dinner: 0, snack: 0 };
  const completeDates = new Map<string, Set<MealType>>();
  for (const meal of meals) {
    if (meal.dateKey === today) continue;
    const types = completeDates.get(meal.dateKey) ?? new Set<MealType>();
    types.add(meal.mealType);
    completeDates.set(meal.dateKey, types);
  }
  for (const meal of meals) {
    if (completeDates.get(meal.dateKey)?.size === mealTypes.length) mealTotals[meal.mealType] += meal.totals.calories;
  }
  const recordedCalories = Object.values(mealTotals).reduce((sum, value) => sum + value, 0);
  const shares = mealTypes.map((type) => ({
    type, fraction: recordedCalories ? .7 * mealShares[type] + .3 * mealTotals[type] / recordedCalories : mealShares[type]
  }));
  const workoutDays = new Map<string, number>();
  const intensities = { low: 0, moderate: 0, high: 0 };
  for (const activity of activities) {
    workoutDays.set(activity.dateKey, (workoutDays.get(activity.dateKey) ?? 0) + activity.durationMin);
    if (activity.intensity) intensities[activity.intensity] += 1;
  }
  const done = meals.filter(({ dateKey }) => dateKey === today);
  return {
    shares, intensities, todayFoodCalories: Math.round(done.reduce((sum, meal) => sum + meal.totals.calories, 0)),
    todayFoodCount: done.length, activeDays: workoutDays.size, todayActivityMinutes: workoutDays.get(today) ?? 0,
    typicalActiveMinutes: workoutDays.size ? Math.round([...workoutDays.values()].reduce((sum, value) => sum + value, 0) / workoutDays.size) : null,
    weeklyWeightChangeKg: weightTrend(weights, today).weeklyChangeKg
  };
}

export type PlanningProgress = Awaited<ReturnType<typeof recentPlanningProgress>>;

export function mealPortionGuidance(target: DailyTargets, progress?: PlanningProgress): string {
  const shares = progress?.shares ?? mealTypes.map((type) => ({ type, fraction: mealShares[type] }));
  return shares.map(({ type, fraction }) => `${type}: about ${Math.round(target.calories * fraction)} kcal, ` +
    `${Math.round(target.proteinG * fraction)} g protein, ${Math.round(target.carbsG * fraction)} g carbs, ${Math.round(target.fatG * fraction)} g fat`).join('; ');
}

export function mealProgressGuidance(progress?: PlanningProgress): string {
  if (!progress) return '';
  return `Latest confirmed logs: ${progress.todayFoodCount} food entries and ${progress.todayFoodCalories} kcal today, ` +
    `${progress.activeDays} active days in the last 7 days, weekly weight change ${progress.weeklyWeightChangeKg ?? 'unknown'} kg. ` +
    'This is a full-day plan. Use progress for practical meal portions and scheduling, without restricting food to make up for earlier intake or changing the daily targets.';
}
