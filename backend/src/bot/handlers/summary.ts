import { InlineKeyboard, type Bot } from 'grammy';
import { mealCheckLabel } from '../../services/mealCheck.js';
import type { KalreRepository } from '../../db/repository.js';
import { capitalize, energyLabel, escapeHtml, mealTypeLabel, numberLabel, t } from '../../i18n/index.js';
import type { GeminiService } from '../../services/gemini.js';
import { AiQuotaExceededError } from '../../services/aiQuota.js';
import { EvidenceInputError } from '../../services/evidence.js';
import { intakeProgress } from '../../services/coaching.js';
import {
  aggregateDailySeries,
  computeDailySignature,
  computeStreak,
  DEFAULT_DAILY_TARGETS,
  DEFAULT_TIMEZONE,
  getLocalDateKey,
  getPastDateKeys,
  sumActivityTotals,
  sumMacros
} from '../../services/nutrition.js';
import type { Language } from '../../types/domain.js';
import { sendSplitHtml, splitTelegramHtml } from '../index.js';
import { formatIntake, replyToWeighIn } from './coaching.js';

function formatDisplayDate(dateKey: string, lang: Language): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(dt);
}

function bar(current: number, target: number, width = 10): string {
  const ratio = target > 0 ? Math.min(1, current / target) : 0;
  const filled = Math.round(ratio * width);
  return '█'.repeat(filled) + '░'.repeat(Math.max(0, width - filled));
}

