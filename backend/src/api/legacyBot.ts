import express from 'express';
import { Bot, InlineKeyboard, webhookCallback } from 'grammy';
import { KALRE_BOT_URL, KALRE_BOT_USERNAME } from '../config/brand.js';
import { authenticatedTelegramWebhook } from './telegramWebhook.js';

export function registerLegacyBotHandlers(bot: Bot, redirect: boolean): void {
  const message = (en: boolean) => {
    if (redirect) return en ? 'We’ve moved to Kalre. Open the new bot to continue.' : 'Kami sudah pindah ke Kalre. Buka bot baru untuk melanjutkan.';
    return en ? 'We’re moving to Kalre. Please try again shortly.' : 'Kami sedang pindah ke Kalre. Silakan coba lagi sebentar lagi.';
  };

  bot.on('pre_checkout_query', (ctx) => ctx.answerPreCheckoutQuery(false, message(ctx.from.language_code?.startsWith('en') === true)));
  bot.on('message:successful_payment', (ctx) => {
    console.warn('A Stars receipt arrived during migration', ctx.message.successful_payment.telegram_payment_charge_id);
    throw new Error('The legacy payment requires reconciliation before cutover');
  });
  bot.on('callback_query', (ctx) => ctx.answerCallbackQuery({
    text: message(ctx.from.language_code?.startsWith('en') === true),
    show_alert: true
  }));
  bot.on('message', async (ctx) => {
    if (ctx.chat.type !== 'private') return;
    const en = ctx.from.language_code?.startsWith('en') === true;
    const keyboard = new InlineKeyboard().url(en ? 'Open Kalre' : 'Buka Kalre', KALRE_BOT_URL);
    await ctx.reply(message(en), redirect ? { reply_markup: keyboard } : undefined);
  });
}

export function createLegacyBotApp(token: string, secret: string, redirect: boolean) {
  const app = express();
  const bot = new Bot(token);
  registerLegacyBotHandlers(bot, redirect);
  app.use(express.json({ limit: '2mb' }));
  app.post('/telegram/webhook', authenticatedTelegramWebhook(
    secret,
    webhookCallback(bot, 'express', { timeoutMilliseconds: 50_000 })
  ));
  app.use('/api', (_req, res) => {
    res.status(503).json({ error: redirect ? `Open @${KALRE_BOT_USERNAME} in Telegram.` : 'The dashboard is moving to Kalre.' });
  });
  app.get('/', (_req, res) => {
    if (redirect) res.redirect(302, KALRE_BOT_URL);
    else res.status(503).send('We’re moving to Kalre. Please try again shortly.');
  });
  return app;
}
