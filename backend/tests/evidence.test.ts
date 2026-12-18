import fs from 'node:fs';
import { Bot } from 'grammy';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { commandHelp, commands, telegramCommands } from '../src/bot/commands.js';
import { createKalreBot, syncBotCommands } from '../src/bot/index.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { activityDuration, referenceActivity } from '../src/services/evidence.js';
import { GeminiService, type GeminiClientLike } from '../src/services/gemini.js';
import { mealPreferences } from '../src/services/mealPreferences.js';
import { calculateDailyTargets } from '../src/services/nutrition.js';
import type { FoodLog, UserProfile } from '../src/types/domain.js';

const stamp = '2026-01-01T00:00:00Z';
const adult: UserProfile = {
  telegramId: '42', language: 'en', timezone: 'Asia/Jakarta', onboardingStep: 'done', chatMode: 'default',
  age: 30, gender: 'female', heightCm: 165, weightKg: 65, activityLevel: 'active', goal: 'gain',
  reminders: { enabled: false, breakfast: '07:00', lunch: '12:00', dinner: '19:00', eveningCheckin: '21:00', weeklyReviewDay: 0, weeklyReviewTime: '20:00', lastSent: {} },
  createdAt: stamp, updatedAt: stamp
};

const provider = (response: unknown) => {
  const generateContent = vi.fn<GeminiClientLike['models']['generateContent']>(async () => ({ text: JSON.stringify(response) }));
  return { gemini: new GeminiService({ client: { models: { generateContent } } }), generateContent };
};

describe('reference calculations and age eligibility', () => {
  it('uses the published EER equation, observes goal weight and refuses pediatric input', () => {
    const input = { gender: 'female', age: 30, heightCm: 165, weightKg: 65, activityLevel: 'active', goal: 'gain' } as const;
    const targets = calculateDailyTargets({ ...input, targetWeightKg: 68 });
    expect(targets.tdee).toBe(2381);
    expect(targets.calories).toBe(2500);
    expect(calculateDailyTargets({ ...input, targetWeightKg: 65 }).calories).toBe(2381);
    expect(() => calculateDailyTargets({ ...input, age: 18 })).toThrow(/19/);
  });

  it('rejects a legacy minor on API routes and migrates eligible legacy targets once', async () => {
    const { gemini, generateContent } = provider({});
    const repo = new MemoryRepository();
    const app = createApiApp({ repo, gemini, botToken: '123:local', nodeEnv: 'test', devUserId: '42' });
    await repo.upsertUser({ ...adult, age: 17 });
    await request(app).get('/api/dashboard').expect(403).expect(({ body }) => expect(body.code).toBe('ADULT_COACHING_ONLY'));
    await request(app).post('/api/meal-plan').send({ period: 'daily' }).expect(403);
    await repo.upsertUser({ ...adult, age: undefined });
    await request(app).get('/api/dashboard').expect(403).expect(({ body }) => expect(body.code).toBe('PROFILE_REVIEW_REQUIRED'));
    expect(generateContent).not.toHaveBeenCalled();

    await repo.upsertUser({ ...adult, targets: { bmr: 1400, tdee: 2000, calories: 2300, proteinG: 120, carbsG: 300, fatG: 60, fiberG: 32 } });
    const migrated = await request(app).get('/api/dashboard').expect(200);
    expect(migrated.body.user.targets).toMatchObject({ tdee: 2381, calories: 2500, method: 'eer-2023' });
    const revision = (await repo.getUser('42'))?.targetUpdatedAt;
    await request(app).get('/api/dashboard').expect(200);
    expect((await repo.getUser('42'))?.targetUpdatedAt).toBe(revision);
    await request(app).patch('/api/profile/goal').send({ goal: 'gain', targetWeightKg: 65 }).expect(422)
      .expect(({ body }) => expect(body.code).toBe('GOAL_TARGET_CONFLICT'));
    expect((await repo.getUser('42'))?.targetUpdatedAt).toBe(revision);
  });
});

