import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { createKalreBot } from '../src/bot/index.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { GeminiService, type GeminiClientLike } from '../src/services/gemini.js';
import { DEFAULT_TIMEZONE, calculateProfileTargets, getLocalDateKey, shiftDateKey } from '../src/services/nutrition.js';
import type { UserProfile } from '../src/types/domain.js';

const now = new Date();
const today = getLocalDateKey(now, DEFAULT_TIMEZONE);
const telegramId = '42';
const token = '123:local-test';

async function fixture() {
  const repo = new MemoryRepository();
  const user: UserProfile = {
    telegramId, age: 25, gender: 'male', heightCm: 175, weightKg: 75, activityLevel: 'moderate',
    language: 'en', timezone: DEFAULT_TIMEZONE, dietaryPreferences: 'vegetarian', goal: 'gain',
    targets: { method: 'eer-2023', bmr: 1600, tdee: 2400, calories: 2500, proteinG: 140, carbsG: 300, fatG: 65, fiberG: 35 },
    reminders: { enabled: false, breakfast: '07:00', lunch: '12:00', dinner: '19:00', eveningCheckin: '20:00', weeklyReviewDay: 0, weeklyReviewTime: '20:00', lastSent: {} },
    onboardingStep: 'done', chatMode: 'default', createdAt: now.toISOString(), updatedAt: now.toISOString()
  };
  await repo.upsertUser(user);
  const generateContent = vi.fn<GeminiClientLike['models']['generateContent']>(async () => ({
    text: JSON.stringify({ title: 'Tofu and rice', description: 'A small bowl with tofu and vegetables', proteinG: 23, carbsG: 42, fatG: 10 })
  }));
  const gemini = new GeminiService({ client: { models: { generateContent } } });
  const app = createApiApp({ repo, gemini, botToken: token, devUserId: telegramId, nodeEnv: 'test' });

  const meal = async (dateKey: string, calories: number, proteinG: number) => {
    const totals = { calories, proteinG, carbsG: 0, fatG: 0, fiberG: 0 };
    return repo.createFoodLog(telegramId, {
      telegramId, dateKey, loggedAt: now.toISOString(), source: 'text', mealType: 'lunch', rawInput: 'tofu',
      items: [{ name: 'Tofu', portion: '1 bowl', ...totals }], totals, multiplier: 1, status: 'confirmed'
    });
  };
  const weighIn = (ago: number, weightKg: number) => repo.upsertWeightLog(telegramId, {
    dateKey: shiftDateKey(today, -ago), weightKg, loggedAt: now.toISOString()
  });
  const history = async () => {
    for (const ago of [1, 3, 5, 8, 10, 12]) await weighIn(ago, 75);
    for (const ago of [1, 2, 3, 4, 5]) {
      const dateKey = shiftDateKey(today, -ago);
      await meal(dateKey, 2500, 140);
      await repo.saveDiaryDay(telegramId, { dateKey, status: 'complete', skipped: [] });
    }
  };
  return { repo, user, gemini, app, generateContent, meal, weighIn, history };
}

