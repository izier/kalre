import { InlineKeyboard, type Bot, type Context } from 'grammy';
import type { KalreRepository } from '../../db/repository.js';
import { capitalize, energyLabel, escapeHtml, mealTypeLabel, t } from '../../i18n/index.js';
import { foodPortionLabel, itemsWithPortionStatus } from '../../services/foodComponents.js';
import { dailyIntakeProgress } from '../../services/coaching.js';
import { scoreMealForGoal } from '../../services/mealScore.js';
import type { FoodEstimateResult, GeminiService } from '../../services/gemini.js';
import { foodEvidenceLabel, foodSourceUrls } from '../../services/foodEvidence.js';
import { AiQuotaExceededError } from '../../services/aiQuota.js';
import { getAiContext } from '../../services/aiUsage.js';
import { EvidenceInputError } from '../../services/evidence.js';
import { imageMimeType } from '../../services/images.js';
import { mealCheckLabel } from '../../services/mealCheck.js';
import {
  DEFAULT_TIMEZONE,
  getLocalDateKey,
  getLocalDateParts,
  inferMealTypeByHour,
  scaleFoodLog
} from '../../services/nutrition.js';
import type { FoodLog, MealType, UserProfile } from '../../types/domain.js';
import { sendSplitHtml } from '../index.js';
import { showPendingActivity } from './activity.js';
import { formatIntake } from './coaching.js';

const maxPhotoBytes = 2 * 1024 * 1024;

const MEAL_SHORT_MAP: Record<'b' | 'l' | 'd' | 's', MealType> = {
  b: 'breakfast',
  l: 'lunch',
  d: 'dinner',
  s: 'snack'
};

function formatEstimateMessage(log: FoodLog, user: UserProfile): string {
  const lang = user.language;
  const lines = log.items.map(
    (item) =>
      `• <b>${escapeHtml(capitalize(lang, item.name))}</b> (${escapeHtml(foodPortionLabel(item, lang, log.multiplier))}) · ${energyLabel(lang, item.calories)} · ${escapeHtml(foodEvidenceLabel(item, lang))}`
  );
  const header = t(lang, 'foodEstimateHeader', {
    mealType: mealTypeLabel(lang, log.mealType)
  });
  const footer = t(lang, 'foodEstimateFooter', {
    calories: log.totals.calories,
    protein: log.totals.proteinG,
    carbs: log.totals.carbsG,
    fat: log.totals.fatG,
    fiber: log.totals.fiberG
  });
  const note = log.aiNote ? `\n\n<i>${escapeHtml(log.aiNote)}</i>` : '';
  const reference = log.items.some((item) => item.evidence?.kind === 'reference' && item.evidence.source === 'TKPI')
    ? `\n<a href="${foodSourceUrls.TKPI}">TKPI</a> · ${lang === 'id' ? 'Komposisi acuan per berat. Resep penjual bisa berbeda.' : 'Reference composition by weight. Vendor recipes can vary.'}`
    : '';
  const clarification = log.clarification ? `\n\n${escapeHtml(log.clarification)}` : '';
  return `${header}\n\n${lines.join('\n')}\n\n${footer}${reference}${note}${clarification}`;
}

function mealTypeSelectKeyboard(log: FoodLog, user: UserProfile): InlineKeyboard {
  const lang = user.language;
  const mark = (mt: MealType) => (log.mealType === mt ? '✓ ' : '');
  return new InlineKeyboard()
    .text(`${mark('breakfast')}${mealTypeLabel(lang, 'breakfast')}`, `fl:mt:b:${log.id}`)
    .text(`${mark('lunch')}${mealTypeLabel(lang, 'lunch')}`, `fl:mt:l:${log.id}`)
    .row()
    .text(`${mark('dinner')}${mealTypeLabel(lang, 'dinner')}`, `fl:mt:d:${log.id}`)
    .text(`${mark('snack')}${mealTypeLabel(lang, 'snack')}`, `fl:mt:s:${log.id}`);
}

function estimateKeyboard(log: FoodLog, user: UserProfile): InlineKeyboard {
  const lang = user.language;
  return mealTypeSelectKeyboard(log, user)
    .row()
    .text(t(lang, 'btnSave'), `fl:ok:${log.id}`)
    .text(t(lang, 'btnHalf'), `fl:05:${log.id}`)
    .text(t(lang, 'btnOneHalf'), `fl:15:${log.id}`)
    .row()
    .text(t(lang, 'btnRevise'), `fl:ed:${log.id}`)
    .text(t(lang, 'btnCancel'), `fl:no:${log.id}`);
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
    console.error('[Kalre] foodLog editMessageText failed, falling back to reply:', err);
    await sendSplitHtml(ctx, html, replyMarkup);
  }
}

