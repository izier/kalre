import { InlineKeyboard, type Bot, type Context } from 'grammy';
import type { KalreRepository } from '../../db/repository.js';
import { escapeHtml, t } from '../../i18n/index.js';
import { AiQuotaExceededError } from '../../services/aiQuota.js';
import { getAiContext } from '../../services/aiUsage.js';
import { EvidenceInputError } from '../../services/evidence.js';
import { foodEvidenceLabel, foodSourceUrls } from '../../services/foodEvidence.js';
import type { GeminiService } from '../../services/gemini.js';
import { imageMimeType } from '../../services/images.js';
import { mealCheckDate, mealCheckInputError, mealCheckLabel, prepareMealCheck } from '../../services/mealCheck.js';
import { scoreMealForGoal } from '../../services/mealScore.js';
import { getLocalDateKey } from '../../services/nutrition.js';
import type { Language } from '../../types/domain.js';
import { KALRE_WEBAPP_URL } from '../../config/brand.js';
import { sendSplitHtml } from '../index.js';

const html = { parse_mode: 'HTML' as const };
const checkPrompts = {
  id: 'Bisa makan ini?\nBalas pesan ini dengan nama makanan dan porsinya, foto makanan, atau foto menu.',
  en: 'Can I eat this?\nReply with a dish and serving size, a meal photo, or a menu photo.'
};
const menuPrompts = { id: 'Pilih satu dari menu ini dengan membalas pesan ini.', en: 'Reply with one dish from this menu.' };
const maxPhotoBytes = 2 * 1024 * 1024;

