import { createHmac, timingSafeEqual } from 'node:crypto';
import type { BudgetStatus } from './mealDecisions.js';
import type { FoodLog, MealPlan, MealPlanDay, MealPlanItem, MealType, PlanDaySelection, UserProfile } from '../types/domain.js';
import { getLocalDateKey } from './nutrition.js';

export function activePlanDay(plan: MealPlan, today: string, timezone: string): number {
  const start = plan.startDateKey ?? getLocalDateKey(new Date(plan.createdAt), timezone);
  const index = (Date.parse(today) - Date.parse(start)) / 86_400_000;
  return Number.isInteger(index) && index >= 0 && index < plan.days.length ? index : -1;
}

export function mealRevision(day: MealPlanDay, itemIndex: number): number {
  return day.meals[itemIndex]?.revision ?? day.revision ?? 0;
}

export interface MealDayGuard {
  dateKey: string;
  slots: MealType[];
  user: UserProfile;
}

export function guardMealDay(guard: MealDayGuard, user: UserProfile | undefined, logs: FoodLog[]) {
  return Boolean(user && user.onboardingStep === 'done' && user.timezone === guard.user.timezone &&
    getLocalDateKey(new Date(), user.timezone) === guard.dateKey &&
    user.dietaryPreferences === guard.user.dietaryPreferences && user.mealRegion === guard.user.mealRegion &&
    user.goal === guard.user.goal && user.targets?.calories === guard.user.targets?.calories &&
    user.targetUpdatedAt === guard.user.targetUpdatedAt && user.diaryRevision === guard.user.diaryRevision &&
    !logs.some((log) => log.status === 'confirmed' && guard.slots.includes(log.mealType)));
}

export interface MealPlanPreview {
  userId: string;
  dateKey: string;
  selection: PlanDaySelection;
  meals: { itemIndex: number; meal: MealPlanItem }[];
  preferences: string;
  region: string | null;
  targetCalories: number | null;
  expiresAt: number;
}

function signature(payload: string, key: string) {
  return createHmac('sha256', key).update('kalre-meal-adaptation-v1.').update(payload).digest();
}

export function signMealPreview(preview: MealPlanPreview, key: string) {
  const payload = Buffer.from(JSON.stringify(preview)).toString('base64url');
  return payload + '.' + signature(payload, key).toString('base64url');
}

export function readMealPreview(token: string, key: string): MealPlanPreview | null {
  const [payload, tag, extra] = token.split('.');
  if (!payload || !tag || extra !== undefined || !/^[\w-]+$/.test(payload) || !/^[\w-]{43}$/.test(tag)) return null;
  const mac = Buffer.from(tag, 'base64url');
  if (!timingSafeEqual(mac, signature(payload, key))) return null;
  const preview = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as MealPlanPreview;
  return preview.expiresAt > Date.now() ? preview : null;
}

export function quoteFitsBudget(prices: (number | null)[], budget: BudgetStatus): boolean {
  const { meal, day, week, month } = budget.remaining;
  const limits = [day, week, month].filter((limit): limit is number => limit !== null);
  if (meal === null && !limits.length) return true;
  if (prices.some((price) => price === null || (meal !== null && price > meal))) return false;
  const total = prices.reduce<number>((sum, price) => sum + (price ?? 0), 0);
  return limits.every((limit) => total <= limit);
}

export function withMealReplacements(day: MealPlanDay, replacement: MealPlanPreview['meals'], dateKey: string, undo = false): MealPlanDay {
  const { adaptation: _old, ...base } = day;
  const changes = new Map(replacement.map(({ itemIndex, meal }) => [itemIndex, meal]));
  const meals = day.meals.map((meal, index) => {
    const next = changes.get(index);
    return next ? { ...next, revision: (day.revision ?? 0) + 1 } : { ...meal, revision: mealRevision(day, index) };
  });
  return {
    ...base, meals, totalCalories: Math.round(meals.reduce((sum, item) => sum + item.calories, 0)),
    ...(!undo && { adaptation: { dateKey, previous: replacement.map(({ itemIndex }) => ({ itemIndex, meal: day.meals[itemIndex] })) } })
  };
}