async function savedFoodMessage(
  repo: KalreRepository,
  user: UserProfile,
  log: FoodLog
) {
  const progress = await dailyIntakeProgress(repo, user);
  const pct = Math.round((progress.caloriesEaten / progress.caloriesTarget) * 100);
  const mealScore = scoreMealForGoal({
    totals: log.totals,
    targets: user.targets,
    goal: user.goal,
    lang: user.language
  });
  const scoreLine = user.language === 'id'
    ? `<b>Skor makan: ${mealScore.score}/100</b>${mealScore.reasons[0] ? ` · ${escapeHtml(mealScore.reasons[0].text)}` : ''}`
    : `<b>Meal score: ${mealScore.score}/100</b>${mealScore.reasons[0] ? ` · ${escapeHtml(mealScore.reasons[0].text)}` : ''}`;

  const html = (
    `${formatEstimateMessage(log, user)}\n\n` +
    `${scoreLine}\n\n` +
    t(user.language, 'logSaved', {
      todayCalories: progress.caloriesEaten,
      targetCalories: progress.caloriesTarget,
      pct
    }) + `\n${formatIntake(user.language, progress)}`
  );
  const keyboard = new InlineKeyboard()
    .text(t(user.language, 'btnEditMealType'), `fl:em:${log.id}`)
    .text(t(user.language, 'btnRevise'), `fl:ed:${log.id}`);
  if (progress.caloriesRemaining >= 1) keyboard.row().text(t(user.language, 'suggestSnack'), 'coach:snack');
  keyboard.row().text(mealCheckLabel(user.language), 'mc:prompt');
  return { html, keyboard };
}

async function createPendingLog(
  repo: KalreRepository,
  user: UserProfile,
  source: 'photo' | 'text',
  rawInput: string,
  estimate: FoodEstimateResult,
  messageId?: number
): Promise<FoodLog> {
  const tz = user.timezone || DEFAULT_TIMEZONE;
  const parts = getLocalDateParts(new Date(), tz);
  return repo.createFoodLog(user.telegramId, {
    telegramId: user.telegramId,
    dateKey: parts.dateKey,
    loggedAt: new Date().toISOString(),
    source,
    mealType: estimate.mealTypeSuggestion ?? inferMealTypeByHour(parts.hour),
    rawInput,
    items: estimate.items,
    totals: estimate.totals,
    multiplier: 1,
    aiNote: estimate.aiNote,
    ...(estimate.clarification && { clarification: estimate.clarification }),
    confidence: estimate.confidence,
    status: 'pending',
    messageId
  });
}

export async function handleTextFoodLog(
  ctx: Context,
  repo: KalreRepository,
  gemini: GeminiService,
  user: UserProfile,
  text: string,
  estimateFromIntent?: FoodEstimateResult
): Promise<void> {
  const statusMsg = await ctx.reply(t(user.language, 'analyzingText'));
  try {
    const estimates = estimateFromIntent
      ? [estimateFromIntent]
      : await gemini.estimateBatchMealsFromText({
          text,
          language: user.language
        });
    const first = estimates[0]!;
    const log = await createPendingLog(
      repo,
      user,
      'text',
      first.rawInput?.trim() || text,
      first,
      statusMsg.message_id
    );
    await ctx.api.editMessageText(
      ctx.chat!.id,
      statusMsg.message_id,
      formatEstimateMessage(log, user),
      {
        parse_mode: 'HTML',
        reply_markup: estimateKeyboard(log, user)
      }
    );
    for (const extra of estimates.slice(1)) {
      const extraLog = await createPendingLog(
        repo,
        user,
        'text',
        extra.rawInput?.trim() || text,
        extra
      );
      const reply = await ctx.reply(formatEstimateMessage(extraLog, user), {
        parse_mode: 'HTML',
        reply_markup: estimateKeyboard(extraLog, user)
      });
      await repo.updateFoodLog(user.telegramId, extraLog.id, { messageId: reply.message_id });
    }
  } catch (err) {
    console.error('[Kalre] estimateFoodFromText error:', err);
    const errMsg = err instanceof EvidenceInputError || err instanceof AiQuotaExceededError ? err.message : t(user.language, 'errorGeneric');
    await ctx.api.editMessageText(
      ctx.chat!.id,
      statusMsg.message_id,
      errMsg
    ).catch(() => ctx.reply(errMsg));
  }
}

