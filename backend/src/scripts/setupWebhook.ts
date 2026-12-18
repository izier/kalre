import { fileURLToPath } from 'node:url';
import { Bot, GrammyError, InputFile } from 'grammy';
import { syncBotCommands } from '../bot/index.js';
import { KALRE_BOT_USERNAME, KALRE_WEBAPP_URL } from '../config/brand.js';
import { loadLocalEnv, readEnv } from '../config/env.js';
import { isTelegramWebhookSecret } from '../services/telegramAuth.js';

async function main() {
  loadLocalEnv();
  const env = readEnv();
  if (!env.TELEGRAM_BOT_TOKEN) {
    throw new Error('TELEGRAM_BOT_TOKEN is required');
  }
  if (!isTelegramWebhookSecret(env.TELEGRAM_WEBHOOK_SECRET)) {
    throw new Error('TELEGRAM_WEBHOOK_SECRET must contain 1–256 letters, digits, underscores, or hyphens');
  }
  const legacy = process.argv.includes('--legacy');
  const webappUrl = legacy ? 'https://nutriku-app.web.app' : KALRE_WEBAPP_URL;
  const expectedBot = legacy ? 'nutriku_bot' : KALRE_BOT_USERNAME;
  const bot = new Bot(env.TELEGRAM_BOT_TOKEN);
  const { username } = await bot.api.getMe();
  if (username?.toLowerCase() !== expectedBot) {
    throw new Error(`Expected @${expectedBot}, received ${username ?? 'a bot without a username'}`);
  }

  const webhookUrl = `${webappUrl}/telegram/webhook`;
  if (!legacy) {
    const [health, webhook] = await Promise.all([
      fetch(`${webappUrl}/api/health`, { signal: AbortSignal.timeout(15_000) }),
      fetch(webhookUrl, { method: 'POST', signal: AbortSignal.timeout(15_000) })
    ]);
    const api = health.ok ? await health.json() as { service?: string } : null;
    if (api?.service !== 'kalre-api' || webhook.status !== 401) {
      throw new Error('Kalre Hosting must serve the deployed API and authenticated webhook before setup');
    }
    const logo = fileURLToPath(new URL('../../../image/logo-telegram.jpg', import.meta.url));
    await bot.api.setMyName('Kalre');
    await bot.api.setMyName('Kalre', { language_code: 'id' });
    await bot.api.setMyShortDescription('Track meals, activity, and nutrition goals with Kalre.');
    await bot.api.setMyShortDescription('Catat makan, aktivitas, dan target nutrisi bersama Kalre.', { language_code: 'id' });
    await bot.api.setMyProfilePhoto({ type: 'static', photo: new InputFile(logo) });
    await syncBotCommands(bot, webappUrl);
  }
  await bot.api.setWebhook(webhookUrl, {
    secret_token: env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ['message', 'callback_query', 'pre_checkout_query']
  });

  const info = await bot.api.getWebhookInfo();
  if (info.url !== webhookUrl) throw new Error('Telegram did not report the configured webhook URL');
  console.log(`Webhook registered for @${username}`, {
    url: info.url,
    pending_update_count: info.pending_update_count,
    last_error_message: info.last_error_message || null
  });
}

main().catch((err) => {
  console.error('Webhook setup failed.', err instanceof GrammyError ? `Telegram ${err.error_code}` : err instanceof Error ? err.message : '');
  process.exit(1);
});
