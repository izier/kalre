import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { createKalreBot } from '../src/bot/index.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { extractStatedFoodNutrition, validateStatedFoodNutrition } from '../src/services/foodOverrides.js';
import { GeminiService, type GeminiClientLike } from '../src/services/gemini.js';
import { calculateDailyTargets, getLocalDateKey } from '../src/services/nutrition.js';
import { reportedWorkoutFromText } from '../src/services/reportedActivity.js';
import type { UserProfile } from '../src/types/domain.js';

const BOT_TOKEN = '123456:TEST-TOKEN';
const TG_ID = '7777';
const TZ = 'Asia/Jakarta';

function makeUser(): UserProfile {
  const now = new Date().toISOString();
  const base = { age: 28, gender: 'female', heightCm: 160, weightKg: 58, activityLevel: 'moderate', goal: 'lose' } as const;
  return {
    ...base,
    telegramId: TG_ID,
    firstName: 'Sari',
    language: 'id',
    timezone: TZ,
    targets: calculateDailyTargets(base),
    reminders: {
      enabled: false, breakfast: '07:00', lunch: '12:00', dinner: '19:00',
      eveningCheckin: '21:00', weeklyReviewDay: 0, weeklyReviewTime: '20:00', lastSent: {}
    },
    createdAt: now,
    updatedAt: now,
    onboardingStep: 'done',
    chatMode: 'default'
  };
}