describe('dashboard coaching', () => {
  it('recalculates the displayed maintenance target as soon as a weigh-in is saved', async () => {
    const { app, repo, user } = await fixture();
    const profile: UserProfile = { ...user, age: 30, goal: 'maintain', activityLevel: 'light' };
    await repo.upsertUser({ ...profile, targets: calculateProfileTargets(profile, profile.goal) });

    const before = await request(app).get('/api/dashboard').expect(200);
    expect(before.body.selectedDateProgress.caloriesTarget).toBe(2830);
    await request(app).post('/api/weight').send({ weightKg: 65 }).expect(201);

    const after = await request(app).get('/api/dashboard').expect(200);
    expect(after.body.user).toMatchObject({ weightKg: 65, targets: { tdee: 2680, calories: 2680 } });
    expect(after.body.selectedDateProgress.caloriesTarget).toBe(2680);
    expect(await repo.listWeightLogs(telegramId)).toMatchObject([{ weightKg: 65 }]);
  });

  it('keeps an accepted gain adjustment against the new baseline until the goal weight is reached', async () => {
    const { app, repo, user } = await fixture();
    const profile: UserProfile = { ...user, age: 30, activityLevel: 'active', targetWeightKg: 80 };
    const targets = calculateProfileTargets(profile, 'gain');
    const reviewedAt = '2026-01-01T00:00:00.000Z';
    await repo.upsertUser({
      ...profile, targetUpdatedAt: reviewedAt, targets: { ...targets, calories: targets.calories + 100 }
    });

    await request(app).post('/api/weight').send({ weightKg: 78 }).expect(201);
    expect(await repo.getUser(telegramId)).toMatchObject({
      targetUpdatedAt: reviewedAt, targets: { tdee: 3062, calories: 3315 }
    });
    await request(app).post('/api/weight').send({ weightKg: 80 }).expect(201);
    expect(await repo.getUser(telegramId)).toMatchObject({ targets: { tdee: 3094, calories: 3094 } });
    expect((await repo.getUser(telegramId))?.targetUpdatedAt).not.toBe(reviewedAt);
    await request(app).post('/api/weight').send({ weightKg: 78 }).expect(201);
    expect(await repo.getUser(telegramId)).toMatchObject({ targets: { tdee: 3062, calories: 3215 } });
  });

  it('compares logged food to the target and requests meal ideas within the remaining budget', async () => {
    const { app, repo, meal, generateContent } = await fixture();
    await repo.updateUser(telegramId, { dietaryPreferences: 'balanced' });
    await meal(today, 2150, 117);
    await repo.createActivityLog(telegramId, {
      telegramId, dateKey: today, loggedAt: now.toISOString(), source: 'text', name: 'Workout',
      durationMin: 40, intensity: 'moderate', caloriesBurned: 420, multiplier: 1, status: 'confirmed'
    });
    const dashboard = await request(app).get('/api/dashboard').expect(200);
    expect(dashboard.body.selectedDateProgress).toEqual({
      caloriesEaten: 2150, caloriesTarget: 2500, caloriesRemaining: 350,
      proteinEatenG: 117, proteinTargetG: 140, proteinRemainingG: 23
    });
    expect(dashboard.body.selectedDateActivityTotals.caloriesBurned).toBe(420);
    await request(app).post('/api/meal-suggestion').expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ status: 'suggested', meal: { calories: 350, proteinG: 23 } });
    });
    expect(generateContent.mock.calls[0][0].contents).toEqual(expect.stringContaining('Maximum 350 kcal'));
    expect(generateContent.mock.calls[0][0].contents).toEqual(expect.stringContaining('balanced'));

    await meal(today, 50, 2);
    await request(app).post('/api/meal-suggestion').expect(200, { status: 'no_suggestion', basedOnPartialDiary: true });
    await meal(today, 300, 10);
    await request(app).post('/api/meal-suggestion').expect(200, { status: 'target_met', proteinRemainingG: 11, basedOnPartialDiary: true });
    expect(generateContent).toHaveBeenCalledTimes(2);
  });

  it('uses date-based weight averages, waits for log coverage, and applies a proposal only once', async () => {
    const { app, repo, history, weighIn, user } = await fixture();
    await weighIn(1, 75);
    const early = await request(app).get('/api/dashboard').expect(200);
    expect(early.body.weightTrend).toEqual({ averageKg: null, weeklyChangeKg: null });
    expect(early.body.targetSuggestion).toBeNull();

    await history();
    const ready = await request(app).get('/api/dashboard').expect(200);
    expect(ready.body.weightTrend).toEqual({ averageKg: 75, weeklyChangeKg: 0 });
    const proposal = { currentCalories: 2500, proposedCalories: 2600, weeklyChangeKg: 0 };
    expect(ready.body.targetSuggestion).toEqual(proposal);
    expect((await repo.getUser(telegramId))?.targets?.calories).toBe(user.targets?.calories);
    const dateKey = shiftDateKey(today, -5);
    await request(app).put(`/api/diary-days/${dateKey}`).send({ status: 'partial', skipped: [] }).expect(200);
    await request(app).post('/api/profile/target-suggestion').send(proposal).expect(409);
    expect((await request(app).get('/api/dashboard').expect(200)).body.targetSuggestion).toBeNull();
    await repo.saveDiaryDay(telegramId, { dateKey, status: 'complete', skipped: [] });
    await request(app).post('/api/profile/target-suggestion').send({ ...proposal, proposedCalories: 6000 }).expect(409);
    const responses = await Promise.all([
      request(app).post('/api/profile/target-suggestion').send(proposal),
      request(app).post('/api/profile/target-suggestion').send(proposal)
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const updated = await request(app).get('/api/dashboard').expect(200);
    expect(updated.body.user.targets.calories).toBe(2600);
    expect(updated.body.user.targets.proteinG).toBe(120);
    expect(updated.body.targetSuggestion).toBeNull();

    const changed = await request(app).patch('/api/profile/goal').send({ goal: 'maintain' }).expect(200);
    expect(changed.body.targets.calories).toBe(changed.body.targets.tdee);
    const saved = await repo.getUser(telegramId);
    expect(saved).toMatchObject({ onboardingStep: 'done', dietaryPreferences: 'vegetarian', goal: 'maintain' });
    expect(await repo.listWeightLogs(telegramId)).toHaveLength(6);
  });

  it('keeps the existing target across surfaces after a suggestion is declined', async () => {
    const { app, history, weighIn } = await fixture();
    await history();
    for (const ago of [1, 3, 5]) await weighIn(ago, 76);
    const ready = await request(app).get('/api/dashboard').expect(200);
    const proposal = { currentCalories: 2500, proposedCalories: 2400, weeklyChangeKg: 1 };
    expect(ready.body.targetSuggestion).toEqual(proposal);
    await request(app).post('/api/profile/target-suggestion').send({ ...proposal, action: 'keep' }).expect(200, { kept: true });
    const updated = await request(app).get('/api/dashboard').expect(200);
    expect(updated.body.user.targets.calories).toBe(2500);
    expect(updated.body.targetSuggestion).toBeNull();
    await request(app).post('/api/profile/target-suggestion').send(proposal).expect(409);
  });
});

