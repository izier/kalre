import { createHash } from 'node:crypto';
import type { KalreRepository } from '../db/repository.js';
import type { FoodItem, FoodLog, SavedMeal, UserProfile } from '../types/domain.js';
import { defaultPersonalCoaching, type CoachingDecision, type CoachingOverview } from '../types/personalCoaching.js';
import { DEFAULT_TIMEZONE, getLocalDateParts, shiftDateKey } from './nutrition.js';
import { mealSnapshot, reviewCoverage } from './diary.js';

function foodKey(items: FoodItem[]): string {
  const components = items.map((item) => JSON.stringify([
    item.name.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' '),
    item.portion.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')
  ])).sort();
  return createHash('sha256').update(JSON.stringify(components)).digest('hex');
}

function lunchPattern(logs: FoodLog[], saved: SavedMeal[]) {
  const savedKeys = new Set(saved.map((meal) => foodKey(meal.items)));
  const lunches = new Map<string, { log: FoodLog; dates: Set<string> }>();
  for (const log of logs) {
    if (log.mealType !== 'lunch' || !log.items.length) continue;
    const key = foodKey(log.items);
    if (savedKeys.has(key)) continue;
    const group = lunches.get(key) ?? { log, dates: new Set<string>() };
    group.dates.add(log.dateKey);
    if (log.dateKey > group.log.dateKey) group.log = log;
    lunches.set(key, group);
  }
  return [...lunches.entries()]
    .filter(([, group]) => group.dates.size >= 3)
    .sort(([keyA, a], [keyB, b]) => b.dates.size - a.dates.size || keyA.localeCompare(keyB))[0];
}

function safeLocalDateParts(now: Date, timezone?: string) {
  const tz = timezone?.trim() || DEFAULT_TIMEZONE;
  try {
    return getLocalDateParts(now, tz);
  } catch {
    return getLocalDateParts(now, DEFAULT_TIMEZONE);
  }
}

export function coachingWeek(user: UserProfile, now: Date) {
  const local = safeLocalDateParts(now, user.timezone);
  return { today: local.dateKey, weekStart: shiftDateKey(local.dateKey, -((local.dayOfWeek + 6) % 7)) };
}

function currentAction(logs: FoodLog[], saved: SavedMeal[]) {
  const match = lunchPattern(logs, saved);
  if (!match) return { action: { kind: 'log-meal' as const } };
  const [lunchKey, { log, dates }] = match;
  const label = log.items.map((item) => item.name).join(' + ').slice(0, 100);
  return {
    action: { kind: 'save-lunch' as const, logId: log.id, label }, lunchKey,
    repeatLunch: { label, days: dates.size }
  };
}

export async function decideCoachingAction(
  repo: KalreRepository, user: UserProfile, state: CoachingDecision['state'], expected: string, now = new Date()
) {
  const { today, weekStart } = coachingWeek(user, now);
  const [logs, saved] = await Promise.all([
    repo.listFoodLogsByDateRange(user.telegramId, shiftDateKey(today, -6), today, true),
    repo.listSavedMeals(user.telegramId)
  ]);
  const { action, lunchKey } = currentAction(logs, saved);
  return repo.updateCoaching(user.telegramId, (current) => {
    if (coachingWeek(current, now).weekStart !== weekStart || current.timezone !== user.timezone) return null;
    const coaching = current.personalCoaching ?? defaultPersonalCoaching();
    const existing = coaching.decisions.find((decision) => decision.weekStart === weekStart);
    const offered = existing?.action ?? action;
    if ((offered.kind === 'save-lunch' ? offered.logId : offered.kind) !== expected) return null;
    if (existing?.state === state) return {};
    if (existing?.state === 'skipped') return null;
    const decision = existing ? { ...existing, state } : {
      weekStart, decidedAt: now.toISOString(), dateKey: today, state, action, ...(lunchKey && { lunchKey })
    };
    return { personalCoaching: {
      ...coaching, decisions: [decision, ...coaching.decisions.filter((item) => item.weekStart !== weekStart)].slice(0, 12)
    } };
  });
}

