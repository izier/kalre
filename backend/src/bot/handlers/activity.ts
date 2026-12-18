import { InlineKeyboard, type Bot, type Context } from 'grammy';
import { activityPlanProfileKey } from '../../services/activityPreferences.js';
import { recentPlanningProgress } from '../../services/planningProgress.js';
import type { KalreRepository } from '../../db/repository.js';
import { capitalize, durationLabel, energyLabel, escapeHtml, intensityLabel, numberLabel, t } from '../../i18n/index.js';
import type { GeminiService } from '../../services/gemini.js';
import { AiQuotaExceededError } from '../../services/aiQuota.js';
import { EvidenceInputError } from '../../services/evidence.js';
import {
  adjustActivityDuration,
  DEFAULT_TIMEZONE,
  getLocalDateKey,
  isBelowCoachingAge,
  isCoachingAge,
  sumActivityTotals
} from '../../services/nutrition.js';
import type { ActivityLog, ActivityPlanDay, UserProfile } from '../../types/domain.js';
import { sendSplitHtml } from '../index.js';

function formatActivityMessage(log: ActivityLog, user: UserProfile): string {
  const lang = user.language;
  if (log.reportedDurationSeconds !== undefined) {
    const minutes = Math.floor(log.reportedDurationSeconds / 60);
    const seconds = String(log.reportedDurationSeconds % 60).padStart(2, '0');
    return t(lang, 'reportedActivityPreview', {
      name: escapeHtml(capitalize(lang, log.name)), duration: minutes + ':' + seconds,
      calories: energyLabel(lang, log.caloriesBurned)
    });
  }
  const header = t(lang, 'activityEstimateHeader');
  const footer = t(lang, 'activityEstimateFooter', {
    duration: numberLabel(lang, log.durationMin),
    intensity: log.intensity ? intensityLabel(lang, log.intensity) : '–',
    calories: numberLabel(lang, log.caloriesBurned)
  });
  const note = log.aiNote ? `\n\n<i>${escapeHtml(log.aiNote)}</i>` : '';
  return `${header}\n\n• <b>${escapeHtml(capitalize(lang, log.name))}</b>\n\n${footer}${note}`;
}

function activityKeyboard(log: ActivityLog, user: UserProfile): InlineKeyboard {
  const lang = user.language;
  const keyboard = new InlineKeyboard();
  if (log.reportedDurationSeconds === undefined) keyboard
    .text('-15m', `act:dm15:${log.id}`)
    .text('-5m', `act:dm5:${log.id}`)
    .text('+5m', `act:dp5:${log.id}`)
    .text('+15m', `act:dp15:${log.id}`).row();
  return keyboard
    .text(t(lang, 'btnSave'), `act:ok:${log.id}`)
    .text(t(lang, 'btnRevise'), `act:ed:${log.id}`)
    .text(t(lang, 'btnCancel'), `act:no:${log.id}`);
}

function savedActivityKeyboard(logId: string, user: UserProfile): InlineKeyboard {
  return new InlineKeyboard().text(t(user.language, 'btnRevise'), `act:ed:${logId}`);
}

async function safeEditMessage(
  ctx: Context,
  html: string,
  replyMarkup?: InlineKeyboard
): Promise<void> {
  try {
    await ctx.editMessageText(html, {
      parse_mode: 'HTML',
      ...(replyMarkup ? { reply_markup: replyMarkup } : {})
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('message is not modified')) {
      return;
    }
    console.error('[Kalre] activity editMessageText failed, falling back to reply:', err);
    await sendSplitHtml(ctx, html, replyMarkup);
  }
}

async function formatSavedActivityHtml(
  repo: KalreRepository,
  user: UserProfile,
  log: ActivityLog
): Promise<string> {
  const todayKey = getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE);
  const todayActs = await repo.listActivityLogsByDateRange(user.telegramId, todayKey, todayKey, true);
  const totals = sumActivityTotals(todayActs);

  return (
    `${formatActivityMessage(log, user)}\n\n` +
    t(user.language, 'activitySaved', {
      totalCalories: totals.caloriesBurned,
      totalMinutes: totals.durationMin
    })
  );
}