export async function handleFoodRevision(
  ctx: Context,
  repo: KalreRepository,
  gemini: GeminiService,
  user: UserProfile,
  logId: string,
  correction: string
): Promise<void> {
  const existing = await repo.getFoodLog(user.telegramId, logId);
  await repo.updateUser(user.telegramId, { pendingEdit: null });

  if (!existing) {
    await ctx.reply(t(user.language, 'logNotFound'));
    return;
  }
  if (existing.nutritionOverride) {
    await ctx.reply(user.language === 'id'
      ? 'Catatan ini memakai total manual. Buka dasbor untuk memilih apakah total itu akan diganti dari rincian bahan.'
      : 'This entry uses a manual total. Open the dashboard to choose whether to replace it using the ingredients.');
    return;
  }

  const statusMsg = await ctx.reply(t(user.language, 'analyzingText'));
  try {
    const refined = await gemini.refineFoodEstimate({
      existing,
      correction,
      language: user.language
    });

    const updated = await repo.mutateFoodLog(user.telegramId, logId, (current) =>
      (current.revision ?? 0) !== (existing.revision ?? 0) ? null : {
      items: refined.items,
      totals: refined.totals,
      mealType: refined.mealTypeSuggestion ?? existing.mealType,
      aiNote: refined.aiNote,
      clarification: refined.clarification ?? null,
      confidence: refined.confidence,
      multiplier: 1,
      rawInput: `${existing.rawInput} | ${correction}`,
      messageId: statusMsg.message_id
    });

    if (!updated) {
      await ctx.api.editMessageText(ctx.chat!.id, statusMsg.message_id, user.language === 'id' ?
        'Catatan berubah. Buka ulang sebelum mengubahnya.' : 'This meal changed. Reopen it before editing.');
      return;
    }
    if (updated.status === 'confirmed') {
      const { html, keyboard } = await savedFoodMessage(repo, user, updated);
      await ctx.api.editMessageText(ctx.chat!.id, statusMsg.message_id, html, {
        parse_mode: 'HTML',
        reply_markup: keyboard
      });
    } else {
      await ctx.api.editMessageText(
        ctx.chat!.id,
        statusMsg.message_id,
        formatEstimateMessage(updated, user),
        {
          parse_mode: 'HTML',
          reply_markup: estimateKeyboard(updated, user)
        }
      );
    }
  } catch (err) {
    console.error('[Kalre] refineFoodEstimate error:', err);
    const errMsg = err instanceof AiQuotaExceededError ? err.message : t(user.language, 'errorGeneric');
    await ctx.api.editMessageText(
      ctx.chat!.id,
      statusMsg.message_id,
      errMsg
    ).catch(() => ctx.reply(errMsg));
  }
}

