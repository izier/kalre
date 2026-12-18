import { InlineKeyboard, type Bot } from 'grammy';
import type { KalreRepository } from '../../db/repository.js';
import { capitalize, energyLabel, escapeHtml, mealTypeLabel, t } from '../../i18n/index.js';
import type { GeminiService } from '../../services/gemini.js';
import { AiQuotaExceededError } from '../../services/aiQuota.js';
import { EvidenceInputError } from '../../services/evidence.js';
import { mealPreferences } from '../../services/mealPreferences.js';
import { recentPlanningProgress } from '../../services/planningProgress.js';
import { resolveMealRegion } from '../../services/mealRegion.js';
import { getLocalDateKey } from '../../services/nutrition.js';
import type { MealPlanDay, UserProfile } from '../../types/domain.js';
import { sendSplitHtml } from '../index.js';

function formatPlanDay(day: MealPlanDay, user: UserProfile, index: number): string {
  const lang = user.language;
  const name = `${lang === 'id' ? 'Hari' : 'Day'} ${index + 1}`;
  const header = `<b>${name}</b> (~${energyLabel(lang, day.totalCalories)})`;
  const meals = day.meals.map(
    (m) =>
      `• <b>${mealTypeLabel(lang, m.mealType)}</b>: ${escapeHtml(capitalize(lang, m.title))} (${energyLabel(lang, m.calories)})\n  <i>${escapeHtml(capitalize(lang, m.description))}</i>`
  );
  return `${header}\n${meals.join('\n')}`;
}

export function registerMealPlanHandlers(
  bot: Bot,
  repo: KalreRepository,
  gemini: GeminiService
): void {
  bot.command('mealplan', async (ctx) => {
    if (!ctx.from) return;
    const user = await repo.getUser(await repo.resolveAccountId('telegram', String(ctx.from.id)));
    if (!user || user.onboardingStep !== 'done') {
      await ctx.reply(t(user?.language ?? 'id', 'needOnboarding'));
      return;
    }
    if (mealPreferences(user.dietaryPreferences).mode === 'clarify') {
      await ctx.reply(t(user.language, 'mealPlanningRestricted'));
      return;
    }

    const kb = new InlineKeyboard()
      .text(t(user.language, 'btnDailyPlan'), 'mp:gen:daily')
      .text(t(user.language, 'btnWeeklyPlan'), 'mp:gen:weekly');

    await ctx.reply(
      `${t(user.language, 'mealPlanHeader')}\n\n${t(user.language, 'mealPlanPrompt', {
        calories: user.targets?.calories ?? 2000
      })}`,
      { parse_mode: 'HTML', reply_markup: kb }
    );
  });

  bot.callbackQuery(/^mp:gen:(daily|weekly)$/, async (ctx) => {
    const period = ctx.match[1] as 'daily' | 'weekly';
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    if (!user) {
      await ctx.answerCallbackQuery();
      return;
    }

    await ctx.answerCallbackQuery();
    if (mealPreferences(user.dietaryPreferences).mode === 'clarify') {
      await ctx.editMessageText(t(user.language, 'mealPlanningRestricted'));
      return;
    }
    await ctx.editMessageText(t(user.language, 'generatingMealPlan'));

    try {
      const generated = await gemini.generateMealPlan({
        user,
        period,
        language: user.language,
        progress: await recentPlanningProgress(repo, user)
      });

      const latestProfile = await repo.getUser(userId);
      if (!latestProfile || (latestProfile.dietaryPreferences ?? '') !== (user.dietaryPreferences ?? '') ||
        resolveMealRegion(latestProfile) !== resolveMealRegion(user) || latestProfile.goal !== user.goal ||
        latestProfile.targetUpdatedAt !== user.targetUpdatedAt || latestProfile.targets?.calories !== user.targets?.calories) {
        await ctx.editMessageText(t(user.language, 'mealPlanPreferencesChanged'));
        return;
      }

      const saved = await repo.saveMealPlan(userId, {
        checked: true,
        period,
        startDateKey: getLocalDateKey(new Date(), user.timezone),
        createdAt: new Date().toISOString(),
        days: generated.days,
        summaryNote: generated.summaryNote,
        dietaryPreferencesSnapshot: user.dietaryPreferences ?? '',
        mealRegionSnapshot: resolveMealRegion(user),
        ...(generated.planningMethod && { planningMethod: generated.planningMethod }),
        targetCaloriesSnapshot: user.targets?.calories,
        goalSnapshot: user.goal
      });

      await ctx.editMessageText(
        `${t(user.language, 'mealPlanHeader')}\n<i>${escapeHtml(saved.summaryNote)}</i>`,
        { parse_mode: 'HTML' }
      );

      for (const [index, day] of saved.days.entries()) {
        await sendSplitHtml(ctx, formatPlanDay(day, user, index));
      }
    } catch (err) {
      console.error('[Kalre] generateMealPlan error:', err);
      await ctx.editMessageText(err instanceof EvidenceInputError || err instanceof AiQuotaExceededError ? err.message : t(user.language, 'errorGeneric'));
    }
  });
}
