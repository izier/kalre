import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret, defineString } from 'firebase-functions/params';
import { GrammyError, webhookCallback } from 'grammy';
import { getAuth } from 'firebase-admin/auth';
import { createLegacyBotApp } from './api/legacyBot.js';
import { createApiApp } from './api/server.js';
import { authenticatedTelegramWebhook } from './api/telegramWebhook.js';
import { createKalreBot } from './bot/index.js';
import { KALRE_WEBAPP_URL } from './config/brand.js';
import { readEnv } from './config/env.js';
import { FirestoreRepository } from './db/firestoreRepo.js';
import { processDueReminders, processDueWeeklyReviews, scheduledAccess, type SendMessageFn } from './scheduler/jobs.js';
import { parseAdminIds } from './services/access.js';
import { GeminiService } from './services/gemini.js';
import { GUEST_INACTIVITY_DAYS } from './services/guestQuota.js';

const telegramBotToken = defineSecret('TELEGRAM_BOT_TOKEN');
const telegramWebhookSecret = defineSecret('TELEGRAM_WEBHOOK_SECRET');
const geminiApiKey = defineSecret('GEMINI_API_KEY');
const runtimeServiceAccount = defineString('APP_RUNTIME_SERVICE_ACCOUNT');
let legacyApp: ReturnType<typeof createLegacyBotApp> | undefined;

let cached:
  | {
      repo: FirestoreRepository;
      gemini: GeminiService;
      bot: ReturnType<typeof createKalreBot>;
      app: ReturnType<typeof createApiApp>;
    }
  | undefined;

function getRuntime() {
  if (cached) return cached;

  const env = readEnv();
  const repo = new FirestoreRepository(env);
  const gemini = new GeminiService({
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_MODEL,
    photoModel: env.GEMINI_PHOTO_MODEL,
    consultModel: env.GEMINI_CONSULT_MODEL,
    planModel: env.GEMINI_PLAN_MODEL,
    repo,
    onUsage: (event) => repo.recordAiUsage(event)
  });
  const adminIds = parseAdminIds(env.ADMIN_TELEGRAM_IDS);

  const app = createApiApp({
    repo,
    gemini,
    botToken: telegramBotToken.value(),
    adminIds,
    defaultAccessMode: env.ACCESS_MODE,
    starsPass: { amount: env.STARS_PRO_PRICE, days: env.STARS_PRO_DAYS },
    verifyWebToken: async (token) => {
      const decoded = await getAuth().verifyIdToken(token);
      return {
        uid: decoded.uid,
        email: decoded.email,
        email_verified: decoded.email_verified,
        sign_in_provider: decoded.firebase?.sign_in_provider
      };
    },
    nodeEnv: 'production'
  });

  const bot = createKalreBot({
    botToken: telegramBotToken.value(),
    repo,
    gemini,
    webappUrl: KALRE_WEBAPP_URL,
    adminIds,
    defaultAccessMode: env.ACCESS_MODE,
    starsProPrice: env.STARS_PRO_PRICE,
    starsProDays: env.STARS_PRO_DAYS
  });

  app.post('/telegram/webhook', authenticatedTelegramWebhook(
    telegramWebhookSecret.value(),
    webhookCallback(bot, 'express', { timeoutMilliseconds: 50_000 })
  ));

  cached = { repo, gemini, bot, app };
  return cached;
}

export const api = onRequest(
  {
    region: 'asia-southeast1',
    memory: '512MiB',
    timeoutSeconds: 60,
    invoker: 'public',
    serviceAccount: runtimeServiceAccount,
    secrets: [telegramBotToken, telegramWebhookSecret, geminiApiKey]
  },
  (req, res) => {
    const { LEGACY_BOT_MODE: legacyMode } = readEnv();
    if (legacyMode) {
      legacyApp ??= createLegacyBotApp(telegramBotToken.value(), telegramWebhookSecret.value(), legacyMode === 'redirect');
      return legacyApp(req, res);
    }
    const { app } = getRuntime();
    return app(req, res);
  }
);

export const scheduledJobs = onSchedule(
  {
    schedule: 'every 5 minutes',
    region: 'asia-southeast1',
    memory: '256MiB',
    timeoutSeconds: 60,
    serviceAccount: runtimeServiceAccount,
    secrets: [telegramBotToken, telegramWebhookSecret, geminiApiKey]
  },
  async () => {
    const env = readEnv();
    if (env.LEGACY_BOT_MODE) return;
    const { repo, bot } = getRuntime();
    const send: SendMessageFn = async (telegramId, html, keyboard) => {
      try {
        await bot.api.sendMessage(telegramId, html, { parse_mode: 'HTML', reply_markup: keyboard });
        return true;
      } catch (error) {
        if (!(error instanceof GrammyError) || error.error_code !== 403) throw error;
        const accountId = await repo.resolveAccountId('telegram', telegramId);
        await repo.updateUser(accountId, { telegramChatStarted: false });
        return false;
      }
    };
    const now = new Date();
    const eligible = scheduledAccess(repo, parseAdminIds(env.ADMIN_TELEGRAM_IDS), env.ACCESS_MODE);
    await processDueReminders(repo, send, now, eligible);
    await processDueWeeklyReviews(repo, send, now, eligible);
  }
);

export const cleanupInactiveGuests = onSchedule(
  {
    schedule: 'every 24 hours',
    region: 'asia-southeast1',
    memory: '256MiB',
    timeoutSeconds: 120,
    serviceAccount: runtimeServiceAccount
  },
  async () => {
    const env = readEnv();
    if (env.LEGACY_BOT_MODE) return;
    const repo = new FirestoreRepository(env);
    const cutoffIso = new Date(Date.now() - GUEST_INACTIVITY_DAYS * 86_400_000).toISOString();
    const inactive = await repo.listInactiveGuestUsers(cutoffIso, 100);
    for (const guest of inactive) {
      try {
        const uid = guest.firebaseUid || (guest.telegramId.startsWith('web_') ? guest.telegramId.slice(4) : undefined);
        await repo.deleteAccountData(guest.telegramId, []);
        if (uid) {
          await getAuth().deleteUser(uid).catch((err: { code?: string }) => {
            if (err?.code !== 'auth/user-not-found') {
              console.warn('[Kalre] Failed to delete inactive guest Auth user:', uid, err?.code ?? err);
            }
          });
        }
      } catch (err) {
        console.warn('[Kalre] Failed to cleanup inactive guest:', guest.telegramId, err instanceof Error ? err.message : 'Unknown');
      }
    }
  }
);
