import { InlineKeyboard, type Bot, type Context } from 'grammy';
import { GoalTargetConflictError } from '../../services/goalTarget.js';
import type { KalreRepository } from '../../db/repository.js';
import { escapeHtml, t } from '../../i18n/index.js';
import {
  applyTargetSuggestion, currentTargetSuggestion, keepTarget, recordWeighIn, saveGoal, suggestDailyMeal, weightTrend
} from '../../services/coaching.js';
import type { GeminiService } from '../../services/gemini.js';
import { AiQuotaExceededError } from '../../services/aiQuota.js';
import { EvidenceInputError } from '../../services/evidence.js';
import type { DailyTargets, GoalType, IntakeProgress, Language, UserProfile, WeightTrend } from '../../types/domain.js';

const html = { parse_mode: 'HTML' as const };

function signed(value: number): string {
  return `${value > 0 ? '+' : ''}${value}`;
}

export function formatIntake(lang: Language, progress: IntakeProgress): string {
  const remaining = progress.caloriesRemaining;
  const key = remaining > 0 ? 'intakeRemaining' : remaining < 0 ? 'intakeOver' : 'intakeTargetMet';
  return t(lang, key, { calories: Math.abs(remaining), protein: progress.proteinRemainingG });
}

export function formatWeightTrend(lang: Language, trend: WeightTrend): string {
  if (trend.averageKg === null) return t(lang, 'weightTrendNeeded');
  const average = t(lang, 'weightAverage', { weight: trend.averageKg });
  return trend.weeklyChangeKg === null ? average : `${average}\n${t(lang, 'weeklyWeightChange', { change: signed(trend.weeklyChangeKg) })}`;
}

export async function replyToWeighIn(ctx: Context, repo: KalreRepository, user: UserProfile, weightKg: number) {
  const weight = await recordWeighIn(repo, user, weightKg);
  const logs = await repo.listWeightLogs(user.telegramId, 30);
  await ctx.reply(
    `${t(user.language, 'weightSaved', { weight: weight.weightKg, date: weight.dateKey, delta: '' })}\n` +
    formatWeightTrend(user.language, weightTrend(logs, weight.dateKey)), html
  );
}

function formatTarget(lang: Language, target: DailyTargets): string {
  return t(lang, 'goalSaved', {
    calories: target.calories, protein: target.proteinG, maintenance: target.tdee,
    offset: signed(target.calories - target.tdee)
  });
}

