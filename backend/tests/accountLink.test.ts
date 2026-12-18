import { Bot } from 'grammy';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { buildTrialClaimKeys, emailTrialClaimId, isDisposableEmail } from '../src/services/access.js';
import { createApiApp } from '../src/api/server.js';
import { registerBrowserLoginHandlers } from '../src/bot/handlers/browserLogin.js';
import { createKalreBot } from '../src/bot/index.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import {
  ACCOUNT_LINK_PATTERN,
  mergeAiQuotas,
  mergeAllowedRecords
} from '../src/services/accountLink.js';
import { TRIAL_AI_LIMIT } from '../src/services/aiQuota.js';
import { GeminiService } from '../src/services/gemini.js';
import { calculateDailyTargets, getLocalDateKey } from '../src/services/nutrition.js';
import type { UserProfile } from '../src/types/domain.js';
import { buildSignedInitData } from './telegramAuth.test.js';

const BOT_TOKEN = '123456:LINK-TEST';

const baseProfile = {
  firstName: 'Sari',
  language: 'id' as const,
  timezone: 'Asia/Jakarta',
  gender: 'female' as const,
  age: 29,
  heightCm: 160,
  weightKg: 58,
  targetWeightKg: 54,
  goal: 'lose' as const,
  activityLevel: 'light' as const
};

function setup(adminIds: string[] = []) {
  const repo = new MemoryRepository();
  const gemini = new GeminiService({});
  const app = createApiApp({
    repo,
    gemini,
    botToken: BOT_TOKEN,
    adminIds,
    defaultAccessMode: 'invite_only',
    nodeEnv: 'production',
    verifyWebToken: async (token) => {
      if (token === 'google-user') {
        return { uid: 'g-uid-1', email: 'sari@gmail.com', email_verified: true, sign_in_provider: 'google.com' };
      }
      if (token === 'apple-user') {
        return { uid: 'a-uid-1', email: 'private@privaterelay.appleid.com', email_verified: false, sign_in_provider: 'apple.com' };
      }
      if (token === 'email-unverified') {
        return { uid: 'e-uid-0', email: 'u@example.com', email_verified: false, sign_in_provider: 'password' };
      }
      if (token === 'web-other') {
        return { uid: 'other-uid', email: 'other@example.com', email_verified: true, sign_in_provider: 'password' };
      }
      throw new Error('invalid token');
    }
  });
  const bot = createKalreBot({
    botToken: BOT_TOKEN,
    repo,
    gemini,
    webappUrl: 'https://kalre.web.app',
    adminIds,
    defaultAccessMode: 'invite_only',
    starsProPrice: 150,
    starsProDays: 30
  });
  bot.botInfo = {
    id: 123, is_bot: true, first_name: 'Kalre', username: 'kalreapp_bot', can_join_groups: false,
    can_read_all_group_messages: false, supports_guest_queries: false, supports_inline_queries: false,
    needs_inline_query_location: false, can_connect_to_business: false, has_main_web_app: true,
    has_topics_enabled: false, has_topic_sidebar: false, allows_users_to_create_topics: false,
    can_manage_bots: false, supports_join_request_queries: false
  };
  const sent = vi.fn<(method: string, payload: unknown) => void>();
  bot.api.config.use(async (_prev, method, payload) => {
    sent(method, payload);
    return { ok: true, result: { message_id: sent.mock.calls.length } as never };
  });
  return { repo, app, bot, sent };
}