function formatActivityPlanDay(day: ActivityPlanDay, user: UserProfile): string {
  const lang = user.language;
  if (day.isRestDay && day.activities.length === 0) {
    return `<b>${escapeHtml(day.dayLabel)}</b>\n${t(user.language, 'restDayLabel')}`;
  }
  const header = `<b>${escapeHtml(day.dayLabel)}</b> (${durationLabel(lang, day.totalDurationMin)} · ~${energyLabel(lang, day.totalCalories)})`;
  const items = day.activities.map(
    (a) =>
      `• <b>${escapeHtml(capitalize(lang, a.title))}</b> (${durationLabel(lang, a.durationMin)}, ${intensityLabel(lang, a.intensity)}, ~${energyLabel(lang, a.estimatedCalories)})\n  <i>${escapeHtml(capitalize(lang, a.description))}</i>`
  );
  return `${header}\n${items.join('\n')}`;
}

export async function showPendingActivity(
  ctx: Context,
  repo: KalreRepository,
  user: UserProfile,
  source: 'photo' | 'text',
  estimate: Pick<ActivityLog, 'name' | 'durationMin' | 'intensity' | 'caloriesBurned' |
    'activityReference' | 'reportedDurationSeconds' | 'aiNote'>,
  messageId: number
): Promise<void> {
  const now = new Date();
  const log = await repo.createActivityLog(user.telegramId, {
    ...estimate,
    telegramId: user.telegramId,
    dateKey: getLocalDateKey(now, user.timezone || DEFAULT_TIMEZONE),
    loggedAt: now.toISOString(),
    source,
    multiplier: 1,
    status: 'pending',
    messageId
  }, ctx.message ? `tg-${ctx.message.chat.id}-${ctx.message.message_id}` : undefined);
  const saved = log.status === 'confirmed';
  await ctx.api.editMessageText(ctx.chat!.id, messageId,
    saved ? await formatSavedActivityHtml(repo, user, log) : formatActivityMessage(log, user), {
      parse_mode: 'HTML',
      reply_markup: saved ? savedActivityKeyboard(log.id, user) : activityKeyboard(log, user)
    });
}

export async function handleTextActivityLog(
  ctx: Context,
  repo: KalreRepository,
  gemini: GeminiService,
  user: UserProfile,
  text: string
): Promise<void> {
  if (!isCoachingAge(user.age) || typeof user.weightKg !== 'number' || !Number.isFinite(user.weightKg) || user.weightKg < 30 || user.weightKg > 300) {
    await ctx.reply(t(user.language, isBelowCoachingAge(user.age) ? 'adultCoachingOnly' : 'profileReviewRequired'));
    return;
  }
  const statusMsg = await ctx.reply(t(user.language, 'analyzingActivity'));
  try {
    const estimate = await gemini.estimateActivityFromText({
      text,
      weightKg: user.weightKg!,
      age: user.age!,
      language: user.language
    });

    await showPendingActivity(ctx, repo, user, 'text', estimate, statusMsg.message_id);
  } catch (err) {
    console.error('[Kalre] estimateActivityFromText error:', err);
    const errMsg = err instanceof EvidenceInputError || err instanceof AiQuotaExceededError ? err.message : t(user.language, 'errorGeneric');
    await ctx.api.editMessageText(
      ctx.chat!.id,
      statusMsg.message_id,
      errMsg
    ).catch(() => ctx.reply(errMsg));
  }
}

