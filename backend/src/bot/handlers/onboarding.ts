import { InlineKeyboard, type Bot, type Context } from 'grammy';
import { mealCheckLabel } from '../../services/mealCheck.js';
import type { KalreRepository } from '../../db/repository.js';
import { t } from '../../i18n/index.js';
import { goalTargetConflict, goalTargetMessage } from '../../services/goalTarget.js';
import {
  calculateProfileTargets,
  hasCoachingProfile,
  isCoachingAge,
  isBelowCoachingAge,
  DEFAULT_TIMEZONE,
  getLocalDateKey
} from '../../services/nutrition.js';
import type {
  ActivityLevel,
  Gender,
  GoalType,
  Language,
  UserProfile
} from '../../types/domain.js';
import { sendSplitHtml } from '../index.js';

export async function createDefaultUser(ctx: Context, accountId?: string): Promise<UserProfile> {
  const now = new Date().toISOString();
  const lang: Language = ctx.from?.language_code?.toLowerCase().startsWith('en') ? 'en' : 'id';
  return {
    telegramId: accountId ?? String(ctx.from!.id),
    firstName: ctx.from?.first_name,
    username: ctx.from?.username,
    language: lang,
    timezone: DEFAULT_TIMEZONE,
    reminders: {
      enabled: true,
      breakfast: '07:30',
      lunch: '12:30',
      dinner: '19:00',
      eveningCheckin: '21:00',
      weeklyReviewDay: 0,
      weeklyReviewTime: '20:00',
      lastSent: {}
    },
    onboardingStep: 'language',
    chatMode: 'default',
    createdAt: now,
    updatedAt: now
  };
}

function languageKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text('Bahasa Indonesia', 'ob:lang:id')
    .text('English', 'ob:lang:en');
}

async function replyWithDashboard(ctx: Context, lang: Language, text: string, webappUrl: string): Promise<void> {
  const canOpenDashboard = ctx.chat?.type === 'private' && webappUrl.startsWith('https://');
  const kb = canOpenDashboard
    ? new InlineKeyboard().text(mealCheckLabel(lang), 'mc:prompt').row().webApp(t(lang, 'btnOpenDashboard'), webappUrl)
    : undefined;
  await sendSplitHtml(ctx, text, kb);
}

function genderKeyboard(lang: Language): InlineKeyboard {
  return new InlineKeyboard()
    .text(t(lang, 'male'), 'ob:gender:male')
    .text(t(lang, 'female'), 'ob:gender:female');
}

function activityKeyboard(lang: Language): InlineKeyboard {
  return new InlineKeyboard()
    .text(t(lang, 'activitySedentary'), 'ob:act:sedentary')
    .row()
    .text(t(lang, 'activityLight'), 'ob:act:light')
    .row()
    .text(t(lang, 'activityModerate'), 'ob:act:moderate')
    .row()
    .text(t(lang, 'activityActive'), 'ob:act:active')
    .row()
    .text(t(lang, 'activityVeryActive'), 'ob:act:very_active');
}

function goalKeyboard(lang: Language): InlineKeyboard {
  return new InlineKeyboard()
    .text(t(lang, 'goalLose'), 'ob:goal:lose')
    .row()
    .text(t(lang, 'goalMaintain'), 'ob:goal:maintain')
    .row()
    .text(t(lang, 'goalGain'), 'ob:goal:gain');
}