export function registerFoodLogHandlers(
  bot: Bot,
  repo: KalreRepository,
  gemini: GeminiService,
  botToken: string
): void {
  bot.on(['message:photo', 'message:document'], async (ctx) => {
    if (!ctx.from || ctx.chat?.type !== 'private') return;
    const document = ctx.message.document;
    const image = ctx.message.photo?.at(-1) ??
      (document && (/^image\//i.test(document.mime_type ?? '') || /\.(?:jpe?g|png|webp)$/i.test(document.file_name ?? '')) ? document : undefined);
    if (!image) return;
    const user = await repo.getUser(await repo.resolveAccountId('telegram', String(ctx.from.id)));
    if (!user || user.onboardingStep !== 'done') {
      await ctx.reply(t(user?.language ?? 'id', 'needOnboarding'));
      return;
    }

    if ((image.file_size ?? 0) > maxPhotoBytes) {
      await ctx.reply(t(user.language, 'imageUploadLimit'));
      return;
    }
    const statusMsg = await ctx.reply(t(user.language, 'analyzingPhoto'));
    try {
      const file = await ctx.api.getFile(image.file_id);
      if (!file.file_path) throw new Error('Missing Telegram image path');
      if ((file.file_size ?? 0) > maxPhotoBytes) {
        await ctx.api.editMessageText(ctx.chat.id, statusMsg.message_id, t(user.language, 'imageUploadLimit'));
        return;
      }
      const url = `https://api.telegram.org/file/bot${botToken}/${file.file_path}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error('Telegram image download failed');
      const buf = Buffer.from(await res.arrayBuffer());
      const mimeType = imageMimeType(buf);
      if (!mimeType || buf.length > maxPhotoBytes) {
        await ctx.api.editMessageText(ctx.chat.id, statusMsg.message_id, t(user.language, 'imageUploadLimit'));
        return;
      }

      const result = await gemini.readLogPhoto({
        imageBase64: buf.toString('base64'),
        mimeType,
        caption: ctx.message.caption,
        language: user.language
      }, { userId: user.telegramId, fileId: image.file_unique_id });

      if (result.kind === 'activity' && result.reading) {
        await showPendingActivity(ctx, repo, user, 'photo', result.reading, statusMsg.message_id);
        return;
      }
      if (result.kind !== 'food') {
        getAiContext()?.onModelInvoke?.();
        await ctx.api.editMessageText(ctx.chat.id, statusMsg.message_id,
          t(user.language, result.kind === 'activity' ? 'unreadableWorkoutPhoto' : 'unrecognizedLogPhoto'));
        return;
      }
      const log = await createPendingLog(
        repo,
        user,
        'photo',
        ctx.message.caption || '[photo]',
        result.estimate,
        statusMsg.message_id
      );

      await ctx.api.editMessageText(
        ctx.chat!.id,
        statusMsg.message_id,
        formatEstimateMessage(log, user),
        {
          parse_mode: 'HTML',
          reply_markup: estimateKeyboard(log, user)
        }
      );
    } catch (err) {
      console.error('[Kalre] readLogPhoto error:', err instanceof Error ? err.name : 'Unknown');
      const errMsg = err instanceof AiQuotaExceededError ? err.message : t(user.language, 'photoAnalysisUnavailable');
      await ctx.api.editMessageText(
        ctx.chat!.id,
        statusMsg.message_id,
        errMsg
      ).catch(() => ctx.reply(errMsg));
    }
  });

  bot.callbackQuery(/^fl:(ok|05|15|no):([a-zA-Z0-9_-]+)$/, async (ctx) => {
    // Answer callback query immediately so slow DB calls or retries never stall UI updates
    await ctx.answerCallbackQuery().catch(() => {});

    const action = ctx.match[1];
    const logId = ctx.match[2];
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    const lang = user?.language ?? 'id';

    const log = await repo.getFoodLog(userId, logId);
    if (!log || !user) {
      await safeEditMessage(ctx, t(lang, 'logNotFound'));
      return;
    }

    if (action === 'no') {
      if (log.status !== 'pending') return;
      await repo.deleteFoodLog(userId, logId, true);
      await safeEditMessage(ctx, t(lang, 'logCancelled'));
      return;
    }

    const finalLog = await repo.mutateFoodLog(userId, logId, (current) => {
      if (current.status === 'confirmed') return {};
      if (action === 'ok') return { status: 'confirmed' };
      const multiplier = action === '05' ? 0.5 : 1.5;
      return { ...scaleFoodLog(itemsWithPortionStatus(current), multiplier / (current.multiplier || 1)), multiplier, status: 'confirmed' };
    });
    if (!finalLog) { await safeEditMessage(ctx, t(lang, 'logNotFound')); return; }
    if (user.growthVisit) await repo.markGrowthConversion(user.telegramId, 'activated')
      .catch(() => console.warn('[Kalre] Could not record Telegram activation.'));

    const { html, keyboard } = await savedFoodMessage(repo, user, finalLog);
    await safeEditMessage(ctx, html, keyboard);
  });

  bot.callbackQuery(/^fl:ed:([a-zA-Z0-9_-]+)$/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const logId = ctx.match[1];
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    const lang = user?.language ?? 'id';

    const log = await repo.getFoodLog(userId, logId);
    if (!log || !user) {
      await ctx.reply(t(lang, 'logNotFound'));
      return;
    }

    await repo.updateUser(userId, { pendingEdit: { kind: 'food', logId } });
    await ctx.reply(t(lang, 'askFoodRevision'), { parse_mode: 'HTML' });
  });

  bot.callbackQuery(/^fl:em:([a-zA-Z0-9_-]+)$/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const logId = ctx.match[1];
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    const lang = user?.language ?? 'id';
    const log = await repo.getFoodLog(userId, logId);
    if (!log || !user) {
      await ctx.reply(t(lang, 'logNotFound'));
      return;
    }
    await ctx.editMessageReplyMarkup({
      reply_markup: mealTypeSelectKeyboard(log, user)
    }).catch(() => {});
  });

  bot.callbackQuery(/^fl:mt:(b|l|d|s):([a-zA-Z0-9_-]+)$/, async (ctx) => {
    const code = ctx.match[1] as 'b' | 'l' | 'd' | 's';
    const logId = ctx.match[2];
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    const lang = user?.language ?? 'id';

    await ctx.answerCallbackQuery({ text: mealTypeLabel(lang, MEAL_SHORT_MAP[code]) }).catch(() => {});

    const log = await repo.getFoodLog(userId, logId);
    if (!log || !user) {
      await safeEditMessage(ctx, t(lang, 'logNotFound'));
      return;
    }

    const nextMealType = MEAL_SHORT_MAP[code];
    const updated = await repo.updateFoodLog(userId, logId, { mealType: nextMealType });

    if (updated.status === 'pending') {
      await safeEditMessage(
        ctx,
        formatEstimateMessage(updated, user),
        estimateKeyboard(updated, user)
      );
      return;
    }

    const { html, keyboard } = await savedFoodMessage(repo, user, updated);
    await safeEditMessage(ctx, html, keyboard);
  });
}
