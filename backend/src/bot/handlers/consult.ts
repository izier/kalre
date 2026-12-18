import { InlineKeyboard, type Bot, type Context } from 'grammy';
import type { KalreRepository } from '../../db/repository.js';
import { escapeHtml, t } from '../../i18n/index.js';
import { AiQuotaExceededError } from '../../services/aiQuota.js';
import type { GeminiService } from '../../services/gemini.js';
import { consultOnNutrition } from '../../services/consultation.js';
import type { UserProfile } from '../../types/domain.js';
import { sendSplitHtml } from '../index.js';

export async function handleConsultationQuestion(
  ctx: Context,
  repo: KalreRepository,
  gemini: GeminiService,
  user: UserProfile,
  question: string
): Promise<void> {
  const waitMsg = await ctx.reply(t(user.language, 'consultThinking'));
  try {
    const answer = await consultOnNutrition(repo, gemini, user, question);

    const replyHtml =
      `${t(user.language, 'consultHeading')}\n\n` +
      `${escapeHtml(answer)}\n\n` +
      `${t(user.language, 'consultDisclaimer')}`;

    const opts =
      user.chatMode === 'consult'
        ? {
            parse_mode: 'HTML' as const,
            reply_markup: new InlineKeyboard().text(
              t(user.language, 'btnExitConsult'),
              'consult:exit'
            )
          }
        : { parse_mode: 'HTML' as const };

    if (replyHtml.length <= 4000) {
      await ctx.api.editMessageText(ctx.chat!.id, waitMsg.message_id, replyHtml, opts);
    } else {
      await ctx.api.deleteMessage(ctx.chat!.id, waitMsg.message_id).catch(() => {});
      await sendSplitHtml(ctx, replyHtml, opts.reply_markup);
    }
  } catch (err) {
    console.error('[Kalre] answerNutritionQuestion error:', err);
    const errMsg = err instanceof AiQuotaExceededError ? err.message : t(user.language, 'errorGeneric');
    await ctx.api.editMessageText(
      ctx.chat!.id,
      waitMsg.message_id,
      errMsg
    ).catch(() => ctx.reply(errMsg));
  }
}

export function registerConsultHandlers(
  bot: Bot,
  repo: KalreRepository,
  gemini: GeminiService
): void {
  bot.command('ask', async (ctx) => {
    if (!ctx.from) return;
    const user = await repo.getUser(await repo.resolveAccountId('telegram', String(ctx.from.id)));
    if (!user || user.onboardingStep !== 'done') {
      await ctx.reply(t(user?.language ?? 'id', 'needOnboarding'));
      return;
    }

    const question = (ctx.match ?? '').trim();
    if (!question) {
      await repo.updateUser(user.telegramId, { chatMode: 'consult' });
      await ctx.reply(t(user.language, 'consultEntered'), {
        parse_mode: 'HTML',
        reply_markup: new InlineKeyboard().text(t(user.language, 'btnExitConsult'), 'consult:exit')
      });
      return;
    }

    await handleConsultationQuestion(ctx, repo, gemini, user, question);
  });

  bot.command('consult', async (ctx) => {
    if (!ctx.from) return;
    const user = await repo.getUser(await repo.resolveAccountId('telegram', String(ctx.from.id)));
    if (!user || user.onboardingStep !== 'done') {
      await ctx.reply(t(user?.language ?? 'id', 'needOnboarding'));
      return;
    }

    const nextMode = user.chatMode === 'consult' ? 'default' : 'consult';
    await repo.updateUser(user.telegramId, { chatMode: nextMode });

    if (nextMode === 'consult') {
      await ctx.reply(t(user.language, 'consultEntered'), {
        parse_mode: 'HTML',
        reply_markup: new InlineKeyboard().text(t(user.language, 'btnExitConsult'), 'consult:exit')
      });
    } else {
      await ctx.reply(t(user.language, 'consultExited'), { parse_mode: 'HTML' });
    }
  });

  bot.callbackQuery('consult:exit', async (ctx) => {
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.updateUser(userId, { chatMode: 'default' });
    await ctx.answerCallbackQuery();
    await ctx.reply(t(user.language, 'consultExited'), { parse_mode: 'HTML' });
  });
}