async function finishOnboarding(
  ctx: Context,
  repo: KalreRepository,
  user: UserProfile,
  webappUrl: string
): Promise<void> {
  if (!hasCoachingProfile(user)) {
    if (!isCoachingAge(user.age)) await repo.updateUser(user.telegramId, { onboardingStep: 'age' });
    await ctx.reply(t(user.language, isCoachingAge(user.age) ? 'profileReviewRequired' : 'adultCoachingOnly'));
    return;
  }
  if (user.goal && goalTargetConflict(user.goal, user.targetWeightKg, user.weightKg)) {
    await repo.updateUser(user.telegramId, { onboardingStep: 'target_weight' });
    await ctx.reply(
      `${goalTargetMessage(user.goal, user.language)}\n\n${t(user.language, 'askTargetWeight')}`,
      {
        parse_mode: 'HTML',
        reply_markup: new InlineKeyboard().text(t(user.language, 'goalMaintain'), 'ob:goal:maintain')
      }
    );
    return;
  }
  const targets = calculateProfileTargets(user, user.goal);

  const updated = await repo.updateUser(user.telegramId, {
    targets,
    targetUpdatedAt: new Date().toISOString(),
    onboardingStep: 'done'
  });

  if (updated.weightKg) {
    await repo.upsertWeightLog(updated.telegramId, {
      dateKey: getLocalDateKey(new Date(), updated.timezone || DEFAULT_TIMEZONE),
      weightKg: updated.weightKg,
      loggedAt: new Date().toISOString()
    });
  }

  const msg = t(updated.language, 'onboardingComplete', {
    calories: targets.calories,
    protein: targets.proteinG,
    carbs: targets.carbsG,
    fat: targets.fatG,
    fiber: targets.fiberG
  });

  await replyWithDashboard(ctx, updated.language, msg, webappUrl);
}

