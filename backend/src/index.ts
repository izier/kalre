import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiApp } from './api/server.js';
import { createKalreBot, syncBotCommands } from './bot/index.js';
import { loadLocalEnv, readEnv } from './config/env.js';
import { FirestoreRepository } from './db/firestoreRepo.js';
import { MemoryRepository } from './db/memoryRepo.js';
import type { KalreRepository } from './db/repository.js';
import { scheduledAccess, startScheduler } from './scheduler/jobs.js';
import { parseAdminIds } from './services/access.js';
import { GeminiService } from './services/gemini.js';
import { MidtransSandbox } from './services/midtransSandbox.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webappDistDir = path.resolve(__dirname, '../../webapp/dist');

async function main() {
  loadLocalEnv();
  const env = readEnv();
  const repo: KalreRepository = env.USE_MEMORY_DB
    ? new MemoryRepository()
    : new FirestoreRepository(env);

  const adminIds = parseAdminIds(env.ADMIN_TELEGRAM_IDS);

  console.log(
    `[Kalre] Database: ${env.USE_MEMORY_DB ? 'In-Memory (demo mode)' : 'Cloud Firestore'}`
  );
  console.log(
    `[Kalre] Access Mode: ${env.ACCESS_MODE} | Admins: ${adminIds.length}`
  );

  const gemini = new GeminiService({
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_MODEL,
    photoModel: env.GEMINI_PHOTO_MODEL,
    consultModel: env.GEMINI_CONSULT_MODEL,
    planModel: env.GEMINI_PLAN_MODEL,
    repo,
    onUsage: (event) => repo.recordAiUsage(event)
  });

  const app = createApiApp({
    repo,
    gemini,
    botToken: env.TELEGRAM_BOT_TOKEN,
    adminIds,
    defaultAccessMode: env.ACCESS_MODE,
    starsPass: { amount: env.STARS_PRO_PRICE, days: env.STARS_PRO_DAYS },
    devUserId: env.DEV_TELEGRAM_USER_ID || undefined,
    nodeEnv: env.NODE_ENV,
    ...(env.NODE_ENV !== 'production' && env.MIDTRANS_SANDBOX_SERVER_KEY &&
      (env.USE_MEMORY_DB || /^(localhost|127\.0\.0\.1):\d+$/.test(env.FIRESTORE_EMULATOR_HOST)) &&
      { sandbox: new MidtransSandbox(env.MIDTRANS_SANDBOX_SERVER_KEY) }),
    webappDistDir
  });

  const server = app.listen(env.PORT, () => {
    console.log(`[Kalre] API & Mini App server listening on http://localhost:${env.PORT}`);
  });

  let bot: ReturnType<typeof createKalreBot> | null = null;
  let schedulerTask: ReturnType<typeof startScheduler> | null = null;

  if (env.TELEGRAM_BOT_TOKEN) {
    bot = createKalreBot({
      botToken: env.TELEGRAM_BOT_TOKEN,
      repo,
      gemini,
      webappUrl: env.WEBAPP_URL,
      adminIds,
      defaultAccessMode: env.ACCESS_MODE,
      starsProPrice: env.STARS_PRO_PRICE,
      starsProDays: env.STARS_PRO_DAYS
    });

    await syncBotCommands(bot, env.WEBAPP_URL).catch((err) => {
      console.warn('[Kalre] Could not sync bot commands:', err);
    });

    schedulerTask = startScheduler(repo, async (telegramId, html, keyboard) => {
      await bot!.api.sendMessage(telegramId, html, { parse_mode: 'HTML', reply_markup: keyboard });
    }, scheduledAccess(repo, adminIds, env.ACCESS_MODE));

    bot.start({
      onStart: (botInfo) => {
        console.log(`[Kalre] Telegram bot @${botInfo.username} started`);
      }
    });
  } else {
    console.warn('[Kalre] TELEGRAM_BOT_TOKEN not set — running API server only.');
  }

  const shutdown = async () => {
    schedulerTask?.stop();
    await bot?.stop();
    server.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[Kalre] Fatal startup error:', err);
  process.exit(1);
});