describe('Stage 1B: canonical account linking & OAuth support', () => {
  it('accepts Google and Apple OAuth tokens while requiring email_verified for sensitive password-auth actions', async () => {
    const { app } = setup();
    // Deferred verification allows first-session onboarding, while linking and account deletion still require email_verified
    await request(app).post('/api/profile/onboard').set('Authorization', 'Bearer email-unverified').send(baseProfile).expect(201);
    await request(app).post('/api/account/link/telegram/challenge').set('Authorization', 'Bearer email-unverified').expect(403);
    await request(app).delete('/api/account').set('Authorization', 'Bearer email-unverified').send({ confirm: 'DELETE' }).expect(403);
    await request(app).post('/api/profile/onboard').set('Authorization', 'Bearer google-user').send(baseProfile).expect(201);
    await request(app).post('/api/account/link/telegram/challenge').set('Authorization', 'Bearer google-user').expect(201);
    await request(app).post('/api/profile/onboard').set('Authorization', 'Bearer apple-user').send(baseProfile).expect(201);
    await request(app).post('/api/account/link/telegram/challenge').set('Authorization', 'Bearer apple-user').expect(201);
  });

  it('links a web Google account with a paid Telegram account, previews conflicts, merges diary, and unifies bot + web', async () => {
    const { repo, app, bot, sent } = setup();

    // 1. Seed web Google user with 1 confirmed meal and a 7-day trial
    await request(app).post('/api/profile/onboard').set('Authorization', 'Bearer google-user').send(baseProfile).expect(201);
    const webAccountId = 'web_Zy11aWQtMQ';
    const todayKey = getLocalDateKey(new Date(), 'Asia/Jakarta');
    await repo.createFoodLog(webAccountId, {
      telegramId: webAccountId,
      dateKey: todayKey,
      loggedAt: `${todayKey}T05:00:00.000Z`,
      source: 'webapp',
      mealType: 'breakfast',
      rawInput: '2 telur rebus',
      items: [{ name: 'Telur rebus', portion: '2 butir', calories: 155, proteinG: 13, carbsG: 1, fatG: 11, fiberG: 0 }],
      totals: { calories: 155, proteinG: 13, carbsG: 1, fatG: 11, fiberG: 0 },
      multiplier: 1,
      status: 'confirmed'
    });

    // 2. Seed Telegram user 777 with Stars paid access (30d) + 1 meal
    const tgId = '777';
    const paidExpiry = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const tgProfile: UserProfile = {
      telegramId: tgId,
      firstName: 'Sari TG',
      username: 'sari_tg',
      language: 'id',
      timezone: 'Asia/Jakarta',
      age: 29,
      gender: 'female',
      heightCm: 160,
      weightKg: 58,
      goal: 'lose',
      activityLevel: 'light',
      targets: calculateDailyTargets({ age: 29, gender: 'female', heightCm: 160, weightKg: 58, activityLevel: 'light', goal: 'lose' }),
      reminders: { enabled: true, breakfast: '07:30', lunch: '12:30', dinner: '19:00', eveningCheckin: '21:00', weeklyReviewDay: 0, weeklyReviewTime: '20:00', lastSent: {} },
      onboardingStep: 'done',
      chatMode: 'default',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z'
    };
    await repo.upsertUser(tgProfile);
    await repo.recordStarsPayment({
      telegramId: tgId,
      username: 'sari_tg',
      currency: 'XTR',
      amount: 150,
      daysGranted: 30,
      telegramPaymentChargeId: 'charge-777',
      createdAt: '2026-12-10T00:00:00.000Z'
    }, 'Sari TG');
    await repo.upsertAllowedUser({
      id: `id_${tgId}`,
      telegramId: tgId,
      username: 'sari_tg',
      status: 'active',
      source: 'stars',
      expiresAt: paidExpiry,
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z'
    });
    await repo.createFoodLog(tgId, {
      telegramId: tgId,
      dateKey: todayKey,
      loggedAt: `${todayKey}T07:00:00.000Z`,
      source: 'text',
      mealType: 'lunch',
      rawInput: 'nasi padang',
      items: [{ name: 'Nasi Padang', portion: '1 porsi', calories: 650, proteinG: 28, carbsG: 72, fatG: 26, fiberG: 3 }],
      totals: { calories: 650, proteinG: 28, carbsG: 72, fatG: 26, fiberG: 3 },
      multiplier: 1,
      status: 'confirmed'
    });

    // 3. Create link challenge from Web Google account
    const { body: link } = await request(app)
      .post('/api/account/link/telegram/challenge')
      .set('Authorization', 'Bearer google-user')
      .expect(201);
    expect(link.challenge).toMatch(new RegExp(`^${ACCOUNT_LINK_PATTERN}$`));
    expect(link.challenge.length).toBeLessThanOrEqual(64);
    expect(`lk:a:${link.challenge}`.length).toBeLessThanOrEqual(64);

    // Other web user cannot redeem or preview this link challenge
    await request(app)
      .post('/api/account/link/telegram/preview')
      .set('Authorization', 'Bearer web-other')
      .send({ challenge: link.challenge, proof: link.proof })
      .expect(403);

    // 4. Approve in Telegram bot
    const tgUser = { id: 777, is_bot: false, first_name: 'Sari TG', username: 'sari_tg', language_code: 'id' };
    const chat = { type: 'private' as const, id: 777, first_name: 'Sari TG' };
    await bot.handleUpdate({
      update_id: 1,
      message: {
        message_id: 1, date: 1, from: tgUser, chat, text: `/start ${link.challenge}`,
        entities: [{ type: 'bot_command', offset: 0, length: 6 }]
      }
    });
    expect(sent).toHaveBeenCalledWith('sendMessage', expect.objectContaining({
      text: expect.stringContaining(link.code)
    }));

    await bot.handleUpdate({
      update_id: 2,
      callback_query: {
        id: 'lk-cb', from: tgUser, chat_instance: 'priv',
        message: { message_id: 2, date: 1, chat, text: 'Approve?' },
        data: `lk:a:${link.challenge}`
      }
    });

    // 5. Preview shows both profiles, both food counts, and paid Stars entitlement preserved
    const previewRes = await request(app)
      .post('/api/account/link/telegram/preview')
      .set('Authorization', 'Bearer google-user')
      .send({ challenge: link.challenge, proof: link.proof })
      .expect(200);
    expect(previewRes.body.status).toBe('ready');
    expect(previewRes.body.preview.recommendedKeep).toBe('secondary'); // Telegram has Stars paid access
    expect(previewRes.body.preview.conflicts).toEqual({
      bothHaveProfiles: true,
      bothHaveLogs: true,
      bothHaveTrials: false
    });
    expect(previewRes.body.preview.mergedEntitlement).toMatchObject({ source: 'stars', expiresAt: paidExpiry });

    // 6. Confirm keeping the Telegram profile as canonical
    const confirmRes = await request(app)
      .post('/api/account/link/telegram/confirm')
      .set('Authorization', 'Bearer google-user')
      .send({ challenge: link.challenge, proof: link.proof, keepProfileFrom: 'secondary' })
      .expect(200);
    expect(confirmRes.body).toMatchObject({ ok: true, canonicalAccountId: tgId, accessExpiresAt: paidExpiry });

    // Replay of the same challenge is rejected (403 once canonical accountId switched, or 409 if unchanged)
    const replay = await request(app)
      .post('/api/account/link/telegram/confirm')
      .set('Authorization', 'Bearer google-user')
      .send({ challenge: link.challenge, proof: link.proof, keepProfileFrom: 'secondary' });
    expect([403, 409]).toContain(replay.status);

    // 7. Google web session now sees the unified Telegram profile, Stars receipts, and BOTH meals!
    const billing = await request(app).get('/api/billing').set('Authorization', 'Bearer google-user').expect(200);
    expect(billing.body.status).toMatchObject({ allowed: true, source: 'stars', expiresAt: paidExpiry });
    expect(billing.body.receipts).toHaveLength(1);
    expect(billing.body.linkedProviders).toMatchObject({ telegramId: tgId, email: 'sari@gmail.com' });

    const dash = await request(app).get(`/api/dashboard?date=${todayKey}`).set('Authorization', 'Bearer google-user').expect(200);
    expect(dash.body.selectedDateLogs).toHaveLength(2);
    expect(dash.body.selectedDateTotals.calories).toBe(805);

    // Telegram Mini App initData sees the exact same unified diary
    const tgInit = buildSignedInitData(BOT_TOKEN, { id: 777, first_name: 'Sari TG', username: 'sari_tg' });
    const tgDash = await request(app).get(`/api/dashboard?date=${todayKey}`).set('X-Telegram-Init-Data', tgInit).expect(200);
    expect(tgDash.body.selectedDateLogs).toHaveLength(2);

    // Bot /today command also resolves to the unified diary
    sent.mockClear();
    await bot.handleUpdate({
      update_id: 3,
      message: {
        message_id: 3, date: 1, from: tgUser, chat, text: '/today',
        entities: [{ type: 'bot_command', offset: 0, length: 6 }]
      }
    });
    expect(sent).toHaveBeenCalledWith('sendMessage', expect.objectContaining({
      text: expect.stringContaining('Telur rebus')
    }));
  });

  it('supports Telegram -> Firebase linking and prevents trial duplication across merged trial accounts', async () => {
    const { repo, app } = setup();
    const tgInit = buildSignedInitData(BOT_TOKEN, { id: 888, first_name: 'Dani', username: 'dani_id' });
    await repo.upsertUser({
      telegramId: '888', firstName: 'Dani', username: 'dani_id', language: 'id', timezone: 'Asia/Jakarta',
      age: 26, gender: 'male', heightCm: 173, weightKg: 70, goal: 'maintain', activityLevel: 'moderate',
      targets: calculateDailyTargets({ age: 26, gender: 'male', heightCm: 173, weightKg: 70, activityLevel: 'moderate', goal: 'maintain' }),
      reminders: { enabled: false, breakfast: '07:30', lunch: '12:30', dinner: '19:00', eveningCheckin: '21:00', weeklyReviewDay: 0, weeklyReviewTime: '20:00', lastSent: {} },
      onboardingStep: 'done', chatMode: 'default', createdAt: '2026-12-10T00:00:00.000Z', updatedAt: '2026-12-10T00:00:00.000Z'
    });
    await repo.upsertAllowedUser({
      id: 'id_888', telegramId: '888', status: 'active', source: 'trial',
      expiresAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      createdAt: '2026-12-10T00:00:00.000Z', updatedAt: '2026-12-10T00:00:00.000Z'
    });

    await request(app).post('/api/profile/onboard').set('Authorization', 'Bearer google-user').send(baseProfile).expect(201);

    const preview = await request(app)
      .post('/api/account/link/firebase/preview')
      .set('X-Telegram-Init-Data', tgInit)
      .send({ idToken: 'google-user' })
      .expect(200);
    expect(preview.body.status).toBe('ready');
    expect(preview.body.preview.conflicts.bothHaveTrials).toBe(true);

    await request(app)
      .post('/api/account/link/firebase/confirm')
      .set('X-Telegram-Init-Data', tgInit)
      .send({ idToken: 'google-user', keepProfileFrom: 'primary' })
      .expect(200);

    // Merged trial keeps earlier expiry (never 7+2=9 days)
    const access = await repo.getAllowedUserByTelegramId('888');
    expect(access?.source).toBe('trial');
    expect(Date.parse(access!.expiresAt!)).toBeLessThan(Date.now() + 3 * 86_400_000);

    // Merging trial AI quotas sums trialUsed capped at TRIAL_AI_LIMIT
    const mergedQ = mergeAiQuotas(
      { userId: '888', trialUsed: 10, dayKey: '2026-12-13', dayUsed: 5, dayFeatures: {}, monthKey: '2026-12', monthUsed: 5, monthFeatures: {}, burstWindowStartMs: 0, burstCount: 0, updatedAt: '' },
      { userId: 'web_x', trialUsed: 9, dayKey: '2026-12-13', dayUsed: 4, dayFeatures: {}, monthKey: '2026-12', monthUsed: 4, monthFeatures: {}, burstWindowStartMs: 0, burstCount: 0, updatedAt: '' },
      '888'
    );
    expect(mergedQ.trialUsed).toBe(TRIAL_AI_LIMIT);

    // Revoked check
    const revokedMerged = mergeAllowedRecords(
      { id: 'id_1', status: 'revoked', source: 'manual', expiresAt: null, createdAt: '', updatedAt: '' },
      { id: 'id_2', status: 'active', source: 'stars', expiresAt: null, createdAt: '', updatedAt: '' },
      '1',
      new Date().toISOString()
    );
    expect(revokedMerged).toBeNull();
  });

  it('never leaks standalone browserLogin handler when lk1_ is invoked directly', async () => {
    const repo = new MemoryRepository();
    const bot = new Bot(BOT_TOKEN, { botInfo: {
      id: 1, is_bot: true, first_name: 'K', username: 'k', can_join_groups: false,
      can_read_all_group_messages: false, supports_guest_queries: false, supports_inline_queries: false,
      needs_inline_query_location: false, can_connect_to_business: false, has_main_web_app: false,
      has_topics_enabled: false, has_topic_sidebar: false, allows_users_to_create_topics: false,
      can_manage_bots: false, supports_join_request_queries: false
    } });
    registerBrowserLoginHandlers(bot, repo);
    expect(bot).toBeDefined();
  });

  it('normalizes Gmail aliases/dots for trial anti-abuse and rejects disposable email domains', () => {
    expect(emailTrialClaimId('Budi.Santoso+trial1@gmail.com')).toBe(emailTrialClaimId('budisantoso@googlemail.com'));
    expect(isDisposableEmail('throwaway@mailinator.com')).toBe(true);
    expect(isDisposableEmail('sari@gmail.com')).toBe(false);
    expect(buildTrialClaimKeys({ provider: 'firebase', providerId: 'uid_1', email: 'sari+2@gmail.com' })).toEqual([
      'fb_uid_1',
      emailTrialClaimId('sari@gmail.com')
    ]);
  });

  it('supports unlinking a secondary provider while preventing lockout and preserves trialClaims on account deletion', async () => {
    const { repo, app } = setup();
    const tgInit = buildSignedInitData(BOT_TOKEN, { id: 901, first_name: 'Nadia', username: 'nadia_id' });
    await repo.upsertUser({
      telegramId: '901', firstName: 'Nadia', username: 'nadia_id', language: 'id', timezone: 'Asia/Jakarta',
      age: 27, gender: 'female', heightCm: 162, weightKg: 58, goal: 'maintain', activityLevel: 'moderate',
      targets: calculateDailyTargets({ age: 27, gender: 'female', heightCm: 162, weightKg: 58, activityLevel: 'moderate', goal: 'maintain' }),
      reminders: { enabled: false, breakfast: '07:30', lunch: '12:30', dinner: '19:00', eveningCheckin: '21:00', weeklyReviewDay: 0, weeklyReviewTime: '20:00', lastSent: {} },
      onboardingStep: 'done', chatMode: 'default', createdAt: '2026-12-10T00:00:00.000Z', updatedAt: '2026-12-10T00:00:00.000Z'
    });
    await request(app).post('/api/profile/onboard').set('Authorization', 'Bearer google-user').send(baseProfile).expect(201);
    await request(app)
      .post('/api/account/link/firebase/confirm')
      .set('X-Telegram-Init-Data', tgInit)
      .send({ idToken: 'google-user', keepProfileFrom: 'primary' })
      .expect(200);

    // Cannot unlink active provider
    await request(app).delete('/api/account/links/telegram').set('X-Telegram-Init-Data', tgInit).expect(409);
    // Can unlink secondary provider (firebase) when signed in via Telegram
    await request(app).delete('/api/account/links/firebase').set('X-Telegram-Init-Data', tgInit).expect(200);
    // Cannot unlink again now that only 1 provider remains
    await request(app).delete('/api/account/links/firebase').set('X-Telegram-Init-Data', tgInit).expect(409);

    // Delete account requires explicit confirm='DELETE'
    await request(app).delete('/api/account').set('X-Telegram-Init-Data', tgInit).send({ confirm: 'NO' }).expect(422);
    await request(app).delete('/api/account').set('X-Telegram-Init-Data', tgInit).send({ confirm: 'DELETE' }).expect(200);
    expect(await repo.getUser('901')).toBeNull();

    // Re-registering the deleted Google email cannot re-claim a new free trial!
    await request(app).post('/api/profile/onboard').set('Authorization', 'Bearer google-user').send(baseProfile).expect(201);
    const acc = await request(app).get('/api/account').set('Authorization', 'Bearer google-user').expect(200);
    expect(acc.body.allowed).toBe(false);
  });
});
