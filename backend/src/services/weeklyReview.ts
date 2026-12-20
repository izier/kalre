import type { KalreRepository } from '../db/repository.js';
import { createHash } from 'node:crypto';
import type { ActivityLog, DiaryDay, FoodLog, UserProfile, WeeklyReview, WeeklyStats, WeightLog } from '../types/domain.js';
import { weightTrend } from './coaching.js';
import { diaryDay, reviewCoverage } from './diary.js';
import { buildWarmWeeklyCoachingFallback, type GeminiService } from './gemini.js';
import { computeWeeklyStats, DEFAULT_DAILY_TARGETS, DEFAULT_TIMEZONE, getLocalDateKey, isWeeklyReviewStale, shiftDateKey } from './nutrition.js';

const minimumCompleteDays = 5;

function safeLocalDateKey(now: Date, timezone?: string): string {
  const tz = timezone?.trim() || DEFAULT_TIMEZONE;
  try {
    return getLocalDateKey(now, tz);
  } catch {
    return getLocalDateKey(now, DEFAULT_TIMEZONE);
  }
}

function completeMealBasis(diary: DiaryDay[], logs: FoodLog[], start: string, end: string, targetCalories: number) {
  const complete = new Set<string>();
  for (let date = start; date <= end; date = shiftDateKey(date, 1)) {
    if (diaryDay(date, diary, logs, targetCalories).status === 'complete') complete.add(date);
  }
  const entries = logs.filter((log) => log.status === 'confirmed' && log.dateKey >= start && log.dateKey <= end && complete.has(log.dateKey));
  const days = new Set(entries.map((log) => log.dateKey)).size;
  const basis = createHash('sha256').update(JSON.stringify(entries.map((log) =>
    JSON.stringify([log.dateKey, log.id, log.revision ?? 0, log.totals])).sort())).digest('hex');
  return { entries, days, basis };
}

function diaryFirstReview(stats: WeeklyStats, completeDays: number, lang: UserProfile['language']) {
  const id = lang === 'id';
  const number = new Intl.NumberFormat(id ? 'id-ID' : 'en-US');
  const average = number.format(stats.avgCalories);
  const summary = stats.daysLogged === 0
    ? (id ? 'Belum ada makanan tercatat dalam 7 hari ini.' : 'No meals were logged in these 7 days.')
    : id ? `Rata-rata catatan makan ${average} kkal per hari.` : `Recorded intake averaged ${average} kcal per day with food logged.`;
  const nextWeekFocus = completeDays < minimumCompleteDays
    ? (id ? `Lengkapi catatan makan dan minum pada hari yang masih belum lengkap. Saran gizi memakai minimal ${minimumCompleteDays} hari lengkap dengan catatan makan.`
      : `Finish recording meals and drinks on incomplete days. Nutrition advice uses at least ${minimumCompleteDays} complete days with food logged.`)
    : (id ? 'Buat ulang tinjauan untuk mendapatkan saran berdasarkan catatan lengkap terbaru.'
      : 'Refresh the review for advice based on your latest complete days.');
  return { summary, highlights: [], improvements: [], nextWeekFocus, method: 'observed-v2' as const };
}

export function presentWeeklyReview(review: WeeklyReview, user: UserProfile, diary: DiaryDay[], logs: FoodLog[],
  weights: WeightLog[], activities: ActivityLog[]): WeeklyReview {
  const { weekStart, weekEnd } = review;
  const targets = user.targets ?? DEFAULT_DAILY_TARGETS;
  const { coverage } = reviewCoverage(diary, weekStart, weekEnd, logs, targets.calories);
  const complete = completeMealBasis(diary, logs, weekStart, weekEnd, targets.calories);
  const isStale = review.adviceBasis !== complete.basis || review.language !== user.language ||
    isWeeklyReviewStale(review, logs, weights, targets, activities);
  const trend = weightTrend(weights, weekEnd);
  if (!isStale && complete.days >= minimumCompleteDays) return {
    ...review, coverage, completeMealDays: complete.days, stats: { ...review.stats, weightTrend: trend }, isStale
  };
  const currentLogs = logs.filter((log) => log.dateKey >= weekStart && log.dateKey <= weekEnd);
  const currentActivities = activities.filter((entry) => entry.dateKey >= weekStart && entry.dateKey <= weekEnd);
  const stats = { ...computeWeeklyStats(currentLogs, weights, targets, weekStart, weekEnd, currentActivities), weightTrend: trend };
  const { method: summaryMethod, ...copy } = diaryFirstReview(stats, complete.days, user.language);
  return { ...review, ...copy, summaryMethod, language: user.language, stats, coverage, completeMealDays: complete.days, isStale };
}

export async function generateAndSaveWeeklyReview(
  repo: KalreRepository, user: UserProfile, now = new Date(), force = false, gemini?: GeminiService
): Promise<{ review: WeeklyReview; created: boolean }> {
  const weekEnd = safeLocalDateKey(now, user.timezone);
  const weekStart = shiftDateKey(weekEnd, -6);
  const [logs, weights, activities, existingReviews, diary] = await Promise.all([
    repo.listFoodLogsByDateRange(user.telegramId, weekStart, weekEnd, true),
    repo.listWeightLogs(user.telegramId, 30),
    repo.listActivityLogsByDateRange(user.telegramId, weekStart, weekEnd, true),
    repo.listWeeklyReviews(user.telegramId, 4),
    repo.listDiaryDays(user.telegramId, weekStart, weekEnd)
  ]);
  const targets = user.targets ?? DEFAULT_DAILY_TARGETS;
  const existing = existingReviews.find((review) => review.id === weekEnd);
  const trend = weightTrend(weights, weekEnd);
  const coverage = reviewCoverage(diary, weekStart, weekEnd, logs, targets.calories);
  const complete = completeMealBasis(diary, logs, weekStart, weekEnd, targets.calories);
  const cachedMethodOk =
    existing?.summaryMethod === 'ai-coaching-v3' ||
    existing?.summaryMethod === 'observed-v2';
  if (!force && cachedMethodOk && existing?.language === user.language && existing.adviceBasis === complete.basis &&
    !isWeeklyReviewStale(existing, logs, weights, targets, activities)) {
    return { review: { ...existing, ...coverage, completeMealDays: complete.days, stats: { ...existing.stats, weightTrend: trend } }, created: false };
  }

  const stats = { ...computeWeeklyStats(logs, weights, targets, weekStart, weekEnd, activities), weightTrend: trend };
  const adviceStats = { ...computeWeeklyStats(complete.entries, weights, targets, weekStart, weekEnd, activities), weightTrend: trend };
  const insight = complete.days < minimumCompleteDays ? diaryFirstReview(stats, complete.days, user.language) : gemini
    ? await gemini.generateWeeklyCoachingInsight({
        user,
        stats: adviceStats,
        coverage: coverage.coverage,
        recentLogs: complete.entries,
        weights,
        language: user.language
      })
    : buildWarmWeeklyCoachingFallback({
        user,
        stats: adviceStats,
        recentLogs: complete.entries,
        language: user.language
      });

  const review = await repo.saveWeeklyReview(user.telegramId, {
    id: weekEnd,
    weekStart,
    weekEnd,
    createdAt: now.toISOString(),
    stats,
    ...coverage,
    adviceBasis: complete.basis,
    completeMealDays: complete.days,
    summary: insight.summary,
    language: user.language,
    summaryMethod: insight.method,
    highlights: insight.highlights,
    improvements: insight.improvements,
    nextWeekFocus: insight.nextWeekFocus
  });
  return { review, created: true };
}
