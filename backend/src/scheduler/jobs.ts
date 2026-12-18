import cron, { type ScheduledTask } from 'node-cron';
import { randomUUID } from 'node:crypto';
import type { InlineKeyboard } from 'grammy';
import { formatWeeklyReviewHtml, weeklyReviewKeyboard } from '../bot/handlers/weeklyReview.js';
import { coachingOverview, coachingWeek } from '../services/personalCoaching.js';
import { generateAndSaveWeeklyReview } from '../services/weeklyReview.js';
import type { KalreRepository } from '../db/repository.js';
import { checkUserAccess } from '../services/access.js';
import { t } from '../i18n/index.js';
import { getCurrentCoachingProfile, intakeProgress } from '../services/coaching.js';
import { DEFAULT_TIMEZONE, getLocalDateParts, hasCoachingProfile, shiftDateKey, sumMacros } from '../services/nutrition.js';
import type { AccessMode, MealType, UserProfile } from '../types/domain.js';
import { formatIntake } from '../bot/handlers/coaching.js';

export const MAX_WEEKLY_AI_PER_RUN = 25;

export type SendMessageFn = (telegramId: string, html: string, keyboard?: InlineKeyboard) => Promise<void | boolean>;
type ReminderEligibility = (user: UserProfile) => Promise<boolean>;

export function scheduledAccess(repo: KalreRepository, adminIds: string[], defaultAccessMode: AccessMode): ReminderEligibility {
  return async (user) => (await checkUserAccess({
    repo,
    telegramId: user.telegramId,
    linkedTelegramId: user.linkedProviders?.telegramId,
    username: user.username,
    adminIds,
    defaultAccessMode
  })).allowed;
}

