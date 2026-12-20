import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { rollQuotaWindows, AI_RESERVATION_MS, finishAiCheck, reserveAiCheck } from '../src/services/aiQuota.js';
import { GeminiService } from '../src/services/gemini.js';
import { parseTargetWeightKg } from '../src/services/goalTarget.js';
import { shiftDateKey } from '../src/services/nutrition.js';

async function setup() {
  const repo = new MemoryRepository();
  const gemini = new GeminiService({});
  const token = 'trial-user';
  const owner = `web_${Buffer.from(token).toString('base64url')}`;
  const app = createApiApp({ repo, gemini, botToken: '123:local', defaultAccessMode: 'invite_only', nodeEnv: 'test',
    verifyWebToken: async () => ({ uid: token, email_verified: true }) });
  const auth = { Authorization: 'Bearer local-fixture' };
  const api = request(app);
  await api.post('/api/profile/onboard').set(auth).send({ firstName: 'Ayu', age: 28, gender: 'female',
    heightCm: 163, weightKg: 63, targetWeightKg: 60, activityLevel: 'light', goal: 'lose', language: 'en', timezone: 'Asia/Jakarta'
  }).expect(201);
  return { api, auth, owner, repo, gemini };
}

describe('goal direction, review coverage, and plan credits', () => {
  it('returns stable codes and the current account language on plan and comparison failures', async () => {
    const { api, auth, gemini } = await setup();
    vi.spyOn(gemini, 'generateActivityPlan').mockRejectedValue(new Error('Fixture provider failure'));
    await api.post('/api/activity-plan').set(auth).send({}).expect(500, {
      code: 'ACTIVITY_PLAN_FAILED', error: 'Could not generate activity plan. Please try again.'
    });
    await api.post('/api/meal-comparison').set(auth).send({ choices: [] }).expect(422, {
      code: 'MEAL_COMPARISON_INVALID', error: 'Check the meal choices, prices, and serving counts.'
    });
    await api.patch('/api/profile/language').set(auth).send({ language: 'id' }).expect(200);
    await api.post('/api/activity-plan').set(auth).send({}).expect(500, {
      code: 'ACTIVITY_PLAN_FAILED', error: 'Rencana aktivitas belum berhasil dibuat. Coba lagi.'
    });
    await api.post('/api/meal-comparison').set(auth).send({ choices: [] }).expect(422, {
      code: 'MEAL_COMPARISON_INVALID', error: 'Periksa pilihan makanan, harga, dan jumlah porsi.'
    });
  });

  it('rejects new contradictory goals and preserves an achieved goal after a weigh-in', async () => {
    const { api, auth, owner, repo } = await setup();
    const original = await repo.getUser(owner);
    await api.patch('/api/profile/goal').set(auth).send({ goal: 'gain', targetWeightKg: 60 }).expect(422)
      .expect(({ body }) => expect(body).toMatchObject({ code: 'GOAL_TARGET_CONFLICT', error: expect.stringContaining('Maintain weight') }));
    expect((await repo.getUser(owner))?.targets).toEqual(original?.targets);
    expect(parseTargetWeightKg('65,5')).toBe(65.5);
    expect(parseTargetWeightKg('65.5')).toBe(65.5);
    expect(parseTargetWeightKg('65,500')).toBeNull();
    await api.patch('/api/profile/goal').set(auth).send({ goal: 'gain', targetWeightKg: 65.5 }).expect(200);
    await api.post('/api/weight').set(auth).send({ weightKg: 66.2 }).expect(201);
    const reached = await repo.getUser(owner);
    expect(reached).toMatchObject({ goal: 'gain', targetWeightKg: 65.5, weightKg: 66.2 });
    expect(reached?.targets?.calories).toBe(reached?.targets?.tdee);
    await api.patch('/api/profile/goal').set(auth).send({ goal: 'gain', targetWeightKg: 65.5, goalPace: 'gentle' }).expect(200);
    await api.patch('/api/profile/goal').set(auth).send({ goal: 'maintain', targetWeightKg: null }).expect(200);
    expect((await repo.getUser(owner))?.targetWeightKg).toBeNull();
  });

  it('averages two logged days while asking for complete diaries and withholds outdated advice', async () => {
    const { api, auth, owner, repo, gemini } = await setup();
    const today = (await api.get('/api/dashboard').set(auth).expect(200)).body.todayKey;
    const previous = shiftDateKey(today, -1);
    const dayLog = (dateKey: string, calories: number) => repo.createFoodLog(owner, {
      telegramId: owner, dateKey, loggedAt: new Date().toISOString(), source: 'text', rawInput: '',
      mealType: 'lunch', status: 'confirmed', multiplier: 1, items: [],
      totals: { calories, proteinG: 6, carbsG: 10, fatG: 4, fiberG: 2 }
    });
    await dayLog(previous, 195);
    await dayLog(today, 643);
    await repo.saveDiaryDay(owner, { dateKey: today, status: 'complete', skipped: [] });
    const model = vi.spyOn(gemini, 'generateWeeklyCoachingInsight');
    const review = (await api.post('/api/reviews/generate').set(auth).expect(201)).body;
    expect(review).toMatchObject({ weekStart: shiftDateKey(today, -6), weekEnd: today, completeMealDays: 1,
      stats: { avgCalories: 419, daysLogged: 2 }, coverage: { complete: 1, unsure: 6 }, improvements: [] });
    expect(review.nextWeekFocus).toContain('incomplete days');
    expect(model).not.toHaveBeenCalled();
    for (const date of [previous, ...[2, 3, 4].map((ago) => shiftDateKey(today, -ago))]) {
      if (date !== previous) await dayLog(date, 1800);
      await repo.saveDiaryDay(owner, { dateKey: date, status: 'complete', skipped: [] });
    }
    model.mockResolvedValueOnce({ method: 'ai-coaching-v3', summary: 'Specific nutrition advice', highlights: [],
      improvements: ['Review your recorded protein'], nextWeekFocus: 'Plan one adjustment' });
    await api.post('/api/reviews/generate').set(auth).expect(201);
    expect(model).toHaveBeenCalledWith(expect.objectContaining({ stats: expect.objectContaining({ daysLogged: 5 }) }));
    await repo.saveDiaryDay(owner, { dateKey: previous, status: 'partial', skipped: [] });
    const [updated] = (await api.get('/api/reviews').set(auth).expect(200)).body;
    expect(updated).toMatchObject({ isStale: true, completeMealDays: 4, improvements: [] });
    expect(updated.nextWeekFocus).toContain('incomplete days');
  });

  it('recognizes inferred complete days (>=2 confirmed meals) in weekly review without manual diaryDays docs', async () => {
    const { api, auth, owner, repo, gemini } = await setup();
    const today = (await api.get('/api/dashboard').set(auth).expect(200)).body.todayKey;
    for (let ago = 0; ago < 5; ago++) {
      const dateKey = shiftDateKey(today, -ago);
      for (const mealType of ['lunch', 'dinner'] as const) {
        await repo.createFoodLog(owner, {
          telegramId: owner, dateKey, loggedAt: new Date().toISOString(), source: 'text', rawInput: '',
          mealType, status: 'confirmed', multiplier: 1, items: [],
          totals: { calories: 600, proteinG: 30, carbsG: 60, fatG: 20, fiberG: 6 }
        });
      }
    }
    const model = vi.spyOn(gemini, 'generateWeeklyCoachingInsight').mockResolvedValueOnce({
      method: 'ai-coaching-v3',
      summary: 'Strong 5-day consistency',
      highlights: [],
      improvements: ['Keep protein steady'],
      nextWeekFocus: 'Maintain habit'
    });
    const review = (await api.post('/api/reviews/generate').set(auth).expect(201)).body;
    expect(review.completeMealDays).toBe(5);
    expect(review.coverage.complete).toBe(5);
    expect(review.summaryMethod).toBe('ai-coaching-v3');
    expect(model).toHaveBeenCalledTimes(1);
  });

  it('holds the last credit, releases failure, and atomically replays success once', async () => {
    const { api, auth, owner, repo, gemini } = await setup();
    await repo.consumeAiQuota(owner, (current) => ({ ...rollQuotaWindows(current, owner, new Date()), trialUsed: 14 }));
    let release!: () => void;
    let started!: () => void;
    const startedProvider = new Promise<void>((resolve) => { started = resolve; });
    const waiting = new Promise<void>((resolve) => { release = resolve; });
    const model = vi.spyOn(gemini, 'generateMealPlan').mockImplementationOnce(async () => {
      started(); await waiting; throw new Error('Provider failed');
    });
    const intent = { period: 'daily', requestId: randomUUID() };
    const generate = (body = intent) => api.post('/api/meal-plan').set(auth).send(body);
    const first = generate().then((result) => result);
    await startedProvider;
    try {
      await generate().expect(409).expect(({ body }) => expect(body.code).toBe('MEAL_PLAN_PROCESSING'));
      await generate({ ...intent, requestId: randomUUID() }).expect(429)
        .expect(({ body }) => expect(body).toMatchObject({ code: 'AI_QUOTA_EXCEEDED', remaining: 0 }));
    } finally { release(); }
    const failure = await first;
    expect(failure.status).toBe(500);
    expect(failure.body.error).toContain('Could not generate meal plan');
    expect((await api.get('/api/account').set(auth).expect(200)).body.aiQuota.remaining).toBe(1);
    expect(await repo.getLatestMealPlan(owner)).toBeNull();
    model.mockResolvedValueOnce({ summaryNote: 'Fixture plan', days: [{ dayLabel: 'Day 1', totalCalories: 410,
      meals: [{ mealType: 'lunch', title: 'Rice bowl', description: 'Rice and tofu', calories: 410,
        proteinG: 20, carbsG: 50, fatG: 14, fiberG: 4 }] }] });
    const result = (await generate().expect(201)).body;
    await generate().expect(200, result);
    await generate({ ...intent, period: 'weekly' }).expect(409);
    expect(model).toHaveBeenCalledTimes(2);
    expect((await api.get('/api/account').set(auth).expect(200)).body.aiQuota).toMatchObject({ used: 15, remaining: 0 });
    await generate({ ...intent, requestId: randomUUID() }).expect(429);
  });

  it('expires a hold and rejects late settlement under its old attempt', () => {
    const now = new Date('2026-12-15T00:00:00Z');
    const userId = 'fixture';
    const access = { userId, feature: 'meal_plan' as const, isAdmin: false, language: 'en' as const };
    const booked = reserveAiCheck(null, access, 'plan-request', 'first', now);
    const after = new Date(now.getTime() + AI_RESERVATION_MS + 1);
    const replacement = reserveAiCheck(booked, access, 'plan-request', 'retry', after);
    expect(finishAiCheck(replacement, userId, 'plan-request', 'first', after, true)).toBeNull();
    expect(finishAiCheck(replacement, userId, 'plan-request', 'retry', after, true)?.dayUsed).toBe(1);
  });
});
