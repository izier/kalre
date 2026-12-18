import type { KalreRepository } from '../db/repository.js';
import type { UserProfile } from '../types/domain.js';
import { emptyFoodBudget, effectiveCeiling, type BudgetStatus } from './mealDecisions.js';
import { shiftDateKey } from './nutrition.js';

export async function foodBudgetStatus(repo: KalreRepository, user: UserProfile, dateKey: string): Promise<BudgetStatus> {
  const limits = user.foodBudget ?? emptyFoodBudget;
  const monthStart = dateKey.slice(0, 7) + '-01';
  const dayOfWeek = new Date(dateKey + 'T00:00:00Z').getUTCDay();
  const weekStart = shiftDateKey(dateKey, -((dayOfWeek + 6) % 7));
  const start = weekStart < monthStart ? weekStart : monthStart;
  const logs = await repo.listFoodLogsByDateRange(user.telegramId, start, dateKey);
  const recorded = { day: 0, week: 0, month: 0 };
  for (const log of logs) {
    const paid = log.paidIdr ?? 0;
    if (log.dateKey === dateKey) recorded.day += paid;
    if (log.dateKey >= weekStart) recorded.week += paid;
    if (log.dateKey >= monthStart) recorded.month += paid;
  }
  const remaining = { ...limits };
  for (const period of ['day', 'week', 'month'] as const) {
    const limit = limits[period];
    if (limit !== null) remaining[period] = Math.max(0, limit - recorded[period]);
  }
  return { limits, recorded, remaining, ceiling: effectiveCeiling(...Object.values(remaining)) };
}