describe('Telegram coaching', () => {
  it('shows the same intake and weight progress, and routes goal, snack and review actions', async () => {
    const { repo, gemini, meal, history } = await fixture();
    await repo.updateUser(telegramId, { dietaryPreferences: 'balanced' });
    await history();
    const savedMeal = await meal(today, 2150, 117);
    const bot = createKalreBot({
      repo, gemini, botToken: token, webappUrl: '', adminIds: [], defaultAccessMode: 'open',
      starsProPrice: 150, starsProDays: 30
    });
    bot.botInfo = {
      id: 123, is_bot: true, first_name: 'Kalre', username: 'kalre_test_bot', can_join_groups: false,
      can_read_all_group_messages: false, supports_guest_queries: false, supports_inline_queries: false,
      needs_inline_query_location: false, can_connect_to_business: false, has_main_web_app: false,
      has_topics_enabled: false, allows_users_to_create_topics: false, has_topic_sidebar: false,
      can_manage_bots: false, supports_join_request_queries: false
    };
    const calls: Array<{ method: string; payload: unknown }> = [];
    bot.api.config.use(async (_previous, method, payload) => {
      calls.push({ method, payload });
      return { ok: true, result: { message_id: 10 } as never };
    });
    const user = { id: 42, first_name: 'Test', is_bot: false, language_code: 'en' };
    const chat = { id: 42, first_name: 'Test', type: 'private' } as const;
    let id = 0;
    const command = async (text: string) => bot.handleUpdate({ update_id: ++id, message: {
      message_id: id, date: 1, chat, from: user, text,
      entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }]
    } });
    const tap = async (data: string) => bot.handleUpdate({ update_id: ++id, callback_query: {
      id: String(id), from: user, chat_instance: 'local', message: { chat, date: 1, message_id: 10 }, data
    } });

    await command('/today');
    expect(calls.at(-1)?.payload).toMatchObject({ text: expect.stringContaining('<b>350 kcal</b> and <b>23 g protein</b>') });
    await tap(`fl:ok:${savedMeal.id}`);
    expect(calls.at(-1)?.payload).toMatchObject({ text: expect.stringContaining('<b>350 kcal</b> and <b>23 g protein</b>') });
    await tap('coach:snack');
    expect(calls.at(-1)?.payload).toMatchObject({ text: expect.stringContaining('Tofu and rice') });
    await command('/weekly');
    expect(calls.at(-1)?.payload).toMatchObject({ text: expect.stringContaining('7-day average: <b>75 kg</b>') });
    await tap('coach:review');
    expect(calls.at(-1)?.payload).toMatchObject({ text: expect.stringContaining('2500 to 2600 kcal/day') });
    await tap('coach:keep:2500:2600');
    expect((await repo.getUser(telegramId))?.targets?.calories).toBe(2500);
    await tap('coach:apply:2500:2600');
    expect((await repo.getUser(telegramId))?.targets?.calories).toBe(2500);
    await command('/goal');
    expect(calls.at(-1)?.payload).toMatchObject({ text: expect.stringContaining('2500 kcal') });
    await tap('coach:goal:maintain');
    expect((await repo.getUser(telegramId))?.goal).toBe('maintain');
    await command('/weight 70');
    expect(calls.at(-1)?.payload).toMatchObject({ text: expect.stringContaining('Logged weight <b>70 kg</b>') });
    expect(await repo.getUser(telegramId)).toMatchObject({ weightKg: 70, targets: { tdee: 2809, calories: 2809 } });
    await command('/goal');
    expect(calls.at(-1)?.payload).toMatchObject({ text: expect.stringContaining('2809 kcal') });
  });
});