export function registerMealCheckHandlers(bot: Bot, repo: KalreRepository, gemini: GeminiService) {
  const ask = (ctx: Context, language: Language) => ctx.reply(checkPrompts[language], {
    reply_markup: { force_reply: true }
  });

  const check = async (ctx: Context, text: string, image?: { file_id: string; file_size?: number }) => {
    if (!ctx.from || ctx.chat?.type !== 'private') return;
    const user = await repo.getUser(await repo.resolveAccountId('telegram', String(ctx.from.id)));
    const language = user?.language ?? 'id';
    const id = language === 'id';
    if (!user || user.onboardingStep !== 'done') { await ctx.reply(t(language, 'needOnboarding')); return; }
    if (!text && !image) { await ask(ctx, language); return; }
    const status = await ctx.reply(id ? 'Sedang mengecek porsinya…' : 'Checking the portion…');
    try {
      const { dateKey } = mealCheckDate(user);
      if (text.length > 500) throw mealCheckInputError(language);
      let estimate;
      if (image) {
        if ((image.file_size ?? 0) > maxPhotoBytes) throw mealCheckInputError(language);
        const file = await ctx.api.getFile(image.file_id);
        if (!file.file_path || (file.file_size ?? 0) > maxPhotoBytes) throw mealCheckInputError(language);
        const res = await fetch(`https://api.telegram.org/file/bot${bot.token}/${file.file_path}`, { signal: AbortSignal.timeout(9_000) });
        if (!res.ok) throw mealCheckInputError(language);
        const buffer = Buffer.from(await res.arrayBuffer());
        const mimeType = imageMimeType(buffer);
        if (!mimeType || buffer.length > maxPhotoBytes) throw mealCheckInputError(language);
        const photo = await gemini.readMealCheckPhoto({ mimeType, imageBase64: buffer.toString('base64'), caption: text, language });
        if (photo.kind === 'other') {
          getAiContext()?.onModelInvoke?.();
          throw mealCheckInputError(language);
        }
        if (photo.kind === 'menu') {
          mealCheckDate(user, dateKey);
          await ctx.api.deleteMessage(ctx.chat.id, status.message_id).catch(() => {});
          const available = photo.options.filter((name) => !photo.scan?.items.some((item) => item.name === name && item.availability === 'sold-out'));
          const price = (value: number) => `Rp${new Intl.NumberFormat(id ? 'id-ID' : 'en-ID').format(value)}`;
          const lines = available.map((name) => {
            const amount = photo.scan?.items.find((item) => item.name === name)?.priceIdr;
            return `• ${name}${amount != null ? ` · ${price(amount)}` : ''}`;
          });
          const header = available.length ? menuPrompts[language] : checkPrompts[language];
          const orderTotal = photo.scan?.totalIdr;
          if (orderTotal !== undefined) lines.push(`${id ? 'Total terlihat' : 'Visible total'} · ${price(orderTotal)}`);
          await ctx.reply(`${header}\n\n${lines.join('\n')}`, { reply_markup: { force_reply: true } });
          await ctx.reply(id ? 'Buka dasbor untuk membandingkan harga dan porsi.' : 'Open the dashboard to compare prices and portions.',
            { reply_markup: new InlineKeyboard().webApp(id ? 'Buka dasbor' : 'Open dashboard', KALRE_WEBAPP_URL) });
          return;
        }
        estimate = photo.estimate;
      } else {
        estimate = await gemini.estimateFoodFromText({ text, language, forMealCheck: true });
      }
      const result = await prepareMealCheck(repo, user, estimate, image ? 'photo' : 'text', text || '[meal check photo]',
        ctx.message ? `mc-${ctx.chat.id}-${ctx.message.message_id}` : undefined, dateKey);
      mealCheckDate(user, dateKey);
      const portions = result.items.slice(0, 8).map((item) =>
        `• ${escapeHtml(item.name)} (${escapeHtml(item.portion)}) · ${escapeHtml(foodEvidenceLabel(item, language))}`).join('\n');
      const fitCopy = result.remainingCalories <= 0 ? (id ? 'Catatan makan sudah mencapai target hari ini.' : 'Your logged intake has already reached today’s target.') : {
        within: id ? 'Perkiraan ini masuk ke sisa target kalori.' : 'This estimate fits your remaining calorie target.',
        close: id ? 'Hasilnya bisa berubah tergantung ukuran porsi.' : 'Whether this fits depends on the actual serving size.',
        over: id ? 'Perkiraan porsi ini melewati sisa target.' : 'This serving is estimated to take you over target.' }[result.fit];
      const after = result.afterCalories < 0 ? (id ? `${Math.abs(result.afterCalories)} kkal di atas target` : `${Math.abs(result.afterCalories)} kcal over target`)
        : (id ? `${result.afterCalories} kkal tersisa` : `${result.afterCalories} kcal left`);
      const range = result.range ? (id ? `Jika porsinya ¾–1¼ dari perkiraan, sekitar ${result.range.low}–${result.range.high} kkal.`
        : `At ¾–1¼ of the estimated serving, about ${result.range.low}–${result.range.high} kcal.`) : '';
      const checkTotals = result.items.reduce(
        (acc, item) => ({
          carbsG: acc.carbsG + item.carbsG,
          fatG: acc.fatG + item.fatG,
          fiberG: acc.fiberG + (item.fiberG ?? 0)
        }),
        { carbsG: 0, fatG: 0, fiberG: 0 }
      );
      const mealScore = scoreMealForGoal({
        totals: { calories: result.calories, proteinG: result.proteinG, ...checkTotals },
        targets: user.targets,
        goal: user.goal,
        lang: language
      });
      const scoreLine = id
        ? `<b>Skor makan: ${mealScore.score}/100</b>${mealScore.reasons[0] ? ` · ${escapeHtml(mealScore.reasons[0].text)}` : ''}`
        : `<b>Meal score: ${mealScore.score}/100</b>${mealScore.reasons[0] ? ` · ${escapeHtml(mealScore.reasons[0].text)}` : ''}`;
      const message = [
        `<b>${mealCheckLabel(language)}</b> · ${result.dateKey}`, portions,
        result.items.some((item) => item.evidence?.kind === 'reference' && item.evidence.source === 'TKPI') &&
          `<a href="${foodSourceUrls.TKPI}">TKPI</a> · ${id ? 'Resep penjual bisa berbeda.' : 'Vendor recipes can vary.'}`,
        `${id ? 'Perkiraan porsi' : 'Estimated serving'} · ${result.calories} ${id ? 'kkal' : 'kcal'} · ${result.proteinG} g protein`,
        scoreLine,
        range, result.basedOnPartialDiary
          ? (id ? 'Catatan hari ini belum ditandai lengkap. Sisa target memakai catatan makan.' : 'Today is not marked complete. The remaining target uses recorded intake.')
          : fitCopy,
        `${id ? 'Setelah makan berdasarkan catatan hari ini' : 'After eating, based on today’s logs'} · ${after} · ${result.afterProteinG} g ${id ? 'protein tersisa' : 'protein left'}`,
        `${id ? 'Setengah porsi' : 'Half serving'} · ${result.half.calories} ${id ? 'kkal' : 'kcal'} · ${result.half.proteinG} g protein`,
        !result.loggedCount && (id ? 'Belum ada makanan tercatat hari ini.' : 'No meals have been logged today.'),
        result.aiNote ? escapeHtml(result.aiNote) : '',
        result.clarification ? `${escapeHtml(result.clarification)} ${id ? 'Ketik /canieat diikuti nama makanan dan rincian itu untuk cek ulang.' :
          'Use /canieat with the dish and that detail to check again.'}` : '',
        result.checkIngredients && (id ? 'Untuk alergi atau pantangan, cek bahan dan cara penyajiannya.' : 'For allergies or exclusions, check ingredients and preparation.')
      ].filter(Boolean).join('\n');
      const keyboard = new InlineKeyboard().text(id ? 'Catat porsi penuh' : 'Log full serving', `mc:save:f:${result.id}`)
        .text(id ? 'Catat ½ porsi' : 'Log half serving', `mc:save:h:${result.id}`);
      if (message.length > 4000) {
        await ctx.api.deleteMessage(ctx.chat.id, status.message_id).catch(() => {});
        await sendSplitHtml(ctx, message, keyboard);
      } else {
        await ctx.api.editMessageText(ctx.chat.id, status.message_id, message, { ...html, reply_markup: keyboard });
      }
    } catch (error) {
      const errMsg = error instanceof EvidenceInputError || error instanceof AiQuotaExceededError
        ? error.message : (id ? 'Makanan belum bisa dicek. Coba lagi.' : 'Could not check this meal. Try again.');
      await ctx.api.editMessageText(ctx.chat.id, status.message_id, errMsg).catch(() => ctx.reply(errMsg));
    }
  };

  bot.command('canieat', async (ctx) => { await check(ctx, ctx.match.trim()); });
  bot.callbackQuery('mc:prompt', async (ctx) => {
    await ctx.answerCallbackQuery();
    if (ctx.chat?.type === 'private') await check(ctx, '');
  });
  bot.on(['message:text', 'message:photo', 'message:document'], async (ctx, next) => {
    const replied = ctx.message.reply_to_message;
    if (ctx.chat.type !== 'private' || replied?.from?.id !== ctx.me.id ||
      !Object.values(checkPrompts).some((prompt) => replied.text === prompt || replied.text?.startsWith(`${prompt}\n`)) &&
      !Object.values(menuPrompts).some((prompt) => replied.text?.startsWith(`${prompt}\n`))) { await next(); return; }
    const document = ctx.message.document;
    const image = ctx.message.photo?.at(-1) ?? (document?.mime_type?.startsWith('image/') ? document : undefined);
    await check(ctx, (ctx.message.text ?? ctx.message.caption ?? '').trim(), image);
  });
  bot.callbackQuery(/^mc:save:(f|h):([\w-]{1,48})$/, async (ctx) => {
    if (ctx.chat?.type !== 'private') { await ctx.answerCallbackQuery(); return; }
    const user = await repo.getUser(await repo.resolveAccountId('telegram', String(ctx.from.id)));
    if (!user || user.onboardingStep !== 'done') { await ctx.answerCallbackQuery(); return; }
    const id = user.language === 'id';
    const log = await repo.confirmMealCheck(user.telegramId, ctx.match[2], ctx.match[1] === 'h' ? .5 : 1,
      getLocalDateKey(new Date(), user.timezone));
    if (!log) { await ctx.answerCallbackQuery({ text: id ? 'Cek ulang makanan ini sebelum mencatat.' : 'Check the meal again before logging it.' }); return; }
    if (user.growthVisit) await repo.markGrowthConversion(user.telegramId, 'activated')
      .catch(() => console.warn('[Kalre] Could not record Telegram activation.'));
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(id ? `Tercatat · ${log.dateKey} · ${log.totals.calories} kkal · ${log.totals.proteinG} g protein`
      : `Logged · ${log.dateKey} · ${log.totals.calories} kcal · ${log.totals.proteinG} g protein`);
  });
}
