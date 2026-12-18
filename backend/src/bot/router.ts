import type { Bot } from 'grammy';
import type { KalreRepository } from '../db/repository.js';
import { t } from '../i18n/index.js';
import { AiQuotaExceededError } from '../services/aiQuota.js';
import type { GeminiService } from '../services/gemini.js';
import { DEFAULT_TIMEZONE, getLocalDateKey, shiftDateKey } from '../services/nutrition.js';
import { handleActivityRevision, handleTextActivityLog } from './handlers/activity.js';
import { handleConsultationQuestion } from './handlers/consult.js';
import { replyToWeighIn } from './handlers/coaching.js';
import { handleFoodRevision, handleTextFoodLog } from './handlers/foodLog.js';
import { handleOnboardingText } from './handlers/onboarding.js';

export function registerTextRouter(
  bot: Bot,
  repo: KalreRepository,
  gemini: GeminiService,
  webappUrl: string
): void {
  bot.on('message:text', async (ctx) => {
    if (!ctx.from || ctx.chat?.type !== 'private') return;
    const text = ctx.message.text.trim();
    if (!text || text.startsWith('/')) return;

    const user = await repo.getUser(await repo.resolveAccountId('telegram', String(ctx.from.id)));
    if (!user) {
      await ctx.reply(t('id', 'needOnboarding'));
      return;
    }

    if (user.onboardingStep !== 'done') {
      const handled = await handleOnboardingText(ctx, repo, user, text, webappUrl);
      if (!handled) {
        await ctx.reply(t(user.language, 'needOnboarding'));
      }
      return;
    }

    // Explicit revision mode triggered by "Revisi (Chat)" button
    if (user.pendingEdit) {
      if (user.pendingEdit.kind === 'food') {
        await handleFoodRevision(ctx, repo, gemini, user, user.pendingEdit.logId, text);
        return;
      }
      if (user.pendingEdit.kind === 'activity') {
        await handleActivityRevision(ctx, repo, gemini, user, user.pendingEdit.logId, text);
        return;
      }
    }

    // Replying directly to an existing bot food/activity estimate card tweaks that entry.
    // Skip expensive 7-day range queries when replying to a non-bot message.
    const replyTo = ctx.message.reply_to_message;
    const replyMsgId = replyTo?.from?.is_bot === false ? undefined : replyTo?.message_id;
    if (replyMsgId) {
      const todayKey = getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE);
      const startKey = shiftDateKey(todayKey, -7);
      const [recentFoods, recentActivities] = await Promise.all([
        repo.listFoodLogsByDateRange(user.telegramId, startKey, todayKey, false),
        repo.listActivityLogsByDateRange(user.telegramId, startKey, todayKey, false)
      ]);
      const matchedFood = recentFoods.find((l) => l.messageId === replyMsgId);
      if (matchedFood) {
        await handleFoodRevision(ctx, repo, gemini, user, matchedFood.id, text);
        return;
      }
      const matchedActivity = recentActivities.find((a) => a.messageId === replyMsgId);
      if (matchedActivity) {
        await handleActivityRevision(ctx, repo, gemini, user, matchedActivity.id, text);
        return;
      }
    }

    if (user.chatMode === 'consult') {
      await handleConsultationQuestion(ctx, repo, gemini, user, text);
      return;
    }

    let intent;
    try {
      intent = await gemini.classifyTextIntent({ text, language: user.language });
    } catch (err) {
      if (err instanceof AiQuotaExceededError) {
        await ctx.reply(err.message);
        return;
      }
      throw err;
    }
    if (intent.intent === 'weight_log' && intent.weightKg) {
      if (!Number.isFinite(intent.weightKg) || intent.weightKg < 30 || intent.weightKg > 300) {
        await ctx.reply(t(user.language, 'weightUsage'), { parse_mode: 'HTML' });
        return;
      }
      await replyToWeighIn(ctx, repo, user, intent.weightKg);
      return;
    }

    if (intent.intent === 'question') {
      await handleConsultationQuestion(ctx, repo, gemini, user, text);
      return;
    }

    if (intent.intent === 'activity_log') {
      await handleTextActivityLog(ctx, repo, gemini, user, text);
      return;
    }

    if (intent.intent === 'food_log') {
      await handleTextFoodLog(ctx, repo, gemini, user, text, intent.foodEstimate);
      return;
    }

    await ctx.reply(t(user.language, 'unknownTextHint'), { parse_mode: 'HTML' });
  });
}
