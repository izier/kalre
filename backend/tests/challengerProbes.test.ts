import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApiApp } from '../src/api/server.js';
import { createKalreBot, splitTelegramHtml } from '../src/bot/index.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { processDueReminders, processDueWeeklyReviews } from '../src/scheduler/jobs.js';
import { grantUserAccess, revokeUserAccess } from '../src/services/access.js';
import {
  buildQuotaStatus,
  rollQuotaWindows,
  TRIAL_AI_LIMIT
} from '../src/services/aiQuota.js';
import {
  buildBpomBarcodeProduct,
  isValidGs1Barcode,
  validateBarcodeMacros
} from '../src/services/barcode.js';
import { targetSuggestion } from '../src/services/coaching.js';
import { GeminiService, type GeminiClientLike } from '../src/services/gemini.js';
import { getLocalDateKey, shiftDateKey } from '../src/services/nutrition.js';
import { groundFoodEstimate } from '../src/services/referenceFoods.js';
import { createStarsInvoicePayload } from '../src/services/stars.js';
import type { UserProfile } from '../src/types/domain.js';

const BOT_TOKEN = '123456:TEST-TOKEN';

function makeUser(id: string, overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    telegramId: id,
    firstName: 'Test',
    language: 'id',
    timezone: 'Asia/Jakarta',
    gender: 'male',
    age: 28,
    heightCm: 175,
    weightKg: 72,
    targetWeightKg: 66,
    activityLevel: 'moderate',
    goal: 'lose',
    dietaryPreferences: '',
    targets: {
      method: 'eer-2023',
      bmr: 1650,
      tdee: 2400,
      calories: 1900,
      proteinG: 100,
      carbsG: 220,
      fatG: 53,
      fiberG: 27
    },
    reminders: {
      enabled: true,
      weeklyEnabled: true,
      breakfast: '07:30',
      lunch: '12:30',
      dinner: '19:00',
      eveningCheckin: '21:00',
      weeklyReviewDay: 0,
      weeklyReviewTime: '20:00',
      lastSent: {}
    },
    onboardingStep: 'done',
    telegramChatStarted: true,
    chatMode: 'default',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides
  };
}

function makeBot(repo: MemoryRepository, generateContent?: GeminiClientLike['models']['generateContent']) {
  const calls: Array<{ method: string; payload: Record<string, unknown> }> = [];
  const gemini = new GeminiService({
    enableCache: false,
    client: {
      models: {
        generateContent: generateContent ?? (async () => ({ text: '{}' }))
      }
    }
  });
  const bot = createKalreBot({
    botToken: BOT_TOKEN,
    repo,
    gemini,
    webappUrl: 'https://kalre.web.app',
    adminIds: [],
    defaultAccessMode: 'open',
    starsProPrice: 150,
    starsProDays: 30
  });
  bot.botInfo = {
    id: 999000,
    is_bot: true,
    first_name: 'Kalre',
    username: 'kalre_bot',
    can_join_groups: false,
    can_read_all_group_messages: false,
    supports_inline_queries: false,
    can_connect_to_business: false,
    has_main_web_app: true,
    has_topics_enabled: false,
    allows_users_to_create_topics: false,
    can_manage_bots: false,
    supports_join_request_queries: false
  };
  let seq = 100;
  bot.api.config.use(async (_prev, method, payload) => {
    const data = (payload ?? {}) as Record<string, unknown>;
    calls.push({ method, payload: data });
    if (method === 'sendMessage') {
      return {
        ok: true,
        result: {
          message_id: ++seq,
          chat: { id: data.chat_id, type: 'private' },
          date: 1,
          text: String(data.text ?? '')
        } as never
      };
    }
    return { ok: true, result: true as never };
  });
  return { bot, calls };
}