export async function handleActivityRevision(
  ctx: Context,
  repo: KalreRepository,
  gemini: GeminiService,
  user: UserProfile,
  logId: string,
  correction: string
): Promise<void> {
  const existing = await repo.getActivityLog(user.telegramId, logId);
  await repo.updateUser(user.telegramId, { pendingEdit: null });

  if (!existing) {
    await ctx.reply(t(user.language, 'activityNotFound'));
    return;
  }
  if (!isCoachingAge(user.age) || typeof user.weightKg !== 'number' || !Number.isFinite(user.weightKg) || user.weightKg < 30 || user.weightKg > 300) {
    await ctx.reply(t(user.language, isBelowCoachingAge(user.age) ? 'adultCoachingOnly' : 'profileReviewRequired'));
    return;
  }

  const statusMsg = await ctx.reply(t(user.language, 'analyzingActivity'));
  try {
    const refined = await gemini.refineActivityEstimate({
      existing,
      correction,
      weightKg: user.weightKg!,
      age: user.age!,
      language: user.language
    });

    const updated = await repo.updateActivityLog(user.telegramId, logId, {
      name: refined.name,
      durationMin: refined.durationMin,
      intensity: refined.intensity,
      caloriesBurned: refined.caloriesBurned,
      ...(refined.reportedDurationSeconds !== undefined && { reportedDurationSeconds: refined.reportedDurationSeconds }),
      activityReference: refined.activityReference,
      aiNote: refined.aiNote ?? '',
      multiplier: 1,
      messageId: statusMsg.message_id
    });

    if (updated.status === 'confirmed') {
      const html = await formatSavedActivityHtml(repo, user, updated);
      await ctx.api.editMessageText(ctx.chat!.id, statusMsg.message_id, html, {
        parse_mode: 'HTML',
        reply_markup: savedActivityKeyboard(updated.id, user)
      });
    } else {
      await ctx.api.editMessageText(
        ctx.chat!.id,
        statusMsg.message_id,
        formatActivityMessage(updated, user),
        {
          parse_mode: 'HTML',
          reply_markup: activityKeyboard(updated, user)
        }
      );
    }
  } catch (err) {
    console.error('[Kalre] refineActivityEstimate error:', err);
    const errMsg = err instanceof EvidenceInputError || err instanceof AiQuotaExceededError ? err.message : t(user.language, 'errorGeneric');
    await ctx.api.editMessageText(
      ctx.chat!.id,
      statusMsg.message_id,
      errMsg
    ).catch(() => ctx.reply(errMsg));
  }
}