export async function saveCoachingLunch(repo: KalreRepository, user: UserProfile, now = new Date()) {
  const { weekStart } = coachingWeek(user, now);
  const current = await repo.getUser(user.telegramId);
  const decision = current?.personalCoaching?.decisions.find((item) => item.weekStart === weekStart);
  if (decision?.state !== 'accepted' || decision.action.kind !== 'save-lunch') return null;
  const id = `coach-${weekStart}`;
  const existing = await repo.getSavedMeal(user.telegramId, id);
  if (existing) return existing;
  const log = await repo.getFoodLog(user.telegramId, decision.action.logId);
  if (log?.status !== 'confirmed' || log.mealType !== 'lunch' || foodKey(log.items) !== decision.lunchKey) return null;
  const same = (await repo.listSavedMeals(user.telegramId)).find((meal) => foodKey(meal.items) === decision.lunchKey);
  if (same) return same;
  return (await repo.putSavedMeal(user.telegramId, {
    id, name: decision.action.label, vendor: '', mealType: 'lunch', ...mealSnapshot(log),
    updatedAt: now.toISOString()
  })) ?? await repo.getSavedMeal(user.telegramId, id);
}

export async function coachingOverview(repo: KalreRepository, user: UserProfile, now = new Date()): Promise<CoachingOverview> {
  const { today, weekStart } = coachingWeek(user, now);
  const coaching = user.personalCoaching ?? defaultPersonalCoaching();
  const monthStart = `${today.slice(0, 7)}-01`;
  const monthEnd = shiftDateKey(monthStart, -1);
  const lastMonthStart = `${monthEnd.slice(0, 7)}-01`;
  const [logs, days, saved] = await Promise.all([
    repo.listFoodLogsByDateRange(user.telegramId, shiftDateKey(today, -62), today, true),
    repo.listDiaryDays(user.telegramId, lastMonthStart, today),
    repo.listSavedMeals(user.telegramId)
  ]);
  const { action, repeatLunch } = currentAction(logs.filter((log) => log.dateKey >= shiftDateKey(today, -6)), saved);
  const dates = new Set(logs.map((log) => log.dateKey));
  const countFrom = (start: string) => [...dates].filter((date) => date >= start).length;
  const currentDecision = coaching.decisions.find((item) => item.weekStart === weekStart);
  const previous = coaching.decisions.find((item) =>
    item.state === 'accepted' && item.weekStart < weekStart && item.weekStart >= shiftDateKey(weekStart, -28)
  );
  const followedThrough = previous && (previous.action.kind === 'save-lunch'
    ? saved.some((meal) => meal.updatedAt >= previous.decidedAt && foodKey(meal.items) === previous.lunchKey)
    : logs.some((log) => log.dateKey >= previous.dateKey && log.loggedAt >= previous.decidedAt));
  const lastBeforeToday = [...dates].filter((date) => date < today).sort().at(-1);
  const monthlyDays = countFrom(monthStart);
  const challengeStart = coaching.challengeStarted && (coaching.challengeStarted > weekStart ? coaching.challengeStarted : weekStart);
  const { coverage } = reviewCoverage(days, shiftDateKey(today, -6), today, logs, user.targets?.calories);
  return {
    reviewCoverage: coverage,
    currentWeek: {
      start: weekStart, end: shiftDateKey(weekStart, 6), through: today, loggedDays: countFrom(weekStart), action, repeatLunch,
      reviewedDay: !!challengeStart && days.some((day) => day.dateKey >= challengeStart && day.status !== 'unsure'),
      decision: currentDecision && {
        state: currentDecision.state, action: currentDecision.action,
        recorded: currentDecision.action.kind === 'save-lunch' &&
          saved.some((meal) => foodKey(meal.items) === currentDecision.lunchKey)
      }
    },
    returning: !!lastBeforeToday && lastBeforeToday <= shiftDateKey(today, -7),
    followUp: previous && { kind: previous.action.kind, recorded: !!followedThrough },
    currentMonth: { start: monthStart, through: today, loggedDays: monthlyDays,
      milestone: [25, 10, 5, 1].find((value) => monthlyDays >= value) ?? null },
    lastMonth: {
      start: lastMonthStart, end: monthEnd,
      loggedDays: [...dates].filter((date) => date >= lastMonthStart && date <= monthEnd).length,
      reviewedDays: days.filter((day) => day.dateKey <= monthEnd && day.status !== 'unsure').length
    }
  };
}
