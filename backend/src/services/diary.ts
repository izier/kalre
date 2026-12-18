import type { DiaryDay, FoodLog, RepeatMealRequest, SavedMeal } from '../types/domain.js';
import { DEFAULT_DAILY_TARGETS, shiftDateKey } from './nutrition.js';
import { itemsWithPortionStatus } from './foodComponents.js';

export function diaryDay(
  dateKey: string,
  days: DiaryDay[],
  logs: FoodLog[] = [],
  targetCalories = DEFAULT_DAILY_TARGETS.calories
): DiaryDay {
  const day = days.find((entry) => entry.dateKey === dateKey);
  const confirmed = logs.filter((log) => log.dateKey === dateKey && log.status === 'confirmed');
  if (!day) {
    const totalCalories = confirmed.reduce((sum, log) => sum + log.totals.calories, 0);
    const complete = confirmed.length >= 2 || (targetCalories > 0 && totalCalories >= 0.6 * targetCalories);
    return { dateKey, status: complete ? 'complete' : 'unsure', skipped: [] };
  }
  const recorded = new Set(confirmed.map((log) => log.mealType));
  return { ...day, skipped: day.skipped.filter((slot) => !recorded.has(slot)) };
}

export function reviewCoverage(
  days: DiaryDay[],
  start: string,
  end: string,
  logs: FoodLog[],
  targetCalories = DEFAULT_DAILY_TARGETS.calories
) {
  const coverage = { complete: 0, partial: 0, unsure: 0, skipped: 0 };
  for (let date = start, i = 0; date <= end && i < 7; date = shiftDateKey(date, 1), i++) {
    const day = diaryDay(date, days, logs, targetCalories);
    coverage[day.status]++;
    coverage.skipped += day.skipped.length;
  }
  return { coverage };
}

export function mealSnapshot(source: FoodLog | SavedMeal) {
  return {
    items: 'multiplier' in source ? itemsWithPortionStatus(source) : source.items, totals: source.totals,
    ...(source.nutritionOverride && { nutritionOverride: source.nutritionOverride })
  };
}

export function repeatedLog(userId: string, request: RepeatMealRequest, source: FoodLog | SavedMeal): FoodLog {
  return {
    id: `repeat-${request.requestId}`, telegramId: userId, dateKey: request.dateKey,
    loggedAt: new Date().toISOString(), source: 'webapp', rawInput: '', status: 'confirmed', multiplier: 1, repeated: true,
    mealType: request.mealType ?? source.mealType, ...mealSnapshot(source)
  };
}