describe('evidence checks on model responses', () => {
  it('uses a USDA entry offline and derives food totals from the macro values', async () => {
    const { gemini, generateContent } = provider({
      items: [{ name: 'Example', portion: '1 bowl', calories: 999, proteinG: 10, carbsG: 20, fatG: 8, fiberG: 2 }],
      totals: { calories: 999, proteinG: 500, carbsG: 500, fatG: 500 }
    });
    expect((await gemini.estimateFoodFromText({ text: '150 g nasi putih', language: 'id' })).items[0])
      .toMatchObject({ referenceId: 169757, calories: 195, proteinG: 4 });
    expect(generateContent).not.toHaveBeenCalled();
    const estimated = await gemini.estimateFoodFromText({ text: 'mixed bowl', language: 'en' });
    expect(estimated.totals).toMatchObject({ calories: 188, proteinG: 10, carbsG: 20, fatG: 8, fiberG: 2 });
  });

  it('rejects incomplete plans and distinguishes missing and implausible workout details', async () => {
    const { gemini } = provider({ days: [], summaryNote: 'Incomplete' });
    await expect(gemini.generateMealPlan({ user: adult, period: 'weekly', language: 'en' })).rejects.toThrow(/requested days/);
    await expect(gemini.generateActivityPlan({ user: adult, language: 'en' })).rejects.toThrow();
    expect(() => activityDuration('run at 8 min/km', 'en')).toThrow(/duration/);
    expect(activityDuration('brisk walk for 1 hour and 15 minutes', 'en')).toBe(75);
    expect(activityDuration('add 15 min', 'en', 30)).toBe(45);
    expect(activityDuration('kurangi 5 menit', 'id', 30)).toBe(25);
    expect(() => activityDuration('walk -30 min', 'en')).toThrow(/duration/);
    expect(referenceActivity('walk_moderate', 65, 70, 30, 'en')).toMatchObject({
      caloriesBurned: 150, activityReference: { code: '1719060', compendium: 'older-adult-2024' }
    });
    expect(() => referenceActivity('swim', 65, 70, 30, 'en')).toThrow(/matching reference/);
  });

  it('retries only the meal-plan day that missed its calorie and macro targets', async () => {
    const days = Array.from({ length: 7 }, () => ({
      meals: ['breakfast', 'lunch', 'dinner', 'snack'].map((mealType) => ({
        mealType, title: 'Brown rice bowl', description: 'Rice and beans with vegetables',
        proteinG: 30, carbsG: 65, fatG: 13, fiberG: 6
      }))
    }));
    const { gemini, generateContent } = provider({ days: [days[3]], summaryNote: 'Replacement day.' });
    generateContent.mockResolvedValueOnce({ text: JSON.stringify({ days: days.map((day, index) => index !== 3 ? day : ({
      meals: day.meals.map((meal) => ({ ...meal, proteinG: 10, carbsG: 20, fatG: 3 }))
    })), summaryNote: 'Vary the vegetables.' }) });
    const user = { ...adult, targets: { calories: 1950, proteinG: 120, carbsG: 260, fatG: 52, fiberG: 24, bmr: 1400, tdee: 2150 } };
    const plan = await gemini.generateMealPlan({ user, period: 'weekly', language: 'en' });
    expect(plan.days).toHaveLength(7);
    expect(plan.days[0]).toMatchObject({ dayLabel: 'Day 1', totalCalories: 1940 });
    expect(plan.days[3]).toMatchObject({ dayLabel: 'Day 4', totalCalories: 1940 });
    expect(plan.summaryNote).toBe('Vary the vegetables.');
    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(generateContent.mock.calls[1][0].contents).toContain('day numbers 4 in order');
    expect(generateContent.mock.calls[1][0].contents).toContain('failed validation');
  });

  it('recalculates duration-only edits using an existing Compendium reference', async () => {
    const { gemini, generateContent } = provider({ name: 'Jog', activityKey: 'jog' });
    const existing = { name: 'Brisk Walk', durationMin: 30, ...referenceActivity('walk_brisk', 30, 70, 30, 'en') };
    const context = { existing, age: 30, weightKg: 70, language: 'en' as const };
    const edit = await gemini.refineActivityEstimate({ ...context, correction: 'add 15 min' });
    expect(edit).toMatchObject({ name: 'Brisk Walk', durationMin: 45, caloriesBurned: 265, activityReference: { code: '17200' } });
    expect(generateContent).not.toHaveBeenCalled();
    await gemini.refineActivityEstimate({ ...context, correction: 'Change the brisk walk to a jog' });
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it('coalesces concurrent photo scans only for the same uploader and file', async () => {
    const { gemini, generateContent } = provider({ kind: 'other' });
    const photo = { imageBase64: 'dGVzdA==', mimeType: 'image/jpeg', language: 'en' as const };
    const upload = { userId: '1', fileId: 'photo' };
    await expect(Promise.all([
      gemini.readLogPhoto(photo, upload), gemini.readLogPhoto(photo, upload),
      gemini.readLogPhoto(photo, { ...upload, userId: '2' })
    ])).resolves.toEqual([{ kind: 'other' }, { kind: 'other' }, { kind: 'other' }]);
    expect(generateContent).toHaveBeenCalledTimes(2);
    await gemini.readLogPhoto(photo, upload);
    expect(generateContent).toHaveBeenCalledTimes(3);
  });

  it('recovers from an unwrapped activity response and inserts the selected rest days', async () => {
    const days = Array.from({ length: 5 }, () => ({ isRestDay: false, activities: [{
      title: 'Walk', category: 'Cardio', durationMin: 30, activityKey: 'walk_moderate', description: 'Walk on a level route.'
    }] }));
    const { gemini, generateContent } = provider({ days, summaryNote: 'Keep a comfortable pace.' });
    generateContent.mockResolvedValueOnce({ text: JSON.stringify(days) });
    const plan = await gemini.generateActivityPlan({ user: adult, language: 'en', restDayIndexes: [2, 5] });
    expect(plan.days).toHaveLength(7);
    expect(plan.days.flatMap((day, index) => day.isRestDay ? [index] : [])).toEqual([2, 5]);
    expect(plan.days[0].activities[0].activityReference.code).toBe('17190');
    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(generateContent.mock.calls[1][0].contents).toContain('Return a JSON object with 5 days');
  });

  it('recognizes Indonesian no-food phrasing without dropping other restrictions', () => {
    expect(mealPreferences('halal, alergi shellfish, tidak makan telur')).toMatchObject({
      mode: 'catalog', halal: true, excluded: new Set(['shellfish', 'egg'])
    });
    expect(mealPreferences('tidak makan dragon fruit')).toEqual({ mode: 'clarify' });
  });

  it('withholds unsafe Gemini output and asks for clarification without invoking Gemini for unknown restrictions', async () => {
    const allowed = { ingredients: [{ id: 172475, grams: 100 }, { id: 170438, grams: 100 }] };
    const blocked = { ingredients: [{ id: 171265, grams: 100 }] };
    const { gemini, generateContent } = provider(blocked);
    const allergic = { ...adult, dietaryPreferences: 'vegetarian, peanut allergy, no milk, avoid eggs' };
    await expect(gemini.generateMealPlan({ user: { ...adult, dietaryPreferences: 'no dragon fruit' }, period: 'daily', language: 'en' }))
      .rejects.toThrow(/clarification/i);
    expect(generateContent).not.toHaveBeenCalled();

    generateContent.mockResolvedValueOnce({ text: JSON.stringify(blocked) });
    generateContent.mockResolvedValueOnce({ text: JSON.stringify(allowed) });
    const meal = await gemini.suggestMeal(allergic, 300, 25, 'meal');
    expect(meal).toMatchObject({ calories: 231 });
    expect(meal?.description).toContain('cross-contact');
    expect(generateContent.mock.calls[0][0]).toMatchObject({ config: { responseMimeType: 'application/json' } });
    expect(generateContent.mock.calls[0][0].contents).toContain('vegetarian, peanut allergy, no milk, avoid eggs');
    expect(generateContent.mock.calls[1][0].contents).toContain('outside the allowed list');
    await expect(gemini.suggestMeal(allergic, 300, 25, 'meal')).resolves.toBeNull();
  });

  it('attaches only configured references to general answers', async () => {
    const { gemini, generateContent } = provider({ status: 'answer', answer: 'Protein needs depend on activity.', references: ['strength'] });
    const context = { user: adult, recentLogs: [], history: [], language: 'en' as const };
    await expect(gemini.answerNutritionQuestion({ ...context, question: 'What should I take with insulin?' }))
      .resolves.toContain('healthcare professional');
    expect(generateContent).not.toHaveBeenCalled();
    const answer = await gemini.answerNutritionQuestion({ ...context, question: 'How much protein for strength?' });
    expect(answer).toContain('https://pubmed.ncbi.nlm.nih.gov/28698222/');
  });

  it('uses fast tier for Consult follow-ups with calculated totals from confirmed entries', async () => {
    const { gemini, generateContent } = provider({
      status: 'answer', answer: 'You have 1,900 kcal remaining based on the meals you logged today.', references: ['energy']
    });
    const entry: FoodLog = {
      id: 'lunch', telegramId: adult.telegramId, dateKey: '2026-01-01', loggedAt: stamp,
      source: 'text', mealType: 'lunch', rawInput: 'rice and tempeh', items: [], multiplier: 1, status: 'confirmed',
      totals: { calories: 600, proteinG: 25, carbsG: 60, fatG: 20, fiberG: 8 }
    };
    const answer = await gemini.answerNutritionQuestion({
      user: { ...adult, targets: calculateDailyTargets({ ...adult, gender: 'female', age: 30, heightCm: 165, weightKg: 65, activityLevel: 'active', goal: 'gain' }) },
      language: 'en', todayKey: entry.dateKey,
      recentLogs: [entry, { ...entry, id: 'draft', status: 'pending' }],
      history: [{ role: 'user', text: 'I’m planning dinner around my logged meals.', createdAt: stamp }],
      question: 'How much do I have left?'
    });
    expect(answer).toContain('1,900 kcal remaining');
    expect(generateContent).toHaveBeenCalledWith(expect.objectContaining({
      model: 'gemini-3.5-flash-lite', config: expect.objectContaining({ thinkingConfig: { thinkingLevel: 'MINIMAL' } })
    }));
    const prompt = generateContent.mock.calls[0][0].contents;
    expect(prompt).toContain('"todayLogged":{"entries":1,"calories":600,"proteinG":25,"fiberG":8,"caloriesRemaining":1900}');
    expect(prompt).toContain('I’m planning dinner around my logged meals.');
  });

  it('grounds the maag question while prioritizing urgent symptoms and medication referrals', async () => {
    const { gemini, generateContent } = provider({ status: 'answer',
      answer: 'Jika porsi besar memicu keluhan, coba porsi lebih kecil dan makan teratur.',
      references: ['indigestion', 'regularMeals'] });
    const context = { user: adult, recentLogs: [], history: [], language: 'id' as const };
    await expect(gemini.answerNutritionQuestion({ ...context, question: 'Saya maag dan muntah darah.' }))
      .resolves.toContain('segera cari bantuan medis');
    await expect(gemini.answerNutritionQuestion({ ...context, question: 'Berapa dosis obat maag?' }))
      .resolves.toContain('tenaga kesehatan');
    expect(generateContent).not.toHaveBeenCalled();
    const answer = await gemini.answerNutritionQuestion({ ...context, question: 'bagaimana cara menurunkan berat badan jika memiliki maag?' });
    expect(answer).toContain('makan teratur');
    expect(answer).toContain('niddk.nih.gov');
    expect(generateContent.mock.calls[0][0].contents).toContain('gradualWeightLoss:');
  });
});

it('keeps both Telegram menus, both help messages, and the README aligned with all registered commands', async () => {
  const captured = vi.spyOn(Bot.prototype, 'command');
  const repo = new MemoryRepository();
  const before = new GeminiService({});
  const bot = createKalreBot({ botToken: '123:local', repo, gemini: before, webappUrl: '', adminIds: [],
    defaultAccessMode: 'open', starsProPrice: 150, starsProDays: 30 });
  const registered = captured.mock.calls.flatMap(([command]) => command).sort();
  captured.mockRestore();
  const names = commands.map(({ command }) => command);
  expect(registered).toEqual([...names].sort());
  for (const lang of ['en', 'id'] as const) {
    expect([...commandHelp(lang).matchAll(/^\/([a-z0-9_]+) — /gm)].map((match) => match[1])).toEqual(names);
  }
  const calls: Array<{ method: string; payload: unknown }> = [];
  bot.api.config.use(async (_previous, method, payload) => {
    calls.push({ method, payload });
    return { ok: true, result: true as never };
  });
  await syncBotCommands(bot);
  expect(calls).toEqual([
    { method: 'setMyCommands', payload: { commands: telegramCommands('en') } },
    { method: 'setMyCommands', payload: { commands: telegramCommands('id'), language_code: 'id' } }
  ]);
  const readme = fs.readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
  expect([...readme.matchAll(/^\| `\/([a-z0-9_]+)` \|/gm)].map((match) => match[1])).toEqual(names);
});