export function registerOnboardingHandlers(
  bot: Bot,
  repo: KalreRepository,
  webappUrl: string
): void {
  const startFlow = async (ctx: Context, editProfile = false, startPayload = '') => {
    if (!ctx.from) return;
    const id = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const existing = await repo.getUser(id);
    const privateStart = ctx.chat?.type === 'private' && !editProfile;
    if (existing?.onboardingStep === 'done' && !editProfile) {
      if (privateStart && !existing.telegramChatStarted) {
        await repo.updateUser(id, { telegramChatStarted: true });
      }
      await replyWithDashboard(ctx, existing.language, t(existing.language, 'welcomeBack'), webappUrl);
      return;
    }

    const enrollment = privateStart ? { telegramChatStarted: true } : {};
    const user = existing
      ? await repo.updateUser(id, { onboardingStep: 'language', chatMode: 'default', ...enrollment })
      : await repo.upsertUser({ ...(await createDefaultUser(ctx, id)), ...enrollment });
    const visit = /^g_([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.exec(startPayload.trim())?.[1];
    if (privateStart && visit && !user.growthVisit) {
      await repo.claimGrowthVisit(id, visit.toLowerCase(), new Date(Date.now() - 30 * 86_400_000).toISOString())
        .catch(() => console.warn('[Kalre] Could not record Telegram referral.'));
    }

    await ctx.reply(`${t(user.language, 'welcomeTitle')}\n\n${t(user.language, 'chooseLanguage')}`, {
      parse_mode: 'HTML',
      reply_markup: languageKeyboard()
    });
  };

  bot.command('start', (ctx) => startFlow(ctx, false, ctx.match));
  bot.command('profile', (ctx) => startFlow(ctx, true));

  bot.command('lang', async (ctx) => {
    if (!ctx.from) return;
    const id = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const existing = await repo.getUser(id);
    const user = existing ?? (await repo.upsertUser(await createDefaultUser(ctx, id)));
    await ctx.reply(t(user.language, 'chooseLanguage'), {
      parse_mode: 'HTML',
      reply_markup: new InlineKeyboard()
        .text('Bahasa Indonesia', 'setlang:id')
        .text('English', 'setlang:en')
    });
  });

  bot.callbackQuery(/^setlang:(id|en)$/, async (ctx) => {
    const lang = ctx.match[1] as Language;
    const id = await repo.resolveAccountId('telegram', String(ctx.from.id));
    await repo.updateUser(id, { language: lang });
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(t(lang, 'languageSet'), { parse_mode: 'HTML' });
  });

  bot.callbackQuery(/^ob:lang:(id|en)$/, async (ctx) => {
    const lang = ctx.match[1] as Language;
    const id = await repo.resolveAccountId('telegram', String(ctx.from.id));
    await repo.updateUser(id, { language: lang, onboardingStep: 'gender' });
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(`${t(lang, 'languageSet')}\n\n${t(lang, 'askGender')}`, {
      parse_mode: 'HTML',
      reply_markup: genderKeyboard(lang)
    });
  });

  bot.callbackQuery(/^ob:gender:(male|female)$/, async (ctx) => {
    const gender = ctx.match[1] as Gender;
    const id = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.updateUser(id, { gender, onboardingStep: 'age' });
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(t(user.language, 'askAge'), { parse_mode: 'HTML' });
  });

  bot.callbackQuery(/^ob:act:(sedentary|light|moderate|active|very_active)$/, async (ctx) => {
    const activityLevel = ctx.match[1] as ActivityLevel;
    const id = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.updateUser(id, { activityLevel, onboardingStep: 'goal' });
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(t(user.language, 'askGoal'), {
      parse_mode: 'HTML',
      reply_markup: goalKeyboard(user.language)
    });
  });

  bot.callbackQuery(/^ob:goal:(lose|maintain|gain)$/, async (ctx) => {
    const goal = ctx.match[1] as GoalType;
    const id = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const current = await repo.getUser(id);
    if (current && goalTargetConflict(goal, current.targetWeightKg, current.weightKg)) {
      const updated = await repo.updateUser(id, { goal, onboardingStep: 'target_weight' });
      await ctx.answerCallbackQuery();
      await ctx.editMessageText(
        `${goalTargetMessage(goal, updated.language)}\n\n${t(updated.language, 'askTargetWeight')}`,
        {
          parse_mode: 'HTML',
          reply_markup: new InlineKeyboard().text(t(updated.language, 'goalMaintain'), 'ob:goal:maintain')
        }
      );
      return;
    }
    const user = await repo.updateUser(id, { goal, onboardingStep: 'preferences' });
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(t(user.language, 'askPreferences'), {
      parse_mode: 'HTML',
      reply_markup: new InlineKeyboard().text(t(user.language, 'skipPreferences'), 'ob:skip_pref')
    });
  });

  bot.callbackQuery('ob:skip_pref', async (ctx) => {
    const id = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.updateUser(id, { dietaryPreferences: '' });
    await ctx.answerCallbackQuery();
    await finishOnboarding(ctx, repo, user, webappUrl);
  });
}

export async function handleOnboardingText(
  ctx: Context,
  repo: KalreRepository,
  user: UserProfile,
  text: string,
  webappUrl: string
): Promise<boolean> {
  const num = Number(text.replace(',', '.').trim());
  const lang = user.language;

  switch (user.onboardingStep) {
    case 'age': {
      if (!isCoachingAge(num)) {
        await ctx.reply(t(lang, isBelowCoachingAge(num) ? 'adultCoachingOnly' : 'invalidAge'), { parse_mode: 'HTML' });
        return true;
      }
      await repo.updateUser(user.telegramId, { age: num, onboardingStep: 'height' });
      await ctx.reply(t(lang, 'askHeight'), { parse_mode: 'HTML' });
      return true;
    }
    case 'height': {
      if (!Number.isFinite(num) || num < 100 || num > 240) {
        await ctx.reply(t(lang, 'invalidHeight'), { parse_mode: 'HTML' });
        return true;
      }
      await repo.updateUser(user.telegramId, { heightCm: num, onboardingStep: 'weight' });
      await ctx.reply(t(lang, 'askWeight'), { parse_mode: 'HTML' });
      return true;
    }
    case 'weight': {
      if (!Number.isFinite(num) || num < 30 || num > 300) {
        await ctx.reply(t(lang, 'invalidWeight'), { parse_mode: 'HTML' });
        return true;
      }
      await repo.updateUser(user.telegramId, { weightKg: num, onboardingStep: 'target_weight' });
      await ctx.reply(t(lang, 'askTargetWeight'), { parse_mode: 'HTML' });
      return true;
    }
    case 'target_weight': {
      const skipped = /^(skip|lewati)$/i.test(text.trim());
      if (!skipped && (!Number.isFinite(num) || num < 30 || num > 300)) {
        await ctx.reply(t(lang, 'invalidTargetWeight'), { parse_mode: 'HTML' });
        return true;
      }
      await repo.updateUser(user.telegramId, { targetWeightKg: skipped ? null : num, onboardingStep: 'activity' });
      await ctx.reply(t(lang, 'askActivity'), {
        parse_mode: 'HTML',
        reply_markup: activityKeyboard(lang)
      });
      return true;
    }
    case 'preferences': {
      const updated = await repo.updateUser(user.telegramId, {
        dietaryPreferences: text.trim()
      });
      await finishOnboarding(ctx, repo, updated, webappUrl);
      return true;
    }
    default:
      return false;
  }
}