export function registerActivityHandlers(
  bot: Bot,
  repo: KalreRepository,
  gemini: GeminiService
): void {
  bot.command('activity', async (ctx) => {
    if (!ctx.from) return;
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    if (!user || user.onboardingStep !== 'done') {
      await ctx.reply(t(user?.language ?? 'id', 'needOnboarding'));
      return;
    }

    const text = (ctx.match ?? '').trim();
    if (!text) {
      const todayKey = getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE);
      const acts = await repo.listActivityLogsByDateRange(userId, todayKey, todayKey, true);
      const totals = sumActivityTotals(acts);
      const list =
        acts.length > 0
          ? '\n\n' +
            acts
              .map(
                (a) =>
                  `• <b>${escapeHtml(capitalize(user.language, a.name))}</b> (${durationLabel(user.language, a.durationMin)}, ~${energyLabel(user.language, a.caloriesBurned)})`
              )
              .join('\n') +
            `\nTotal: <b>${energyLabel(user.language, totals.caloriesBurned)}</b> (${durationLabel(user.language, totals.durationMin)})`
          : '';
      await sendSplitHtml(ctx, `${t(user.language, 'activityUsage')}${list}`);
      return;
    }

    await handleTextActivityLog(ctx, repo, gemini, user, text);
  });

  bot.command('activityplan', async (ctx) => {
    if (!ctx.from) return;
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    if (!user || user.onboardingStep !== 'done') {
      await ctx.reply(t(user?.language ?? 'id', 'needOnboarding'));
      return;
    }

    const kb = new InlineKeyboard().text(
      t(user.language, 'btnGenerateActivityPlan'),
      'ap:gen:weekly'
    );
    await ctx.reply(
      `${t(user.language, 'activityPlanHeader')}\n\n${t(user.language, 'activityPlanPrompt')}`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery('ap:gen:weekly', async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    if (!user) return;

    await safeEditMessage(ctx, t(user.language, 'generatingActivityPlan'));

    try {
      const generated = await gemini.generateActivityPlan({
        user,
        language: user.language,
        progress: await recentPlanningProgress(repo, user)
      });

      const profileKey = activityPlanProfileKey(user);
      const current = await repo.getUser(userId);
      if (!current || activityPlanProfileKey(current) !== profileKey) {
        await safeEditMessage(ctx, t(user.language, 'planChanged'));
        return;
      }

      const saved = await repo.saveActivityPlan(userId, {
        checked: true,
        createdAt: new Date().toISOString(),
        startDateKey: getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE),
        days: generated.days,
        summaryNote: generated.summaryNote,
        targetCaloriesSnapshot: user.targets?.calories,
        goalSnapshot: user.goal,
        profileKey
      });

      await safeEditMessage(
        ctx,
        `${t(user.language, 'activityPlanHeader')}\n<i>${escapeHtml(saved.summaryNote)}</i>`
      );

      for (const day of saved.days) {
        await sendSplitHtml(ctx, formatActivityPlanDay(day, user));
      }
    } catch (err) {
      console.error('[Kalre] generateActivityPlan error:', err);
      await safeEditMessage(ctx, err instanceof EvidenceInputError || err instanceof AiQuotaExceededError ? escapeHtml(err.message) : t(user.language, 'errorGeneric'));
    }
  });

  bot.callbackQuery(/^act:ed:([a-zA-Z0-9_-]+)$/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const logId = ctx.match[1];
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    const lang = user?.language ?? 'id';

    const log = await repo.getActivityLog(userId, logId);
    if (!log || !user) {
      await ctx.reply(t(lang, 'activityNotFound'));
      return;
    }

    await repo.updateUser(userId, { pendingEdit: { kind: 'activity', logId } });
    await ctx.reply(t(lang, log.reportedDurationSeconds === undefined ? 'askActivityRevision' : 'reviseReportedActivity'), { parse_mode: 'HTML' });
  });

  bot.callbackQuery(/^act:(dm15|dm5|dp5|dp15):([a-zA-Z0-9_-]+)$/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const action = ctx.match[1];
    const logId = ctx.match[2];
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    const lang = user?.language ?? 'id';

    const log = await repo.getActivityLog(userId, logId);
    if (!log || !user) {
      await safeEditMessage(ctx, t(lang, 'activityNotFound'));
      return;
    }

    if (log.status !== 'pending' || log.reportedDurationSeconds !== undefined) return;
    const deltaMap: Record<string, number> = {
      dm15: -15,
      dm5: -5,
      dp5: 5,
      dp15: 15
    };
    const adjusted = adjustActivityDuration(log, deltaMap[action] ?? 0);
    const updated = await repo.updateActivityLog(userId, logId, {
      durationMin: adjusted.durationMin,
      caloriesBurned: adjusted.caloriesBurned
    });

    await safeEditMessage(
      ctx,
      formatActivityMessage(updated, user),
      activityKeyboard(updated, user)
    );
  });

  bot.callbackQuery(/^act:(ok|no):([a-zA-Z0-9_-]+)$/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const action = ctx.match[1];
    const logId = ctx.match[2];
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    const lang = user?.language ?? 'id';

    const log = await repo.getActivityLog(userId, logId);
    if (!log || !user) {
      await safeEditMessage(ctx, t(lang, 'activityNotFound'));
      return;
    }

    if (action === 'no') {
      if (log.status === 'confirmed') return;
      await repo.deleteActivityLog(userId, logId);
      await safeEditMessage(ctx, t(lang, 'activityCancelled'));
      return;
    }

    const finalLog =
      log.status === 'confirmed'
        ? log
        : await repo.updateActivityLog(userId, logId, { status: 'confirmed' });

    const html = await formatSavedActivityHtml(repo, user, finalLog);
    await safeEditMessage(ctx, html, savedActivityKeyboard(logId, user));
  });
}