describe('User-reported calories, macros, and flexible input scenarios', () => {
  it('parses user-stated calories & macros across natural formats without mistaking gram weights', () => {
    expect(extractStatedFoodNutrition('roti coklat 40g 150kkal')).toEqual({ calories: 150 });
    expect(extractStatedFoodNutrition('150 kcal roti coklat')).toEqual({ calories: 150 });
    expect(extractStatedFoodNutrition('es kopi susu (180 kalori)')).toEqual({ calories: 180 });
    expect(extractStatedFoodNutrition('protein bar 200kkal 20g protein 18g karbo 5g lemak')).toEqual({
      calories: 200, proteinG: 20, carbsG: 18, fatG: 5
    });
    expect(extractStatedFoodNutrition('roti coklat 40g')).toBeNull();
    expect(extractStatedFoodNutrition('berapa kalori roti coklat?')).toBeNull();
  });

  it.each([
    ['pizza 1,200 kcal', { calories: 1200 }],
    ['susu 1.200 kkal', { calories: 1200 }],
    ['pizza kcal: 1.200,25', { calories: 1200 }],
    ['pizza 1 200 kcal', { calories: 1200 }],
    ['milk 125,5 kcal', { calories: 126 }],
    ['drink 500 kcal / 2,092 kJ', { calories: 500 }],
    ['drink 2,092 kJ', { calories: 500 }],
    ['1 protein bar 210 kcal', { calories: 210 }],
    ['150g protein bar 230 kcal', { calories: 230 }],
    ['protein bar protein: 20 g carbs: 18 g fat: 5 g 200 kcal', { calories: 200, proteinG: 20, carbsG: 18, fatG: 5 }],
    ['protein 20 g carbs 18 g fat 5 g 200 kcal', { calories: 200, proteinG: 20, carbsG: 18, fatG: 5 }],
    ['bar 200 kcal, protein: 20, carbs: 18, fat: 5', { calories: 200, proteinG: 20, carbsG: 18, fatG: 5 }],
    ['bar 200 kcal, protein 20, carbs 18, fat 5', { calories: 200, proteinG: 20, carbsG: 18, fatG: 5 }],
    ['protein bar 200kkal 20g protein 18g karbo 5g lemak', { calories: 200, proteinG: 20, carbsG: 18, fatG: 5 }],
    ['protein bar 200kkal P:20,5g K:18g L:5g', { calories: 200, proteinG: 20.5, carbsG: 18, fatG: 5 }],
    ['yogurt 200 kcal + roti 150 kcal', { calories: 350 }],
    ['yogurt 200 kcal, roti 150 kcal', { calories: 350 }],
    ['2 bars 150 kcal each', { calories: 300 }],
    ['1,5 porsi yogurt 100 kkal per porsi', { calories: 150 }],
    ['susu 2 kemasan 100 kkal per kemasan', { calories: 200 }],
    ['200 g eaten, 100 kcal per 100 g', { calories: 200 }],
    ['200 g oats, 100 kcal / 100 g', { calories: 200 }],
    ['oats 200 g (per 100 g: 100 kcal, protein: 5 g)', { calories: 200, proteinG: 10 }]
  ])('interprets %s', (input, expected) => {
    expect(extractStatedFoodNutrition(input)).toEqual(expected);
  });

  it.each([
    'pizza 1,20,0 kcal',
    'pizza 200–300 kcal',
    'pizza 200 or 300 kcal',
    'pizza 1, 200 kcal',
    'pizza -300 kcal',
    'pizza 11,000 kcal',
    'yogurt 100 kcal per 100 g',
    'susu 150 kcal per serving',
    '2 packs 150 kcal per serving, 500 kcal per pack',
    'bread 200 kcal (300 kcal)',
    'protein: 10 g protein: 20 g'
  ])('requires clarification for %s', (input) => {
    expect(() => validateStatedFoodNutrition(input, 'en')).toThrow();
    expect(extractStatedFoodNutrition(input)).toBeNull();
  });

  it('honors user-typed calories ("roti coklat 40g 150kkal") across Telegram chat and food revisions', async () => {
    const repo = new MemoryRepository();
    await repo.upsertUser(makeUser());

    // Even when Gemini estimates macros summing to 148 kcal (4*3 + 4*25 + 9*4), user's 150 kkal wins.
    const generateContent = vi.fn<GeminiClientLike['models']['generateContent']>(async () => ({
      text: JSON.stringify({
        intent: 'food_log',
        food: {
          mealTypeSuggestion: 'snack',
          items: [{ name: 'Roti coklat', portion: '40g', proteinG: 3, carbsG: 25, fatG: 4, fiberG: 0 }],
          aiNote: 'Asumsi roti coklat komersial 40g.'
        }
      })
    }));
    const gemini = new GeminiService({ client: { models: { generateContent } } });
    const bot = createKalreBot({
      repo, gemini, botToken: BOT_TOKEN, webappUrl: '', adminIds: [],
      defaultAccessMode: 'open', starsProPrice: 150, starsProDays: 30
    });
    bot.botInfo = {
      id: 123, is_bot: true, first_name: 'Kalre', username: 'kalre_test_bot',
      can_join_groups: false, can_read_all_group_messages: false, supports_guest_queries: false,
      supports_inline_queries: false, needs_inline_query_location: false, can_connect_to_business: false,
      has_main_web_app: false, has_topics_enabled: false, allows_users_to_create_topics: false,
      has_topic_sidebar: false, can_manage_bots: false, supports_join_request_queries: false
    };

    const messages: Array<{ method: string; payload: unknown }> = [];
    let msgId = 100;
    bot.api.config.use(async (_prev, method, payload) => {
      messages.push({ method, payload });
      return { ok: true, result: { message_id: msgId++ } as never };
    });

    await bot.handleUpdate({
      update_id: 1,
      message: {
        message_id: 50,
        chat: { id: 7777, type: 'private', first_name: 'Sari' },
        date: 1,
        from: { id: 7777, is_bot: false, first_name: 'Sari', language_code: 'id' },
        text: 'roti coklat 40g 150kkal'
      }
    } as never);

    const today = getLocalDateKey(new Date(), TZ);
    const logs = await repo.listFoodLogsByDateRange(TG_ID, today, today, false);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.totals.calories).toBe(150);
    expect(logs[0]?.items[0]?.calories).toBe(150);

    // Pure calorie revision via Reply to bot card updates without extra Gemini calls
    const callCountBeforeRevise = generateContent.mock.calls.length;
    await bot.handleUpdate({
      update_id: 2,
      message: {
        message_id: 51,
        reply_to_message: { message_id: logs[0]!.messageId! },
        chat: { id: 7777, type: 'private', first_name: 'Sari' },
        date: 2,
        from: { id: 7777, is_bot: false, first_name: 'Sari', language_code: 'id' },
        text: 'ubah jadi 180 kkal'
      }
    } as never);

    expect(generateContent.mock.calls.length).toBe(callCountBeforeRevise);
    const updated = await repo.getFoodLog(TG_ID, logs[0]!.id);
    expect(updated?.totals.calories).toBe(180);
  });

  it.each(['en', 'id'] as const)('saves the corrected totals and keeps ambiguous nutrition out of the %s diary', async (language) => {
    const repo = new MemoryRepository();
    const fixture = (name: string) => ({ name, portion: '1 serving', proteinG: 9, carbsG: 27, fatG: 8 });
    const generateContent = vi.fn<GeminiClientLike['models']['generateContent']>(async (args) => {
      const prompt = typeof args.contents === 'string' ? args.contents : '';
      if (prompt.startsWith('Estimate nutrition for these')) {
        return { text: JSON.stringify({
          choices: [{ items: [fixture('Pizza')] }, { items: [fixture('Susu')] }]
        }) };
      }
      const items = prompt.includes('yogurt 200 kcal + roti 150 kcal')
        ? [fixture('Roti'), fixture('Yogurt')] : [fixture('Sample food')];
      const food = { items, aiNote: '' };
      return { text: JSON.stringify(prompt.includes('Return kind meal') ? { kind: 'meal', food } : food) };
    });
    const gemini = new GeminiService({ client: { models: { generateContent } } });
    const app = createApiApp({ repo, gemini, botToken: BOT_TOKEN,
      verifyWebToken: async (token) => ({ uid: token, email_verified: true }) });
    const auth = { Authorization: 'Bearer nutrition-qa-' + language };
    await request(app).post('/api/profile/onboard').set(auth).send({
      firstName: 'Sari', language, timezone: TZ, gender: 'female',
      age: 28, heightCm: 160, weightKg: 58, targetWeightKg: 54, goal: 'lose', activityLevel: 'moderate'
    }).expect(201);
    const add = (text: string) => request(app).post('/api/logs').set(auth).send({ text });
    const kcal = language === 'en' ? 'pizza 1,200 kcal' : 'susu 1.200 kkal';
    expect((await add(kcal).expect(201)).body.totals.calories).toBe(1200);
    const previousCalls = generateContent.mock.calls.length;
    const macros = await add('protein bar 200 kcal\nprotein: 20 g\ncarbs: 18 g\nfat: 5 g').expect(201);
    expect(macros.body.totals).toMatchObject({ calories: 200, proteinG: 20, carbsG: 18, fatG: 5 });
    expect(generateContent).toHaveBeenCalledTimes(previousCalls);
    const mixed = await add('yogurt 200 kcal + roti 150 kcal').expect(201);
    expect(mixed.body.totals.calories).toBe(350);
    expect(mixed.body.items).toMatchObject([{ name: 'Roti', calories: 150 }, { name: 'Yogurt', calories: 200 }]);
    expect((await add('2 bars 150 kcal each').expect(201)).body.items[0]).toMatchObject({
      calories: 300, portion: '2 bars'
    });
    expect((await add('200 g eaten, 100 kcal per 100 g').expect(201)).body.items[0]).toMatchObject({
      calories: 200, portion: '200 g'
    });

    const checksBeforeRejection = generateContent.mock.calls.length;
    const ambiguous = 'yogurt 100 kcal per 100 g';
    const rejected = await add(ambiguous).expect(422);
    expect(rejected.body.error).toMatch(language === 'id' ? /Berapa banyak/ : /How much did you eat/);
    await request(app).patch('/api/logs/' + macros.body.id).set(auth).send({ correction: ambiguous }).expect(422);
    await request(app).post('/api/meal-check').set(auth).send({ text: ambiguous }).expect(422);
    expect(generateContent).toHaveBeenCalledTimes(checksBeforeRejection);
    const check = await request(app).post('/api/meal-check').set(auth).send({ text: 'susu 2 kemasan 100 kkal per kemasan' }).expect(200);
    expect(check.body.calories).toBe(200);
    await request(app).post('/api/meal-check/' + check.body.id + '/log').set(auth).send({ portion: 1 }).expect(200);
    const compare = await request(app).post('/api/meal-comparison').set(auth).send({
      requestId: 'label-comparison',
      menuContext: 'The sampler is a separate 900 kcal dish.',
      choices: [
        { label: 'Pizza', details: '1,200 kcal', priceIdr: 20000, available: true },
        { label: 'Susu', details: '2 kemasan 100 kkal per kemasan', priceIdr: 15000, available: true }
      ]
    }).expect(200);
    expect(compare.body.choices.map((row: { estimate: { calories: number } }) => row.estimate.calories))
      .toEqual([1200, 200]);
    const refreshed = await request(app).get('/api/dashboard').set(auth).expect(200);
    expect(refreshed.body.todayLogs.map((log: { totals: { calories: number } }) => log.totals.calories))
      .toEqual([1200, 200, 350, 300, 200, 200]);
  });

  it('honors user calories in app meal quick-log, batch-log, manual macros, meal-check, and patch refine', async () => {
    const repo = new MemoryRepository();
    const generateContent = vi.fn<GeminiClientLike['models']['generateContent']>(async (args) => {
      const contents = typeof args.contents === 'string' ? args.contents : '';
      const food = {
        mealTypeSuggestion: 'snack',
        items: [{ name: 'Roti coklat', portion: '40g', proteinG: 3, carbsG: 25, fatG: 4, fiberG: 0 }],
        aiNote: ''
      };
      return {
        text: JSON.stringify(contents.includes('Return kind meal') ? { kind: 'meal', food } : food)
      };
    });
    const gemini = new GeminiService({ client: { models: { generateContent } } });
    const app = createApiApp({
      repo,
      gemini,
      botToken: BOT_TOKEN,
      adminIds: [],
      verifyWebToken: async (token) => ({ uid: token, email_verified: true })
    });

    const auth = { Authorization: 'Bearer sari-web' };
    await request(app).post('/api/profile/onboard').set(auth).send({
      firstName: 'Sari', language: 'id', timezone: TZ, gender: 'female',
      age: 28, heightCm: 160, weightKg: 58, targetWeightKg: 54, goal: 'lose', activityLevel: 'moderate'
    }).expect(201);

    // 1. App quick log ("roti coklat 40g 150kkal") -> exact 150
    const quick = await request(app).post('/api/logs').set(auth).send({ text: 'roti coklat 40g 150kkal' }).expect(201);
    expect(quick.body.totals.calories).toBe(150);

    // 2. App Meal Check ("roti coklat 40g 150kkal") -> exact 150
    const check = await request(app).post('/api/meal-check').set(auth).send({ text: 'roti coklat 40g 150kkal' }).expect(200);
    expect(check.body.calories).toBe(150);

    // 3. App full manual nutrition ("protein bar 210kkal 20g protein 20g karbo 5g lemak") -> 0 Gemini calls
    const beforeManual = generateContent.mock.calls.length;
    const manual = await request(app).post('/api/logs').set(auth)
      .send({ text: 'protein bar 210kkal 20g protein 20g karbo 5g lemak' })
      .expect(201);
    expect(generateContent.mock.calls.length).toBe(beforeManual);
    expect(manual.body.totals).toMatchObject({ calories: 210, proteinG: 20, carbsG: 20, fatG: 5 });

    // 4. App catalog entry + user kcal override ("1 centong nasi putih 120kkal") -> 0 Gemini calls & 120 kcal
    const overrideCatalog = await request(app).post('/api/logs').set(auth)
      .send({ text: '1 centong nasi putih 120kkal' })
      .expect(201);
    expect(generateContent.mock.calls.length).toBe(beforeManual);
    expect(overrideCatalog.body.totals.calories).toBe(120);

    // 5. App PATCH refine ("jadikan 225 kkal")
    const refined = await request(app).patch(`/api/logs/${quick.body.id}`).set(auth)
      .send({ correction: 'jadikan 225 kkal' })
      .expect(200);
    expect(refined.body.totals.calories).toBe(225);
  });

  it('recognizes flexible app & Telegram activity formats (reversed order, calories-only, Indonesian sports, revisions)', async () => {
    expect(reportedWorkoutFromText('lari 30 menit 300 kkal')).toMatchObject({ name: 'lari', durationMin: 30, caloriesBurned: 300 });
    expect(reportedWorkoutFromText('lari 300kkal 30 menit')).toMatchObject({ name: 'lari', durationMin: 30, caloriesBurned: 300 });
    expect(reportedWorkoutFromText('gym: 45mnt (280 kal)')).toMatchObject({ name: 'gym', durationMin: 45, caloriesBurned: 280 });
    expect(reportedWorkoutFromText('lari 250 kkal')).toMatchObject({ name: 'lari', durationMin: 30, caloriesBurned: 250 });

    const repo = new MemoryRepository();
    const generateContent = vi.fn<GeminiClientLike['models']['generateContent']>(async () => ({
      text: JSON.stringify({ name: 'Futsal', activityKey: 'futsal_soccer' })
    }));
    const gemini = new GeminiService({ client: { models: { generateContent } } });
    const app = createApiApp({
      repo,
      gemini,
      botToken: BOT_TOKEN,
      adminIds: [],
      verifyWebToken: async (token) => ({ uid: token, email_verified: true })
    });
    const auth = { Authorization: 'Bearer fit-user' };
    await request(app).post('/api/profile/onboard').set(auth).send({
      firstName: 'Bima', language: 'id', timezone: TZ, gender: 'male',
      age: 30, heightCm: 175, weightKg: 70, targetWeightKg: 68, goal: 'lose', activityLevel: 'moderate'
    }).expect(201);

    // Zero-AI smartwatch / calories-first activity logging
    const calFirst = await request(app).post('/api/activities').set(auth)
      .send({ text: 'lari 300kkal 30 menit' })
      .expect(201);
    expect(generateContent).not.toHaveBeenCalled();
    expect(calFirst.body).toMatchObject({ durationMin: 30, caloriesBurned: 300 });

    // Calories-only activity logging ("gym 250 kal")
    const calOnly = await request(app).post('/api/activities').set(auth)
      .send({ text: 'gym 250 kal' })
      .expect(201);
    expect(generateContent).not.toHaveBeenCalled();
    expect(calOnly.body.caloriesBurned).toBe(250);

    // Indonesian sport ("futsal 1 jam") via Compendium 2024
    const futsal = await request(app).post('/api/activities').set(auth)
      .send({ text: 'futsal 1 jam' })
      .expect(201);
    expect(futsal.body.durationMin).toBe(60);
    expect(futsal.body.caloriesBurned).toBeGreaterThan(400);

    // Calorie revision on existing activity ("ubah jadi 340 kkal")
    const revised = await gemini.refineActivityEstimate({
      existing: calFirst.body,
      correction: 'ubah jadi 340 kkal',
      weightKg: 70,
      age: 30,
      language: 'id'
    });
    expect(revised.caloriesBurned).toBe(340);
    expect(revised.durationMin).toBe(30);
  });
});