export function registerCoachingHandlers(bot: Bot, repo: KalreRepository, gemini: GeminiService): void {
  async function profile(ctx: Context): Promise<UserProfile | null> {
    const user = ctx.from ? await repo.getUser(await repo.resolveAccountId('telegram', String(ctx.from.id))) : null;
    if (user?.onboardingStep === 'done') return user;
    await ctx.reply(t(user?.language, 'needOnboarding'));
    return null;
  }

  async function showGoal(ctx: Context) {
    const user = await profile(ctx);
    if (!user) return;
    const keys = new InlineKeyboard();
    const goals = { lose: 'goalLose', maintain: 'goalMaintain', gain: 'goalGain' } as const;
    for (const goal of ['lose', 'maintain', 'gain'] as const) {
      keys.text(`${user.goal === goal ? '✓ ' : ''}${t(user.language, goals[goal])}`, `coach:goal:${goal}`).row();
    }
    const info = user.targets ? `${formatTarget(user.language, user.targets)}\n\n` : '';
    await ctx.reply(info + t(user.language, 'goalUsage'), {
      ...html, reply_markup: keys
    });
  }

  bot.command('goal', async (ctx) => {
    const arg = ctx.match.trim();
    if (!arg) return showGoal(ctx);
    const user = await profile(ctx);
    if (!user) return;
    const match = /^(lose|maintain|gain)\s+(\d+(?:[.,]\d+)?)$/i.exec(arg);
    const weight = Number(match?.[2].replace(',', '.'));
    if (!match || !Number.isFinite(weight) || weight < 30 || weight > 300) {
      await ctx.reply(t(user.language, 'goalUsage'), html);
      return;
    }
    try {
      const targets = await saveGoal(repo, user, match[1].toLowerCase() as GoalType, weight);
      await ctx.reply(targets ? formatTarget(user.language, targets) : t(user.language, 'targetChanged'), html);
    } catch (error) {
      if (!(error instanceof GoalTargetConflictError)) throw error;
      await ctx.reply(error.message);
    }
  });
  bot.callbackQuery('coach:goal', async (ctx) => {
    await ctx.answerCallbackQuery();
    await showGoal(ctx);
  });

  bot.callbackQuery(/^coach:goal:(lose|maintain|gain)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const user = await profile(ctx);
    if (!user) return;
    const result = await saveGoal(repo, user, ctx.match[1] as GoalType);
    await ctx.editMessageText(result ? formatTarget(user.language, result) : t(user.language, 'targetChanged'), html);
  });

  bot.callbackQuery('coach:snack', async (ctx) => {
    await ctx.answerCallbackQuery();
    const user = await profile(ctx);
    if (!user) return;
    try {
      const result = await suggestDailyMeal(repo, gemini, user, 'snack');
      const coverage = result.basedOnPartialDiary
        ? (user.language === 'id' ? '\nBerdasarkan catatan makan hari ini (belum ditandai lengkap).' :
          '\nBased on recorded intake. Today is not marked complete.') : '';
      if (result.status === 'suggested') {
        const { title, description, calories, proteinG } = result.meal;
        await ctx.reply(`<b>${escapeHtml(title)}</b>\n${escapeHtml(description)}\n` +
          t(user.language, 'suggestionEstimate', { calories, protein: proteinG }) + coverage, html);
      } else if (result.status === 'target_met') {
        await ctx.reply(t(user.language, 'intakeTargetMet', { protein: result.proteinRemainingG }) + coverage, html);
      } else {
        await ctx.reply(t(user.language, 'noMealSuggestion') + coverage);
      }
    } catch (err) {
      console.error('[Kalre] Snack suggestion failed:', err);
      await ctx.reply(err instanceof EvidenceInputError || err instanceof AiQuotaExceededError ? err.message : t(user.language, 'errorGeneric'));
    }
  });

  bot.callbackQuery('coach:review', async (ctx) => {
    await ctx.answerCallbackQuery();
    const user = await profile(ctx);
    if (!user) return;
    const proposal = await currentTargetSuggestion(repo, user);
    if (!proposal) {
      await ctx.reply(t(user.language, 'noTargetProposal'));
      return;
    }
    const keyboard = new InlineKeyboard()
      .text(t(user.language, 'applyTarget'), `coach:apply:${proposal.currentCalories}:${proposal.proposedCalories}`)
      .text(t(user.language, 'keepTarget'), `coach:keep:${proposal.currentCalories}:${proposal.proposedCalories}`);
    await ctx.reply(t(user.language, 'targetProposal', {
      current: proposal.currentCalories, proposed: proposal.proposedCalories, change: signed(proposal.weeklyChangeKg)
    }), { ...html, reply_markup: keyboard });
  });

  bot.callbackQuery(/^coach:apply:(\d+):(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const user = await profile(ctx);
    if (!user) return;
    const result = await applyTargetSuggestion(repo, user, {
      currentCalories: Number(ctx.match[1]), proposedCalories: Number(ctx.match[2])
    });
    await ctx.editMessageText(result ? formatTarget(user.language, result) : t(user.language, 'targetChanged'), html);
  });

  bot.callbackQuery(/^coach:keep:(\d+):(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const user = await profile(ctx);
    if (!user) return;
    const kept = await keepTarget(repo, user, {
      currentCalories: Number(ctx.match[1]), proposedCalories: Number(ctx.match[2])
    });
    await ctx.editMessageText(t(user.language, kept ? 'targetKept' : 'targetChanged'));
  });
}