export function registerSummaryHandlers(
  bot: Bot,
  repo: KalreRepository,
  gemini: GeminiService,
  webappUrl: string
): void {
  const sendSummary = async (chatId: number, userId: string) => {
    const user = await repo.getUser(userId);
    if (!user || user.onboardingStep !== 'done') {
      await bot.api.sendMessage(chatId, t(user?.language ?? 'id', 'needOnboarding'));
      return;
    }

    const tz = user.timezone || DEFAULT_TIMEZONE;
    const todayKey = getLocalDateKey(new Date(), tz);
    const dateKeys = getPastDateKeys(todayKey, 7);
    const logs = await repo.listFoodLogsByDateRange(userId, dateKeys[0], todayKey, true);
    const targetCalories = user.targets?.calories ?? 2000;
    const series = aggregateDailySeries(logs, dateKeys, targetCalories);
    const streak = computeStreak(
      logs.map((l) => l.dateKey),
      todayKey
    );

    const lines = series.map((d) => {
      const shortDate = new Intl.DateTimeFormat(user.language, { day: 'numeric', month: 'short', timeZone: 'UTC' })
        .format(new Date(`${d.dateKey}T00:00:00Z`));
      return `<code>${shortDate}</code> ${bar(d.calories, targetCalories, 8)} <b>${numberLabel(user.language, d.calories)}</b>/${numberLabel(user.language, targetCalories)}`;
    });

    const activeDays = series.filter((d) => d.mealsCount > 0);
    const avgCal =
      activeDays.length > 0
        ? Math.round(activeDays.reduce((s, d) => s + d.calories, 0) / activeDays.length)
        : 0;

    const msg =
      `${t(user.language, 'summaryHeader')}\n\n` +
      `${lines.join('\n')}\n\n` +
      (user.language === 'id'
        ? `Hari berturut-turut: <b>${streak} hari</b> · Rata-rata: <b>${energyLabel('id', avgCal)}/hari</b>`
        : `Logging streak: <b>${streak} ${streak === 1 ? 'day' : 'days'}</b> · Average: <b>${energyLabel('en', avgCal)}/day</b>`);

    for (const chunk of splitTelegramHtml(msg, 4000)) {
      await bot.api.sendMessage(chatId, chunk, { parse_mode: 'HTML' });
    }
  };

  bot.command('today', async (ctx) => {
    if (!ctx.from) return;
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    if (!user || user.onboardingStep !== 'done') {
      await ctx.reply(t(user?.language ?? 'id', 'needOnboarding'));
      return;
    }

    const todayKey = getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE);
    const [logs, activities] = await Promise.all([
      repo.listFoodLogsByDateRange(userId, todayKey, todayKey, true),
      repo.listActivityLogsByDateRange(userId, todayKey, todayKey, true)
    ]);
    const totals = sumMacros(logs);
    const actTotals = sumActivityTotals(activities);
    const target = user.targets ?? DEFAULT_DAILY_TARGETS;
    const progress = intakeProgress(totals, target);

    const displayDate = formatDisplayDate(todayKey, user.language);
    const mealLines = logs.map(
      (l) =>
        `• <b>${mealTypeLabel(user.language, l.mealType)}</b>: ${escapeHtml(
          capitalize(user.language, l.items.map((i) => i.name).join(', '))
        )} (<b>${energyLabel(user.language, l.totals.calories)}</b>)`
    );

    const activityLine =
      actTotals.sessionsCount > 0
        ? `\n${t(user.language, 'workoutEstimate', { calories: actTotals.caloriesBurned, minutes: actTotals.durationMin })}`
        : '';

    const unit = user.language === 'id' ? 'kkal' : 'kcal';
    const msg =
      `${t(user.language, 'todayHeader', { date: displayDate })}\n\n` +
      `<code>${bar(progress.caloriesEaten, progress.caloriesTarget)}</code> <b>${numberLabel(user.language, progress.caloriesEaten)} / ${numberLabel(user.language, progress.caloriesTarget)} ${unit}</b>\n` +
      `P: <b>${totals.proteinG}</b>/${target.proteinG} g · ` +
      `${user.language === 'id' ? 'K' : 'C'}: <b>${totals.carbsG}</b>/${target.carbsG} g · ` +
      `${user.language === 'id' ? 'L' : 'F'}: <b>${totals.fatG}</b>/${target.fatG} g · ` +
      `${user.language === 'id' ? 'Serat' : 'Fiber'}: <b>${totals.fiberG}</b>/${target.fiberG} g\n` +
      `${formatIntake(user.language, progress)}${activityLine}\n\n` +
      (mealLines.join('\n') || t(user.language, 'noMealsToday'));

    const keyboard = new InlineKeyboard().text(t(user.language, 'editGoal'), 'coach:goal');
    if (progress.caloriesRemaining >= 1) keyboard.text(t(user.language, 'suggestSnack'), 'coach:snack');
    if (ctx.chat?.type === 'private') keyboard.row().text(mealCheckLabel(user.language), 'mc:prompt');
    await sendSplitHtml(ctx, msg, keyboard);
  });

  bot.command('summary', async (ctx) => {
    if (!ctx.from || !ctx.chat) return;
    await sendSummary(ctx.chat.id, await repo.resolveAccountId('telegram', String(ctx.from.id)));
  });

  bot.command('insight', async (ctx) => {
    if (!ctx.from) return;
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    if (!user || user.onboardingStep !== 'done') {
      await ctx.reply(t(user?.language ?? 'id', 'needOnboarding'));
      return;
    }

    const waitMsg = await ctx.reply(t(user.language, 'generatingInsight'));
    try {
      const todayKey = getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE);
      const [todayLogs, todayActivities, cached] = await Promise.all([
        repo.listFoodLogsByDateRange(userId, todayKey, todayKey, true),
        repo.listActivityLogsByDateRange(userId, todayKey, todayKey, true),
        repo.getDailyInsight(userId, todayKey)
      ]);
      const totals = sumMacros(todayLogs);
      const signature = computeDailySignature(todayKey, todayLogs, todayActivities, user.targets);

      const insight =
        cached &&
        cached.signature === signature &&
        (!cached.language || cached.language === user.language) &&
        !cached.historical
          ? cached
          : await repo.saveDailyInsight(userId, todayKey, {
              ...(await gemini.generateDailyInsight({
                user,
                todayLogs,
                totals,
                language: user.language
              })),
              language: user.language,
              dateKey: todayKey,
              signature,
              generatedAt: new Date().toISOString()
            });

      const suggestions = insight.suggestions.map((s) => `• ${escapeHtml(s)}`).join('\n');
      const msg =
        `${t(user.language, 'insightHeader')}\n\n` +
        `<b>${escapeHtml(insight.headline)}</b>\n` +
        `${escapeHtml(insight.feedback)}\n\n` +
        `${suggestions}`;

      if (msg.length <= 4000) {
        await ctx.api.editMessageText(ctx.chat!.id, waitMsg.message_id, msg, {
          parse_mode: 'HTML'
        });
      } else {
        await ctx.api.deleteMessage(ctx.chat!.id, waitMsg.message_id).catch(() => {});
        await sendSplitHtml(ctx, msg);
      }
    } catch (err) {
      console.error('[Kalre] generateDailyInsight error:', err);
      await ctx.api.editMessageText(
        ctx.chat!.id,
        waitMsg.message_id,
        err instanceof AiQuotaExceededError || err instanceof EvidenceInputError
          ? err.message
          : t(user.language, 'errorGeneric')
      );
    }
  });

  bot.command('weight', async (ctx) => {
    if (!ctx.from) return;
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    if (!user || user.onboardingStep !== 'done') {
      await ctx.reply(t(user?.language ?? 'id', 'needOnboarding'));
      return;
    }

    const arg = (ctx.match ?? '').trim().replace(',', '.');
    const weight = Number(arg);
    if (!Number.isFinite(weight) || weight < 30 || weight > 300) {
      await ctx.reply(t(user.language, 'weightUsage'), { parse_mode: 'HTML' });
      return;
    }

    await replyToWeighIn(ctx, repo, user, weight);
  });

  bot.command('dashboard', async (ctx) => {
    if (!ctx.from || !ctx.chat) return;
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    const lang = user?.language ?? 'id';

    if (webappUrl.startsWith('https://')) {
      const kb = new InlineKeyboard().webApp(t(lang, 'btnOpenDashboard'), webappUrl);
      await ctx.reply(t(lang, 'dashboardOpenPrompt'), {
        parse_mode: 'HTML',
        reply_markup: kb
      });
    } else {
      await ctx.reply(t(lang, 'dashboardLocalHint'), { parse_mode: 'HTML' });
      await sendSummary(ctx.chat.id, userId);
    }
  });
}
