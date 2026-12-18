import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { createKalreBot } from '../src/bot/index.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { normalizeDishCacheKey } from '../src/services/aiCache.js';
import { TRIAL_AI_LIMIT } from '../src/services/aiQuota.js';
import { calculateAiCostUsd, summarizeAiUsage } from '../src/services/aiUsage.js';
import { GeminiService, type GeminiClientLike } from '../src/services/gemini.js';
import { calculateDailyTargets } from '../src/services/nutrition.js';
import type { UserProfile } from '../src/types/domain.js';
import { buildSignedInitData } from './telegramAuth.test.js';

const BOT_TOKEN = '123456:TEST-TOKEN';

const sampleProfile = {
  firstName: 'Rani',
  language: 'id' as const,
  timezone: 'Asia/Jakarta',
  gender: 'female' as const,
  age: 27,
  heightCm: 162,
  weightKg: 60,
  targetWeightKg: 56,
  goal: 'lose' as const,
  activityLevel: 'light' as const
};

describe('AI usage metering, caching, and fair-use quotas', () => {
  it('computes token costs accurately including thinking tokens and flags missing usage', () => {
    const missing = calculateAiCostUsd('gemini-3.5-flash-lite', undefined);
    expect(missing).toEqual({
      promptTokens: 0,
      outputTokens: 0,
      thoughtsTokens: 0,
      cachedTokens: 0,
      usageMissing: true,
      costUsd: null
    });

    const zero = calculateAiCostUsd('gemini-3.5-flash-lite', {
      promptTokenCount: 0,
      candidatesTokenCount: 0
    });
    expect(zero.usageMissing).toBe(false);
    expect(zero.costUsd).toBe(0);

    // 1,000 prompt + 500 candidates + 500 thoughts on gemini-3.5-flash-lite ($0.30 / $2.50)
    const metered = calculateAiCostUsd('gemini-3.5-flash-lite', {
      promptTokenCount: 1000,
      candidatesTokenCount: 500,
      thoughtsTokenCount: 500
    });
    expect(metered.usageMissing).toBe(false);
    expect(metered.costUsd).toBeCloseTo(0.0028, 8);
  });

  it('caches repeated generic dish estimates at $0 cost and bypasses cache on personal cues', async () => {
    const events: Parameters<NonNullable<ConstructorParameters<typeof GeminiService>[0]['onUsage']>>[0][] = [];
    const generateContent = vi.fn<GeminiClientLike['models']['generateContent']>(async () => ({
      text: JSON.stringify({
        mealTypeSuggestion: 'lunch',
        items: [{ name: 'Ayam geprek', portion: '1 porsi', proteinG: 28, carbsG: 45, fatG: 22, fiberG: 2 }],
        aiNote: 'Estimasi standar.'
      }),
      usageMetadata: { promptTokenCount: 400, candidatesTokenCount: 150, thoughtsTokenCount: 50 }
    }));

    const gemini = new GeminiService({
      client: { models: { generateContent } },
      onUsage: (ev) => { events.push(ev); }
    });

    const first = await gemini.estimateFoodFromText({ text: '  Ayam   Geprek ', language: 'id' });
    const second = await gemini.estimateFoodFromText({ text: 'ayam geprek', language: 'id' });
    expect(first.items[0].name).toBe('Ayam geprek');
    expect(second.items[0].name).toBe('Ayam geprek');
    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(events).toHaveLength(2);
    expect(events[0].cacheHit).toBe(false);
    expect(events[0].costUsd).toBeGreaterThan(0);
    expect(events[1].cacheHit).toBe(true);
    expect(events[1].costUsd).toBe(0);

    expect(normalizeDishCacheKey({ text: 'ayam geprek kemarin', language: 'id', forMealCheck: false })).toBeNull();
  });

  it('caps 7-day trial users at 15 AI checks while allowing reference foods and exposes admin usage telemetry', async () => {
    const repo = new MemoryRepository();
    let callIdx = 0;
    const generateContent = vi.fn<GeminiClientLike['models']['generateContent']>(async () => {
      callIdx += 1;
      return {
        text: JSON.stringify({
          mealTypeSuggestion: 'lunch',
          items: [{ name: `Hidangan ${callIdx}`, portion: '1 porsi', proteinG: 20, carbsG: 40, fatG: 12, fiberG: 3 }],
          aiNote: ''
        }),
        usageMetadata: { promptTokenCount: 600, candidatesTokenCount: 200, thoughtsTokenCount: 40 }
      };
    });

    const gemini = new GeminiService({
      client: { models: { generateContent } },
      onUsage: (ev) => repo.recordAiUsage(ev)
    });

    const app = createApiApp({
      repo,
      gemini,
      botToken: BOT_TOKEN,
      adminIds: ['1001'],
      defaultAccessMode: 'invite_only',
      nodeEnv: 'production',
      verifyWebToken: async (token) => ({ uid: token, email_verified: true })
    });

    const trialAuth = { Authorization: 'Bearer trial-user' };
    await request(app).post('/api/profile/onboard').set(trialAuth).send(sampleProfile).expect(201);

    // Exhaust 15 AI calls across distinct dishes (bypassing cache by unique dish names, and spacing burst via mock or >10? wait: burst limit is 10/min!)
    // Use 10 calls, verify burst limit triggers on 11th in same minute, then advance/reset burst window directly in repo to test 15-call trial cap!
    for (let i = 1; i <= 10; i++) {
      await request(app).post('/api/logs').set(trialAuth).send({ text: `menu unik ke ${i}` }).expect(201);
    }

    // 11th call within 60s hits burst rate limit (429)
    const burst = await request(app).post('/api/logs').set(trialAuth).send({ text: 'menu unik ke 11' }).expect(429);
    expect(burst.body.code).toBe('AI_QUOTA_EXCEEDED');
    expect(burst.body.reason).toBe('burst_limit');

    // Reset burst window timestamp to simulate waiting 1 minute, then consume remaining 5 trial calls
    await repo.consumeAiQuota('web_dHJpYWwtdXNlcg', (q) => q && { ...q, burstWindowStartMs: Date.now() - 120_000, burstCount: 0 });
    for (let i = 11; i <= TRIAL_AI_LIMIT; i++) {
      await request(app).post('/api/logs').set(trialAuth).send({ text: `menu unik ke ${i}` }).expect(201);
    }

    const acct = await request(app).get('/api/account').set(trialAuth).expect(200);
    expect(acct.body.aiQuota).toMatchObject({ isTrial: true, used: TRIAL_AI_LIMIT, limit: TRIAL_AI_LIMIT, remaining: 0 });

    // 16th AI call hits trial_limit (429)
    const capped = await request(app).post('/api/logs').set(trialAuth).send({ text: 'menu unik ke 16' }).expect(429);
    expect(capped.body.code).toBe('AI_QUOTA_EXCEEDED');
    expect(capped.body.reason).toBe('trial_limit');

    // Deterministic TKPI weighed food still works at 0 AI cost even when trial AI quota is exhausted!
    const refRes = await request(app).post('/api/logs').set(trialAuth).send({ text: '150 g nasi putih + 80 g rendang sapi' }).expect(201);
    expect(refRes.body.items[0].evidence.kind).toBe('reference');

    // Cached generic dish also works without hitting Gemini again (assuming at least one prior call cached)
    await repo.consumeAiQuota('web_dHJpYWwtdXNlcg', (q) => q && { ...q, trialUsed: 0, burstCount: 0 });
    await request(app).post('/api/logs').set(trialAuth).send({ text: 'soto ayam' }).expect(201);
    await repo.consumeAiQuota('web_dHJpYWwtdXNlcg', (q) => q && { ...q, trialUsed: TRIAL_AI_LIMIT, burstCount: 0 });
    await request(app).post('/api/logs').set(trialAuth).send({ text: 'soto ayam' }).expect(201);

    // Admin AI usage summary reflects recorded calls and cache hits
    const adminInit = buildSignedInitData(BOT_TOKEN, { id: 1001, first_name: 'Admin' });
    const aiReport = await request(app).get('/api/admin/ai-usage').set('X-Telegram-Init-Data', adminInit).expect(200);
    expect(aiReport.body.totalCalls).toBe(17);
    expect(aiReport.body.cacheHits).toBe(1);
    expect(aiReport.body.missingUsageCount).toBe(0);
    expect(aiReport.body.activeUsersWithAi).toBe(1);
    expect(aiReport.body.medianUserCostUsd).toBeGreaterThan(0);
    expect(aiReport.body.byChannel.web.calls).toBe(17);
  });

  it('enforces AI quota gracefully in Telegram bot handlers', async () => {
    const repo = new MemoryRepository();
    const telegramId = '505';
    const profile: UserProfile = {
      telegramId,
      firstName: 'Budi',
      language: 'id',
      timezone: 'Asia/Jakarta',
      age: 30,
      gender: 'male',
      weightKg: 72,
      heightCm: 175,
      activityLevel: 'moderate',
      goal: 'maintain',
      targets: calculateDailyTargets({ age: 30, gender: 'male', weightKg: 72, heightCm: 175, activityLevel: 'moderate', goal: 'maintain' }),
      reminders: { enabled: false, breakfast: '07:30', lunch: '12:30', dinner: '19:00', eveningCheckin: '21:00', weeklyReviewDay: 0, weeklyReviewTime: '20:00', lastSent: {} },
      onboardingStep: 'done',
      chatMode: 'consult',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    await repo.upsertUser(profile);
    await repo.claimTrial({
      id: `id_${telegramId}`,
      telegramId,
      status: 'active',
      source: 'trial',
      expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    // Pre-fill trial quota to limit
    await repo.consumeAiQuota(telegramId, () => ({
      userId: telegramId,
      trialUsed: TRIAL_AI_LIMIT,
      dayKey: new Date().toISOString().slice(0, 10),
      dayUsed: 1,
      dayFeatures: {},
      monthKey: new Date().toISOString().slice(0, 7),
      monthUsed: 1,
      monthFeatures: {},
      burstWindowStartMs: Date.now() - 120_000,
      burstCount: 0,
      updatedAt: new Date().toISOString()
    }));

    const generateContent = vi.fn<GeminiClientLike['models']['generateContent']>();
    const gemini = new GeminiService({ client: { models: { generateContent } } });
    const bot = createKalreBot({
      botToken: BOT_TOKEN,
      repo,
      gemini,
      webappUrl: 'https://kalre.web.app',
      adminIds: [],
      defaultAccessMode: 'invite_only',
      starsProPrice: 150,
      starsProDays: 30
    });
    bot.botInfo = {
      id: 99, is_bot: true, first_name: 'Kalre', username: 'kalre_test', can_join_groups: false,
      can_read_all_group_messages: false, supports_guest_queries: false, supports_inline_queries: false,
      needs_inline_query_location: false, can_connect_to_business: false, has_main_web_app: false,
      has_topics_enabled: false, allows_users_to_create_topics: false, has_topic_sidebar: false,
      can_manage_bots: false, supports_join_request_queries: false
    };
    const replies: string[] = [];
    bot.api.config.use(async (_prev, method, payload) => {
      const p = payload as { text?: string };
      if ((method === 'sendMessage' || method === 'editMessageText') && p.text) replies.push(p.text);
      return { ok: true, result: { message_id: replies.length } as never };
    });

    await bot.handleUpdate({
      update_id: 1,
      message: {
        message_id: 10,
        date: 1,
        chat: { id: 505, type: 'private', first_name: 'Budi' },
        from: { id: 505, is_bot: false, first_name: 'Budi', language_code: 'id' },
        text: 'Berapa protein harian yang cocok untuk saya?'
      }
    });

    expect(generateContent).not.toHaveBeenCalled();
    expect(replies.at(-1)).toContain('15 pemeriksaan AI');
  });

  it('aggregates median and p90 cost metrics across trial and active users', () => {
    const summary = summarizeAiUsage(
      [
        {
          id: '1', userId: 'u1', channel: 'web', feature: 'food_text', model: 'gemini-3.5-flash-lite',
          promptTokens: 500, outputTokens: 150, thoughtsTokens: 0, cachedTokens: 0, usageMissing: false,
          costUsd: 0.001, latencyMs: 300, cacheHit: false, createdAt: new Date().toISOString()
        },
        {
          id: '2', userId: 'u2', channel: 'telegram', feature: 'consult', model: 'gemini-3.5-flash-lite',
          promptTokens: 800, outputTokens: 200, thoughtsTokens: 0, cachedTokens: 0, usageMissing: false,
          costUsd: 0.005, latencyMs: 500, cacheHit: false, createdAt: new Date().toISOString()
        },
        {
          id: '3', userId: 'u3', channel: 'web', feature: 'food_text', model: 'gemini-3.5-flash-lite',
          promptTokens: 0, outputTokens: 0, thoughtsTokens: 0, cachedTokens: 0, usageMissing: false,
          costUsd: 0.010, latencyMs: 0, cacheHit: true, createdAt: new Date().toISOString()
        }
      ],
      [
        { id: 'id_u1', telegramId: 'u1', status: 'active', source: 'trial', expiresAt: null, createdAt: '', updatedAt: '' },
        { id: 'id_u2', telegramId: 'u2', status: 'active', source: 'stars', expiresAt: null, createdAt: '', updatedAt: '' }
      ]
    );
    expect(summary.activeUsersWithAi).toBe(3);
    expect(summary.medianUserCostUsd).toBe(0.005);
    expect(summary.p90UserCostUsd).toBe(0.01);
    expect(summary.medianTrialCostUsd).toBe(0.001);
  });
});