function safeLocalDateParts(now: Date, timezone?: string) {
  const tz = timezone?.trim() || DEFAULT_TIMEZONE;
  try {
    return getLocalDateParts(now, tz);
  } catch {
    return getLocalDateParts(now, DEFAULT_TIMEZONE);
  }
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function isWithinWindow(currentHHMM: string, targetHHMM: string, windowMinutes = 10): boolean {
  const diff = ((toMinutes(currentHHMM) - toMinutes(targetHHMM)) % 1440 + 1440) % 1440;
  return diff >= 0 && diff < windowMinutes;
}

export async function processDueReminders(
  repo: KalreRepository,
  sendMessage: SendMessageFn,
  now: Date = new Date(),
  eligible?: ReminderEligibility
): Promise<number> {
  const users = await repo.listUsersWithRemindersEnabled();
  let sentCount = 0;

  for (const user of users) {
    try {
      if (!user.telegramChatStarted || user.onboardingStep !== 'done' || !hasCoachingProfile(user)) continue;
      const parts = safeLocalDateParts(now, user.timezone);
      const lastSent = { ...(user.reminders.lastSent ?? {}) };
      const deliveredSlots: Record<string, string> = {};
      if (![user.reminders.breakfast, user.reminders.lunch, user.reminders.dinner, user.reminders.eveningCheckin]
        .some((time) => isWithinWindow(parts.hhmm, time))) continue;
      if (eligible && !await eligible(user)) continue;
      let changed = false;

      const yesterdayKey = shiftDateKey(parts.dateKey, -1);
      const slotDateKey = (slotTime: string) =>
        (isWithinWindow(parts.hhmm, slotTime) && toMinutes(parts.hhmm) < toMinutes(slotTime) ? yesterdayKey : parts.dateKey);
      const slots: Array<{
        key: 'breakfast' | 'lunch' | 'dinner' | 'eveningCheckin';
        time: string;
        mealType?: MealType;
        dictKey: 'reminderBreakfast' | 'reminderLunch' | 'reminderDinner' | 'reminderEvening';
      }> = [
        {
          key: 'breakfast',
          time: user.reminders.breakfast,
          mealType: 'breakfast',
          dictKey: 'reminderBreakfast'
        },
        {
          key: 'lunch',
          time: user.reminders.lunch,
          mealType: 'lunch',
          dictKey: 'reminderLunch'
        },
        {
          key: 'dinner',
          time: user.reminders.dinner,
          mealType: 'dinner',
          dictKey: 'reminderDinner'
        },
        {
          key: 'eveningCheckin',
          time: user.reminders.eveningCheckin,
          dictKey: 'reminderEvening'
        }
      ];
      const hasWrappedSlot = slots.some((s) => isWithinWindow(parts.hhmm, s.time) && toMinutes(parts.hhmm) < toMinutes(s.time));
      const recentLogs = await repo.listFoodLogsByDateRange(
        user.telegramId,
        hasWrappedSlot ? yesterdayKey : parts.dateKey,
        parts.dateKey,
        true
      );

      for (const slot of slots) {
        if (!isWithinWindow(parts.hhmm, slot.time)) continue;
        const targetDateKey = slotDateKey(slot.time);
        if (lastSent[slot.key] === targetDateKey) continue;
        const slotLogs = recentLogs.filter((l) => l.dateKey === targetDateKey);
        const loggedMeals = new Set<MealType>(slotLogs.map((l) => l.mealType));
        if (slot.mealType && loggedMeals.has(slot.mealType)) continue;

        const loggedBalance = slotLogs.length && user.targets
          ? `\n${user.language === 'id' ? 'Dari makanan tercatat' : 'Based on today’s logs'} · ${formatIntake(user.language, intakeProgress(sumMacros(slotLogs), user.targets))}` : '';
        const check = slot.key === 'lunch' || slot.key === 'dinner' ?
          (user.language === 'id' ? '\nMau pesan makanan? Cek dengan /canieat.' : '\nOrdering a meal? Check it with /canieat.') : '';
        if (await sendMessage(user.linkedProviders?.telegramId ?? user.telegramId, t(user.language, slot.dictKey) + loggedBalance + check) === false) break;
        lastSent[slot.key] = targetDateKey;
        deliveredSlots[slot.key] = targetDateKey;
        changed = true;
        sentCount += 1;
      }

      if (changed) {
        await repo.updateCoaching(user.telegramId, (current) => ({
          reminders: { ...current.reminders, lastSent: { ...current.reminders.lastSent, ...deliveredSlots } }
        }));
      }
    } catch (error) {
      console.error('[Kalre] Scheduled reminder failed for user:', error instanceof Error ? error.name : 'Unknown');
    }
  }

  return sentCount;
}

export async function processDueWeeklyReviews(
  repo: KalreRepository,
  sendMessage: SendMessageFn,
  now: Date = new Date(),
  eligible?: ReminderEligibility
): Promise<number> {
  const users = await repo.listUsersWithWeeklyReminders();
  let sentCount = 0;
  let generatedThisRun = 0;

  function scheduledWeeklyContext(user: UserProfile) {
    const local = safeLocalDateParts(now, user.timezone);
    const targetTime = user.reminders.weeklyReviewTime;
    const inWindow = isWithinWindow(local.hhmm, targetTime);
    const wrapped = inWindow && toMinutes(local.hhmm) < toMinutes(targetTime);
    const dateKey = wrapped ? shiftDateKey(local.dateKey, -1) : local.dateKey;
    const dayOfWeek = wrapped ? (local.dayOfWeek + 6) % 7 : local.dayOfWeek;
    const reviewNow = wrapped ? new Date(now.getTime() - (toMinutes(local.hhmm) + 1) * 60_000) : now;
    const weekStart = shiftDateKey(dateKey, -((dayOfWeek + 6) % 7));
    return { inWindow, dateKey, dayOfWeek, weekStart, reviewNow };
  }

  function due(user: UserProfile, ctx: ReturnType<typeof scheduledWeeklyContext>) {
    if (!user.telegramChatStarted || user.onboardingStep !== 'done' || !hasCoachingProfile(user)) return false;
    const { reminders } = user;
    const lastSent = reminders.lastSent?.weeklyReview;
    return (reminders.weeklyEnabled ?? reminders.enabled) && ctx.inWindow &&
      ctx.dayOfWeek === reminders.weeklyReviewDay &&
      (!lastSent || lastSent < ctx.weekStart || lastSent > ctx.dateKey);
  }

  for (const user of users) {
    if (generatedThisRun >= MAX_WEEKLY_AI_PER_RUN) break;
    try {
      const ctx = scheduledWeeklyContext(user);
      if (!due(user, ctx)) continue;
      if (eligible && !await eligible(user)) continue;
      const id = randomUUID();
      const claimed = await repo.updateCoaching(user.telegramId, (current) => {
        const currentCtx = scheduledWeeklyContext(current);
        const claim = current.reminders.weeklyClaim;
        if (!due(current, currentCtx) || currentCtx.dateKey !== ctx.dateKey || (claim?.dateKey === ctx.dateKey && claim.expiresAt > now.getTime())) return null;
        return { reminders: { ...current.reminders, weeklyClaim: { dateKey: ctx.dateKey, id, expiresAt: now.getTime() + 120_000 } } };
      });
      if (!claimed) continue;
      generatedThisRun += 1;
      let delivered = false;
      try {
        const profile = await getCurrentCoachingProfile(repo, claimed);
        if (!profile) continue;
        const [{ review }, overview] = await Promise.all([
          generateAndSaveWeeklyReview(repo, profile, ctx.reviewNow), coachingOverview(repo, profile, ctx.reviewNow)
        ]);
        const current = await repo.getUser(user.telegramId);
        if (!current) continue;
        const currentCtx = scheduledWeeklyContext(current);
        if (!due(current, currentCtx) || currentCtx.dateKey !== ctx.dateKey || current.reminders.weeklyClaim?.id !== id) continue;
        delivered = await sendMessage(user.linkedProviders?.telegramId ?? user.telegramId,
          `${t(profile.language, 'reminderWeekly')}\n\n${formatWeeklyReviewHtml(review, profile, overview)}`,
          weeklyReviewKeyboard(profile)) !== false;
        if (delivered) sentCount += 1;
      } catch (error) {
        console.error('[Kalre] Scheduled weekly review failed:', error instanceof Error ? error.name : 'Unknown');
      } finally {
        await repo.updateCoaching(user.telegramId, (current) => {
          if (current.reminders.weeklyClaim?.id !== id) return null;
          return { reminders: { ...current.reminders, weeklyClaim: null,
            lastSent: { ...current.reminders.lastSent, ...(delivered && { weeklyReview: ctx.dateKey }) } } };
        });
      }
    } catch (error) {
      console.error('[Kalre] Scheduled weekly loop failed for user:', error instanceof Error ? error.name : 'Unknown');
    }
  }

  return sentCount;
}

export function startScheduler(
  repo: KalreRepository,
  sendMessage: SendMessageFn,
  eligible?: ReminderEligibility
): ScheduledTask {
  return cron.schedule('*/5 * * * *', async () => {
    try {
      const now = new Date();
      await processDueReminders(repo, sendMessage, now, eligible);
      await processDueWeeklyReviews(repo, sendMessage, now, eligible);
    } catch (err) {
      console.error('Scheduler error:', err);
    }
  });
}