describe('Challenger Gate 2 Probes — R1-R3 Regression & Boundary Suite', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // --- REPRODUCED BUG 1: mealPlanGeneration omits user.timezone ---
  it('FAIL-1: POST /api/meal-plan rolls quota in user.timezone instead of resetting monthly/daily usage at Jakarta midnight', async () => {
    vi.useFakeTimers();
    // 2026-12-31T18:00:00Z = 2026-12-31 13:00 America/New_York, but 2027-01-01 01:00 Asia/Jakarta
    vi.setSystemTime(new Date('2026-12-31T18:00:00.000Z'));

    const repo = new MemoryRepository();
    const userId = 'ny-tz-bypass';
    await repo.upsertUser(makeUser(userId, {
      timezone: 'America/New_York',
      goal: 'maintain',
      dietaryPreferences: '',
      targets: { method: 'eer-2023', bmr: 1650, tdee: 2400, calories: 2400, proteinG: 120, carbsG: 270, fatG: 67, fiberG: 34 }
    }));
    await grantUserAccess({ repo, telegramId: userId, days: 30, source: 'manual' });

    await repo.consumeAiQuota(userId, () => ({
      userId,
      trialUsed: 0,
      dayKey: '2026-12-31',
      dayUsed: 39,
      dayFeatures: { food_text: 39 },
      monthKey: '2026-12',
      monthUsed: 399,
      monthFeatures: { food_text: 399 },
      burstWindowStartMs: Date.now() - 120_000,
      burstCount: 0,
      updatedAt: new Date().toISOString()
    }));

    const gemini = new GeminiService({
      enableCache: false,
      client: {
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              days: [{
                meals: [
                  { mealType: 'breakfast', title: 'Oats', description: 'Oats 80g', proteinG: 30, carbsG: 67, fatG: 17, fiberG: 8 },
                  { mealType: 'lunch', title: 'Chicken Rice', description: 'Chicken 150g rice 200g', proteinG: 30, carbsG: 67, fatG: 17, fiberG: 8 },
                  { mealType: 'dinner', title: 'Salmon', description: 'Salmon 150g', proteinG: 30, carbsG: 68, fatG: 17, fiberG: 9 },
                  { mealType: 'snack', title: 'Yogurt', description: 'Yogurt 150g', proteinG: 30, carbsG: 68, fatG: 16, fiberG: 9 }
                ]
              }],
              summaryNote: 'Balanced'
            })
          })
        }
      }
    });

    const api = request(createApiApp({
      repo, gemini, botToken: BOT_TOKEN, devUserId: userId, defaultAccessMode: 'invite_only', nodeEnv: 'test'
    }));

    await api.post('/api/meal-plan').send({ period: 'daily' }).expect(201);
    const quotaAfter = await repo.getAiQuota(userId);
    expect(quotaAfter?.dayKey).toBe('2026-12-31');
    expect(quotaAfter?.monthKey).toBe('2026-12');
    expect(quotaAfter?.dayUsed).toBe(40);
    expect(quotaAfter?.monthUsed).toBe(400);
  });

  // --- REPRODUCED BUG 2: compareMenuChoices fallback bypasses per-call quota ---
  it('FAIL-2: compareMenuChoices fallback must enforce quota per fallback call and not bypass remaining=1', async () => {
    const repo = new MemoryRepository();
    const userId = 'cmp-fallback-bypass';
    await repo.upsertUser(makeUser(userId));

    // Consume 14 of 15 trial checks so only 1 AI check remains
    await repo.consumeAiQuota(userId, () => ({
      userId,
      trialUsed: 14,
      dayKey: getLocalDateKey(new Date(), 'Asia/Jakarta'),
      dayUsed: 14,
      dayFeatures: { food_text: 14 },
      monthKey: getLocalDateKey(new Date(), 'Asia/Jakarta').slice(0, 7),
      monthUsed: 14,
      monthFeatures: { food_text: 14 },
      burstWindowStartMs: Date.now() - 120_000,
      burstCount: 0,
      updatedAt: new Date().toISOString()
    }));

    let generateCalls = 0;
    const gemini = new GeminiService({
      enableCache: false,
      client: {
        models: {
          generateContent: async ({ contents }) => {
            generateCalls += 1;
            const prompt = String(contents);
            if (prompt.includes('SAME context')) {
              return { text: 'NOT_VALID_JSON' };
            }
            return {
              text: JSON.stringify({
                kind: 'meal',
                food: {
                  items: [{ name: 'Hidangan X', portion: '1 porsi', estimatedGrams: 200, proteinG: 20, carbsG: 30, fatG: 10 }],
                  aiNote: ''
                }
              })
            };
          }
        }
      }
    });

    const api = request(createApiApp({
      repo, gemini, botToken: BOT_TOKEN, devUserId: userId, defaultAccessMode: 'open', nodeEnv: 'test'
    }));

    await api.post('/api/meal-comparison').send({
      requestId: 'cmp-fb-probe',
      choices: [
        { label: 'Ayam Spesial 1', priceIdr: 20000, available: true },
        { label: 'Ayam Spesial 2', priceIdr: 25000, available: true },
        { label: 'Ayam Spesial 3', priceIdr: 30000, available: true }
      ]
    });

    // With only 1 quota remaining, batch failure must not trigger 3 extra unbilled Gemini calls (4 total)
    expect(generateCalls).toBeLessThanOrEqual(1);
  });

  // --- REPRODUCED BUG 3: Stars pre_checkout_query misses username-revoked users ---
  it('FAIL-3: Stars pre_checkout_query rejects users revoked by username before first Telegram login', async () => {
    const repo = new MemoryRepository();
    await revokeUserAccess({ repo, identifier: 'revoked_alice' });

    const { bot, calls } = makeBot(repo);
    const payload = createStarsInvoicePayload(4444, 30, 150, BOT_TOKEN);

    await bot.handleUpdate({
      update_id: 401,
      pre_checkout_query: {
        id: 'pcq-username-revoked',
        from: { id: 4444, is_bot: false, first_name: 'Alice', username: 'revoked_alice', language_code: 'en' },
        currency: 'XTR',
        total_amount: 150,
        invoice_payload: payload
      }
    });

    expect(calls.find((c) => c.method === 'answerPreCheckoutQuery')?.payload).toMatchObject({
      ok: false
    });
  });

  // --- REPRODUCED BUG 4a: Scheduler daily reminder midnight wraparound double-send ---
  it('FAIL-4a: processDueReminders does not send a 23:55 reminder twice at 23:55 and 00:02 next day', async () => {
    const repo = new MemoryRepository();
    await repo.upsertUser(makeUser('sched-wrap-1', {
      timezone: 'Asia/Jakarta',
      reminders: {
        enabled: true,
        weeklyEnabled: false,
        breakfast: '07:30',
        lunch: '12:30',
        dinner: '19:00',
        eveningCheckin: '23:55',
        weeklyReviewDay: 0,
        weeklyReviewTime: '20:00',
        lastSent: {}
      }
    }));

    const sent: string[] = [];
    const sendFn = async (id: string) => { sent.push(id); return true; };

    // 23:55 WIB on 2026-12-16
    const night1 = await processDueReminders(repo, sendFn, new Date('2026-12-16T16:55:00.000Z'));
    // 00:02 WIB on 2026-12-17 (7 minutes later)
    const afterMidnight = await processDueReminders(repo, sendFn, new Date('2026-12-16T17:02:00.000Z'));
    // 23:55 WIB on 2026-12-17 (next night)
    const night2 = await processDueReminders(repo, sendFn, new Date('2026-12-17T16:55:00.000Z'));

    expect(night1).toBe(1);
    expect(afterMidnight).toBe(0);
    expect(night2).toBe(1);
  });

  // --- REPRODUCED BUG 4b: Scheduler Sunday 23:55 weekly review missed at Monday 00:02 + bad timezone ---
  it('FAIL-4b: processDueWeeklyReviews and GET /api/dashboard handle Sunday 23:55 wraparound and invalid user timezone gracefully', async () => {
    const repo = new MemoryRepository();
    await repo.upsertUser(makeUser('sched-week-wrap', {
      timezone: 'Asia/Jakarta',
      reminders: {
        enabled: true,
        weeklyEnabled: true,
        breakfast: '07:30',
        lunch: '12:30',
        dinner: '19:00',
        eveningCheckin: '21:00',
        weeklyReviewDay: 0, // Sunday
        weeklyReviewTime: '23:55',
        lastSent: {}
      }
    }));
    await repo.upsertUser(makeUser('bad-tz-user', {
      timezone: 'Mars/Olympus',
      reminders: {
        enabled: true,
        weeklyEnabled: true,
        breakfast: '07:30',
        lunch: '12:30',
        dinner: '19:00',
        eveningCheckin: '21:00',
        weeklyReviewDay: 0,
        weeklyReviewTime: '20:00',
        lastSent: {}
      }
    }));

    // Monday 2026-12-14 00:02 WIB (7 min after Sunday 23:55)
    const delivered: string[] = [];
    await processDueWeeklyReviews(repo, async (id) => { delivered.push(id); return true; }, new Date('2026-12-13T17:02:00.000Z'));
    expect(delivered).toContain('sched-week-wrap');

    // Sunday 20:00 WIB for invalid-timezone user should fall back to DEFAULT_TIMEZONE rather than throwing in coachingWeek / dashboard
    const deliveredBadTz: string[] = [];
    await processDueWeeklyReviews(repo, async (id) => { deliveredBadTz.push(id); return true; }, new Date('2026-12-13T13:00:00.000Z'));
    expect(deliveredBadTz).toContain('bad-tz-user');

    const api = request(createApiApp({
      repo, gemini: new GeminiService({}), botToken: BOT_TOKEN, devUserId: 'bad-tz-user', defaultAccessMode: 'open', nodeEnv: 'test'
    }));
    await api.get('/api/dashboard').expect(200);
  });

  // --- REPRODUCED BUG 5: splitTelegramHtml splits inside HTML tags ---
  it('FAIL-5: splitTelegramHtml preserves balanced HTML tags across 4000-char chunks', () => {
    const longHtml = `<b>Ringkasan</b>\n<i>${'Kalori seimbang '.repeat(350)}</i>`;
    const chunks = splitTelegramHtml(longHtml, 4000);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect((chunk.match(/<i>/g) ?? []).length).toBe((chunk.match(/<\/i>/g) ?? []).length);
      expect((chunk.match(/<b>/g) ?? []).length).toBe((chunk.match(/<\/b>/g) ?? []).length);
    }
  });

  // --- REPRODUCED BUG 6: Skipped QuickSetup charges AI quota on text activity log then 422s ---
  it('FAIL-6: QuickSetup skipped profile does not burn AI quota before failing profile check on POST /api/activities', async () => {
    const repo = new MemoryRepository();
    const api = request(createApiApp({
      repo,
      gemini: new GeminiService({
        enableCache: false,
        client: { models: { generateContent: async () => ({ text: JSON.stringify({ name: 'Lari', activityKey: 'jog' }) }) } }
      }),
      botToken: BOT_TOKEN,
      verifyWebToken: async () => ({ uid: 'skip-act-uid', email: 'skip@example.com', email_verified: true }),
      defaultAccessMode: 'invite_only',
      nodeEnv: 'test'
    }));
    const auth = { Authorization: 'Bearer tok' };

    await api.post('/api/profile/onboard').set(auth).send({ skipped: true }).expect(201);
    await api.post('/api/activities').set(auth).send({ text: 'lari 30 menit' }).expect(422);

    const acct = await api.get('/api/account').set(auth).expect(200);
    expect(acct.body.aiQuota?.used).toBe(0);
  });

  // --- PASSING BOUNDARY PROBES (captured as permanent regression tests) ---
  it('PASS-1: concurrent runWebAi at remaining=1 only allows 1 request and rejects the rest with 429', async () => {
    const repo = new MemoryRepository();
    const userId = 'conc-runwebai';
    await repo.upsertUser(makeUser(userId));
    await repo.consumeAiQuota(userId, () => ({
      userId,
      trialUsed: 14,
      dayKey: getLocalDateKey(new Date(), 'Asia/Jakarta'),
      dayUsed: 14,
      dayFeatures: { food_text: 14 },
      monthKey: getLocalDateKey(new Date(), 'Asia/Jakarta').slice(0, 7),
      monthUsed: 14,
      monthFeatures: { food_text: 14 },
      burstWindowStartMs: Date.now() - 120_000,
      burstCount: 0,
      updatedAt: new Date().toISOString()
    }));

    const gemini = new GeminiService({
      enableCache: false,
      client: {
        models: {
          generateContent: async () => {
            await new Promise((r) => setTimeout(r, 20));
            return {
              text: JSON.stringify({
                items: [{ name: 'Hidangan Unik', portion: '1 porsi', estimatedGrams: 200, proteinG: 20, carbsG: 30, fatG: 10 }],
                aiNote: ''
              })
            };
          }
        }
      }
    });

    const api = request(createApiApp({
      repo, gemini, botToken: BOT_TOKEN, devUserId: userId, defaultAccessMode: 'open', nodeEnv: 'test'
    }));

    const results = await Promise.all([
      api.post('/api/logs').send({ text: 'hidangan satu' }),
      api.post('/api/logs').send({ text: 'hidangan dua' }),
      api.post('/api/logs').send({ text: 'hidangan tiga' })
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 429, 429]);
    expect((await repo.getAiQuota(userId))?.trialUsed).toBe(TRIAL_AI_LIMIT);
  });

  it('PASS-2: DST rollover in America/New_York, GS1 check-digit edge cases, BPOM scaling & groundFoodEstimate mixed plates', () => {
    const q1 = rollQuotaWindows(null, 'dst', new Date('2026-03-09T03:59:00.000Z'), 'America/New_York');
    q1.dayUsed = 5;
    const q2 = rollQuotaWindows(q1, 'dst', new Date('2026-03-09T04:01:00.000Z'), 'America/New_York');
    expect(q1.dayKey).toBe('2026-03-08');
    expect(q2.dayKey).toBe('2026-03-09');
    expect(q2.dayUsed).toBe(0);
    expect(buildQuotaStatus(q2, undefined, false, new Date('2026-03-09T04:01:00.000Z'), 'America/New_York').remaining).toBe(TRIAL_AI_LIMIT);

    // Leading-zero UPC-A & EAN-13, EAN-8, UPC-E
    expect(isValidGs1Barcode('036000291452')).toBe(true);
    expect(isValidGs1Barcode('0036000291452')).toBe(true);
    expect(isValidGs1Barcode('96385074')).toBe(true);
    expect(isValidGs1Barcode('04252614')).toBe(true);
    expect(isValidGs1Barcode('036000291453')).toBe(false);

    // Corrupt macros rejected
    expect(validateBarcodeMacros({ calories: Number.NaN, proteinG: 5, carbsG: 10, fatG: 2 })).toBeNull();
    expect(validateBarcodeMacros({ calories: 450, proteinG: 40, carbsG: 40, fatG: 30 })).toBeNull();
    expect(validateBarcodeMacros({ calories: 200, proteinG: 0, carbsG: 2, fatG: 0 })).toBeNull();

    // BPOM servingsPerPack & per100g normalization
    const bpom = buildBpomBarcodeProduct('8992761139018', {
      productName: 'Mi Instan',
      servingLabel: '1 bungkus (85 g)',
      servingGrams: 85,
      servingsPerPack: 2.5,
      calories: 380,
      proteinG: 8,
      carbsG: 54,
      fatG: 14,
      fiberG: 2,
      sugarG: 4
    });
    expect(bpom?.servingsPerPack).toBe(2.5);
    expect(bpom?.per100g.calories).toBe(447);

    // Mixed Indonesian plate + duplicate unstated cooking oil suppressed + unmatched item
    const grounded = groundFoodEstimate([
      { name: 'Nasi putih', portion: '1 centong', calories: 999, proteinG: 1, carbsG: 1, fatG: 1, evidence: { kind: 'estimate' } },
      { name: 'Ayam goreng', portion: '1 potong (100 g)', calories: 500, proteinG: 10, carbsG: 10, fatG: 40, evidence: { kind: 'estimate', estimatedGrams: 100 } },
      { name: 'Minyak goreng', portion: '1 sdm', calories: 200, proteinG: 0, carbsG: 0, fatG: 20, evidence: { kind: 'estimate' } },
      { name: 'Lauk Misterius', portion: '100 g', calories: 180, proteinG: 12, carbsG: 8, fatG: 10, evidence: { kind: 'estimate', estimatedGrams: 100 } }
    ], 'id');
    expect(grounded.items).toHaveLength(3);
    expect(grounded.items[0].calories).toBe(130);
    expect(grounded.items[1].calories).toBe(248);
    expect(grounded.items[2].evidence).toMatchObject({ kind: 'estimate', estimatedGrams: 100 });

    // Explicit gram-stated cooking oil stays preserved
    const explicitOil = groundFoodEstimate([
      { name: 'Ayam goreng', portion: '1 potong (100 g)', calories: 248, proteinG: 25, carbsG: 2, fatG: 15, evidence: { kind: 'estimate', estimatedGrams: 100 } },
      { name: 'Minyak goreng', portion: '15 g', calories: 132, proteinG: 0, carbsG: 0, fatG: 15, evidence: { kind: 'estimate', estimatedGrams: 15 } }
    ], 'id');
    expect(explicitOil.items).toHaveLength(2);
    expect(explicitOil.items[1].calories).toBe(133);
  });

  it('PASS-3: lose-goal floor at 1500/1200 and Telegram /repeat >10 ql-* entries under 64-byte callback_data with cache eviction', async () => {
    const repo = new MemoryRepository();
    const today = getLocalDateKey(new Date(), 'Asia/Jakarta');
    const yesterday = shiftDateKey(today, -1);

    const maleAtFloor = makeUser('floor-m', {
      gender: 'male',
      goal: 'lose',
      targetUpdatedAt: `${shiftDateKey(today, -20)}T00:00:00.000Z`,
      targets: { method: 'eer-2023', bmr: 1700, tdee: 2400, calories: 1500, proteinG: 100, carbsG: 150, fatG: 50, fiberG: 21 }
    });
    const weights = [14, 12, 10, 8, 6, 4, 2, 1].map((d) => ({
      dateKey: shiftDateKey(today, -d),
      loggedAt: `${shiftDateKey(today, -d)}T08:00:00.000Z`,
      weightKg: 80
    }));
    const logs = [1, 2, 3, 4, 5, 6].flatMap((d) => ['lunch', 'dinner'].map((mealType, idx) => ({
      id: `f-${d}-${idx}`,
      telegramId: 'floor-m',
      dateKey: shiftDateKey(today, -d),
      loggedAt: `${shiftDateKey(today, -d)}T12:00:00.000Z`,
      source: 'webapp' as const,
      mealType: mealType as 'lunch' | 'dinner',
      rawInput: 'meal',
      items: [],
      totals: { calories: 750, proteinG: 50, carbsG: 75, fatG: 25, fiberG: 10 },
      multiplier: 1,
      status: 'confirmed' as const
    })));
    expect(targetSuggestion(maleAtFloor, weights, logs, today)).toBeNull();

    // /repeat with 120 concurrent users & >10 ql-* entries
    for (let u = 0; u < 120; u += 1) {
      const uid = String(10000 + u);
      await repo.upsertUser(makeUser(uid));
      const count = u === 0 ? 12 : 10;
      for (let j = 0; j < count; j += 1) {
        const longId = `ql-${String(u).padStart(4, '0')}${String(j).padStart(2, '0')}${'a'.repeat(58)}-0`;
        await repo.createFoodLog(uid, {
          telegramId: uid,
          dateKey: yesterday,
          loggedAt: `${yesterday}T12:${String(j).padStart(2, '0')}:00.000Z`,
          source: 'webapp',
          mealType: 'lunch',
          rawInput: 'Nasi Goreng 🔥',
          items: [{ name: `Nasi Goreng Spesial 🍛 #${j}`, portion: '1 porsi', calories: 450, proteinG: 15, carbsG: 60, fatG: 16 }],
          totals: { calories: 450, proteinG: 15, carbsG: 60, fatG: 16, fiberG: 2 },
          multiplier: 1,
          status: 'confirmed'
        }, longId);
      }
    }

    const { bot, calls } = makeBot(repo);
    for (let u = 0; u < 120; u += 1) {
      const uid = 10000 + u;
      await bot.handleUpdate({
        update_id: 5000 + u,
        message: {
          message_id: 1,
          date: 1,
          from: { id: uid, is_bot: false, first_name: 'U' },
          chat: { id: uid, type: 'private' },
          text: '/repeat',
          entities: [{ type: 'bot_command', offset: 0, length: 7 }]
        }
      });
    }
    const user0Msg = calls.find((c) => c.method === 'sendMessage' && c.payload.chat_id === 10000);
    const buttons = ((user0Msg?.payload.reply_markup as { inline_keyboard: Array<Array<{ callback_data: string }>> })?.inline_keyboard ?? []).flat();
    expect(buttons.length).toBeGreaterThanOrEqual(8);
    expect(Math.max(...buttons.map((b) => Buffer.byteLength(b.callback_data, 'utf8')))).toBeLessThanOrEqual(64);
  });
});
