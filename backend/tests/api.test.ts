import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { GeminiService, type GeminiClientLike } from '../src/services/gemini.js';
import { buildSignedInitData } from './telegramAuth.test.js';
import { getLocalDateKey, shiftDateKey } from '../src/services/nutrition.js';

const BOT_TOKEN = '123456:TEST-TOKEN';

function createTestServer() {
  const repo = new MemoryRepository();
  const mockClient: GeminiClientLike = {
    models: {
      async generateContent({ contents }) {
        const text = typeof contents === 'string' ? contents : '';
        if (text.startsWith('Compose a personalized meal plan')) {
          const days = text.match(/day numbers, in order: ([\d, ]+)\./)![1].split(',');
          const firstStarch = text.includes('Previous meals:') ? 170438 : 169757;
          const meals = ['breakfast', 'lunch', 'dinner'].map((mealType, index) => ({
            mealType, ingredients: [
              { id: index ? 169757 : firstStarch, grams: [280, 320, 300][index] },
              { id: 171477, grams: [60, 60, 60][index] },
              { id: 170394, grams: 80 }, { id: text.includes('"region":"ID"') ? 171015 : 171413, grams: 15 }
            ]
          }));
          meals.push({ mealType: 'snack', ingredients: [{ id: 171705, grams: 110 }] });
          return { text: JSON.stringify({ days: days.map(() => ({ meals })) }) };
        }
        if (text.startsWith('Compose one practical')) {
          return { text: JSON.stringify({ ingredients: [{ id: 171477, grams: 100 }, { id: 169757, grams: 150 }] }) };
        }
        if (text.includes('progress today')) {
          return {
            text: JSON.stringify({
              headline: 'On track today',
              feedback: 'Good protein and calories.',
              suggestions: ['Drink more water']
            })
          };
        }
        const workouts = text.match(/personalized (\d+)-day workout/);
        if (workouts) {
          const active = {
            isRestDay: false,
            activities: [{ title: text.includes('Previous activities:') ? 'Walk outside' : 'Brisk Walk', category: 'Cardio',
              durationMin: 30, activityKey: 'walk_brisk', description: 'Walk outdoors' }]
          };
          return {
            text: JSON.stringify({
              days: text.includes('Return only active days') ? Array.from({ length: Number(workouts[1]) }, () => active)
                : [active, ...Array.from({ length: 6 }, () => ({ isRestDay: true, activities: [] }))],
              summaryNote: 'Keep moving!'
            })
          };
        }
        if (text.includes('Classify the one described activity')) {
          return {
            text: JSON.stringify({
              name: 'Morning Jog',
              activityKey: 'jog',
              durationMin: 30,
              intensity: 'moderate',
              caloriesBurned: 270,
              aiNote: 'Hydrate well'
            })
          };
        }
        if (text.includes('meal plan')) {
          return {
            text: JSON.stringify({
              days: [
                {
                  dayLabel: 'Day 1',
                  totalCalories: 2000,
                  meals: ['breakfast', 'lunch', 'dinner', 'snack'].map((mealType) => ({
                    mealType, title: 'Chicken Bowl', description: 'Chicken and rice', proteinG: 22, carbsG: 84, fatG: 16
                  }))
                }
              ],
              summaryNote: 'Stay hydrated'
            })
          };
        }
        if (text.includes('weekly diet review')) {
          return {
            text: JSON.stringify({
              summary: 'Solid week',
              highlights: ['Great protein'],
              improvements: ['Log snacks'],
              nextWeekFocus: 'Hit 6/7 days'
            })
          };
        }
        return {
          text: JSON.stringify({
            mealTypeSuggestion: 'lunch',
            items: [
              {
                name: 'Ayam Bakar',
                portion: '1 porsi',
                calories: 400,
                proteinG: 35,
                carbsG: 10,
                fatG: 22,
                fiberG: 1
              }
            ],
            totals: { calories: 400, proteinG: 35, carbsG: 10, fatG: 22, fiberG: 1 },
            confidence: 'high',
            aiNote: 'Good protein choice'
          })
        };
      }
    }
  };
  const gemini = new GeminiService({ client: mockClient });
  return { repo, gemini };
}

describe('API server', () => {
  it('returns health and enforces auth in production', async () => {
    const { repo, gemini } = createTestServer();
    const app = createApiApp({
      repo,
      gemini,
      botToken: BOT_TOKEN,
      nodeEnv: 'production'
    });

    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.ok).toBe(true);

    const unauth = await request(app).get('/api/dashboard');
    expect(unauth.status).toBe(401);
  });

  it('supports full dashboard, food log CRUD, weight, meal plan, reviews & language', async () => {
    const { repo, gemini } = createTestServer();
    const app = createApiApp({
      repo,
      gemini,
      botToken: BOT_TOKEN,
      devUserId: '555',
      nodeEnv: 'development'
    });

    const initData = buildSignedInitData(BOT_TOKEN, { id: 555, first_name: 'Sari' });

    const dash1 = await request(app).get('/api/dashboard').set('X-Telegram-Init-Data', initData);
    expect(dash1.status).toBe(200);
    expect(dash1.body.user.telegramId).toBe('555');
    await repo.updateUser('555', { dietaryPreferences: 'balanced' });

    const createdLog = await request(app)
      .post('/api/logs')
      .set('X-Telegram-Init-Data', initData)
      .send({ text: 'ayam bakar' });
    expect(createdLog.status).toBe(201);
    expect(createdLog.body.totals.calories).toBe(376);

    const scaled = await request(app)
      .patch(`/api/logs/${createdLog.body.id}/scale`)
      .set('X-Telegram-Init-Data', initData)
      .send({ multiplier: 1.5 });
    expect(scaled.status).toBe(200);
    expect(scaled.body.totals.calories).toBe(564);

    const weight = await request(app)
      .post('/api/weight')
      .set('X-Telegram-Init-Data', initData)
      .send({ weightKg: 72.4 });
    expect(weight.status).toBe(201);
    expect(weight.body.weightKg).toBe(72.4);

    const plan = await request(app)
      .post('/api/meal-plan')
      .set('X-Telegram-Init-Data', initData)
      .send({ period: 'daily' });
    expect(plan.status).toBe(201);
    expect(plan.body.days).toHaveLength(1);

    const review = await request(app)
      .post('/api/reviews/generate')
      .set('X-Telegram-Init-Data', initData);
    expect(review.status).toBe(201);
    expect(review.body.stats.daysLogged).toBe(1);

    const langRes = await request(app)
      .patch('/api/profile/language')
      .set('X-Telegram-Init-Data', initData)
      .send({ language: 'en' });
    expect(langRes.status).toBe(200);
    expect(langRes.body.language).toBe('en');

    const del = await request(app)
      .delete(`/api/logs/${createdLog.body.id}`)
      .set('X-Telegram-Init-Data', initData);
    expect(del.status).toBe(200);
  });

  it('generates plans for saved allergy profiles and hides plans after a restriction changes', async () => {
    const { repo, gemini } = createTestServer();
    const app = createApiApp({ repo, gemini, botToken: BOT_TOKEN, devUserId: '555', nodeEnv: 'test' });
    const initData = buildSignedInitData(BOT_TOKEN, { id: 555 });
    await request(app).get('/api/dashboard').expect(200);
    const auth = { 'X-Telegram-Init-Data': initData };
    await repo.updateUser('555', { dietaryPreferences: 'halal, alergi shellfish',
      targets: { method: 'eer-2023', calories: 2366, proteinG: 74, carbsG: 369, fatG: 66, fiberG: 33, bmr: 1660, tdee: 2866 }
    });
    const dashboard = await request(app).get('/api/dashboard').set(auth).expect(200);
    expect(dashboard.body).toMatchObject({ mealPlanningRestricted: false, mealPlanningUsesCatalog: true, latestMealPlan: null });

    for (const period of ['daily', 'weekly']) {
      const planned = await request(app).post('/api/meal-plan').set(auth).send({ period }).expect(201);
      expect(planned.body).toMatchObject({ planningMethod: 'gemini-checked', dietaryPreferencesSnapshot: 'halal, alergi shellfish' });
      expect(planned.body.days).toHaveLength(period === 'daily' ? 1 : 7);
      for (const day of planned.body.days) {
        expect(day.meals).toHaveLength(4);
        expect(day.meals.every((meal: { ingredients: unknown[] }) => meal.ingredients.length > 0)).toBe(true);
        expect(JSON.stringify(day.meals)).not.toMatch(/shellfish|udang|terasi|kerang|tiram|kepiting/i);
      }
    }
    await request(app).post('/api/meal-suggestion').set(auth).expect(200)
      .expect(({ body }) => expect(body.status).toBe('suggested'));

    const preferences = 'halal, alergi udang, tanpa susu, tanpa telur, suka ayam';
    await request(app).patch('/api/profile/dietary-preferences').set(auth).send({ dietaryPreferences: ` ${preferences} ` })
      .expect(200, { dietaryPreferences: preferences });
    const savedPlan = await request(app).get('/api/meal-plan').set(auth).expect(200);
    expect(savedPlan.body).toBeNull();
    const revised = await request(app).post('/api/meal-plan').set(auth).send({ period: 'weekly' }).expect(201);
    expect(JSON.stringify(revised.body.days)).not.toMatch(/susu|telur|udang|terasi|kerang|tiram|kepiting/i);
    expect(JSON.stringify(revised.body.days)).toContain('ayam bersertifikat halal');
    await request(app).get('/api/meal-plan').set(auth).expect(200)
      .expect(({ body }) => expect(body.id).toBe(revised.body.id));

    await request(app).patch('/api/profile/dietary-preferences').set(auth).send({ dietaryPreferences: 'alergi buah naga' }).expect(200);
    await request(app).get('/api/dashboard').set(auth).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ mealPlanningRestricted: true, latestMealPlan: null }));
    await request(app).post('/api/meal-plan').set(auth).send({ period: 'daily' }).expect(422);
    await request(app).post('/api/meal-suggestion').set(auth).expect(422);
    await request(app).post('/api/activity-plan').set(auth).expect(201);
    await request(app).post('/api/logs').set(auth).send({ text: 'ayam bakar' }).expect(201);
    expect((await repo.getUser('555'))?.dietaryPreferences).toBe('alergi buah naga');
  });

  it('saves a planned meal once and regenerates only the requested meal day', async () => {
    const { repo, gemini } = createTestServer();
    const app = createApiApp({ repo, gemini, botToken: BOT_TOKEN, devUserId: '555', nodeEnv: 'test' });
    const dashboard = await request(app).get('/api/dashboard').expect(200);
    await repo.updateUser('555', { dietaryPreferences: 'halal, alergi udang', language: 'en',
      targets: { method: 'eer-2023', calories: 2366, proteinG: 74, carbsG: 369, fatG: 66, fiberG: 33, bmr: 1660, tdee: 2866 }
    });
    const plan = (await request(app).post('/api/meal-plan').send({ period: 'weekly' }).expect(201)).body;
    expect(plan.mealRegionSnapshot).toBe('ID');
    expect(JSON.stringify(plan.days)).toContain('palm cooking oil');
    expect(JSON.stringify(plan.days)).not.toMatch(/olive oil|shrimp/i);
    const selection = { planId: plan.id, dayIndex: 1, revision: 0 };
    const planned = { ...selection, itemIndex: 0 };
    const payload = { planned, dateKey: dashboard.body.todayKey };
    const saves = await Promise.all([request(app).post('/api/logs').send(payload), request(app).post('/api/logs').send(payload)]);
    expect(saves.map(({ status }) => status)).toEqual([201, 201]);
    expect(saves[0].body).toMatchObject({ source: 'plan', planned, mealType: 'breakfast', totals: { calories: plan.days[1].meals[0].calories } });
    expect(saves[0].body.id).toBe(saves[1].body.id);
    await request(app).post('/api/logs').send({ ...payload, dateKey: shiftDateKey(dashboard.body.todayKey, 1) }).expect(400);
    await request(app).post('/api/meal-plan/day').send(selection).expect(200, { ok: true });
    const changed = (await request(app).get('/api/meal-plan').expect(200)).body;
    expect(changed.id).toBe(plan.id);
    expect(changed.days[1]).toMatchObject({ revision: 1 });
    expect(changed.days[1].meals[0].title).not.toBe(plan.days[1].meals[0].title);
    expect(changed.days.filter((_day: unknown, index: number) => index !== 1)).toEqual(plan.days.filter((_day: unknown, index: number) => index !== 1));
    await request(app).post('/api/meal-plan/day').send(selection).expect(409);
    await request(app).post('/api/logs').send(payload).expect(409);
    await request(app).get('/api/dashboard').expect(200).expect(({ body }) => expect(body.selectedDateLogs).toHaveLength(1));
    await request(app).patch('/api/profile/dietary-preferences').send({ dietaryPreferences: 'halal, alergi udang', mealRegion: 'AU' }).expect(200);
    const newRegion = (await request(app).post('/api/meal-plan').send({ period: 'daily' }).expect(201)).body;
    expect(newRegion.mealRegionSnapshot).toBe('AU');
    expect(JSON.stringify(newRegion.days)).toContain('olive oil');
  });

  it('honors selected rest days and replaces a single activity day', async () => {
    const { repo, gemini } = createTestServer();
    const app = createApiApp({ repo, gemini, botToken: BOT_TOKEN, devUserId: '555', nodeEnv: 'test' });
    const dashboard = await request(app).get('/api/dashboard').expect(200);
    await request(app).post('/api/activity-plan').send({ restDayIndexes: [2, 2] }).expect(400);
    const plan = (await request(app).post('/api/activity-plan').send({ restDayIndexes: [2, 5] }).expect(201)).body;
    expect(plan.startDateKey).toBe(dashboard.body.todayKey);
    expect(plan.restDayIndexes).toEqual([2, 5]);
    expect(plan.days.map((day: { isRestDay: boolean }) => day.isRestDay)).toEqual([false, false, true, false, false, true, false]);
    await request(app).post('/api/activity-plan/day').send({ planId: plan.id, dayIndex: 1, revision: 0 }).expect(200);
    const changed = (await request(app).get('/api/activity-plan').expect(200)).body;
    expect(changed.days[1].activities[0].title).toBe('Walk outside');
    expect(changed.days[1].revision).toBe(1);
    expect(changed.days.filter((_day: unknown, index: number) => index !== 1)).toEqual(plan.days.filter((_day: unknown, index: number) => index !== 1));
    await request(app).post('/api/activity-plan/day').send({ planId: plan.id, dayIndex: 2, revision: 0 }).expect(200);
    const rest = (await request(app).get('/api/activity-plan').expect(200)).body.days[2];
    expect(rest).toMatchObject({ isRestDay: true, activities: [], revision: 1 });
  });

  it('supports meal type modification, activity logging, and activity planner', async () => {
    const { repo, gemini } = createTestServer();
    const app = createApiApp({
      repo,
      gemini,
      botToken: BOT_TOKEN,
      devUserId: '555',
      nodeEnv: 'development'
    });

    const initData = buildSignedInitData(BOT_TOKEN, { id: 555, first_name: 'Sari' });

    const createdLog = await request(app)
      .post('/api/logs')
      .set('X-Telegram-Init-Data', initData)
      .send({ text: 'ayam bakar' });
    expect(createdLog.status).toBe(201);

    const updatedType = await request(app)
      .patch(`/api/logs/${createdLog.body.id}/meal-type`)
      .set('X-Telegram-Init-Data', initData)
      .send({ mealType: 'dinner' });
    expect(updatedType.status).toBe(200);
    expect(updatedType.body.mealType).toBe('dinner');

    const actText = await request(app)
      .post('/api/activities')
      .set('X-Telegram-Init-Data', initData)
      .send({ text: 'jogging 30 min' });
    expect(actText.status).toBe(201);
    expect(actText.body.caloriesBurned).toBe(291);

    const actPlan = await request(app)
      .post('/api/activity-plan')
      .set('X-Telegram-Init-Data', initData);
    expect(actPlan.status).toBe(201);
    expect(actPlan.body.days).toHaveLength(7);

    const actPlanned = await request(app)
      .post('/api/activities')
      .set('X-Telegram-Init-Data', initData)
      .send({ planned: { planId: actPlan.body.id, dayIndex: 0, itemIndex: 0 } });
    expect(actPlanned.status).toBe(201);
    expect(actPlanned.body.source).toBe('plan');

    expect(actPlanned.body.activityReference.code).toBe('17200');

    const dash = await request(app).get('/api/dashboard').set('X-Telegram-Init-Data', initData);
    expect(dash.status).toBe(200);
    expect(dash.body.todayActivityTotals.caloriesBurned).toBe(477);
    expect(dash.body.todayActivities).toHaveLength(2);

    const delAct = await request(app)
      .delete(`/api/activities/${actText.body.id}`)
      .set('X-Telegram-Init-Data', initData);
    expect(delAct.status).toBe(200);
  });

  it('supports full history browsing, unified PATCH edits, and stale/expired detection', async () => {
    const { repo, gemini } = createTestServer();
    const app = createApiApp({
      repo,
      gemini,
      botToken: BOT_TOKEN,
      devUserId: '555',
      nodeEnv: 'development'
    });

    const initData = buildSignedInitData(BOT_TOKEN, { id: 555, first_name: 'Sari' });

    const today = getLocalDateKey();
    const past = shiftDateKey(today, -2);

    const pastFood = await request(app)
      .post('/api/logs')
      .set('X-Telegram-Init-Data', initData)
      .send({ text: 'ayam bakar', dateKey: past, mealType: 'dinner' });
    expect(pastFood.status).toBe(201);
    expect(pastFood.body.dateKey).toBe(past);

    const historyRes = await request(app)
      .get(`/api/history?start=${past}&end=${today}`)
      .set('X-Telegram-Init-Data', initData);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.foodLogs).toHaveLength(1);

    // Get initial signature and insight
    const dashBefore = await request(app)
      .get(`/api/dashboard?date=${past}`)
      .set('X-Telegram-Init-Data', initData);
    expect(dashBefore.status).toBe(200);
    expect(dashBefore.body.selectedDateLogs).toHaveLength(1);
    const sigBefore = dashBefore.body.selectedDateSignature;

    const insightRes = await request(app)
      .get(`/api/insight?date=${past}`)
      .set('X-Telegram-Init-Data', initData);
    expect(insightRes.status).toBe(200);
    expect(insightRes.body.signature).toBe(sigBefore);

    // Generate weekly review -> should not be stale initially
    const rev1 = await request(app)
      .post('/api/reviews/generate')
      .set('X-Telegram-Init-Data', initData);
    expect(rev1.status).toBe(201);

    // Edit past food manually + meal type -> signature changes & weekly review becomes stale
    const patchedFood = await request(app)
      .patch(`/api/logs/${pastFood.body.id}`)
      .set('X-Telegram-Init-Data', initData)
      .send({
        mealType: 'lunch',
        items: pastFood.body.items,
        totals: { calories: 550, proteinG: 40, carbsG: 20, fatG: 30, fiberG: 2 }
      });
    expect(patchedFood.status).toBe(200);
    expect(patchedFood.body.mealType).toBe('lunch');
    expect(patchedFood.body.totals.calories).toBe(550);

    const dashAfter = await request(app)
      .get(`/api/dashboard?date=${past}`)
      .set('X-Telegram-Init-Data', initData);
    expect(dashAfter.status).toBe(200);
    expect(dashAfter.body.selectedDateSignature).not.toBe(sigBefore);
    expect(dashAfter.body.reviews[0].isStale).toBe(true);

    // Log and edit activity via PATCH deltaMin & AI correction
    const actRes = await request(app)
      .post('/api/activities')
      .set('X-Telegram-Init-Data', initData)
      .send({ text: 'jogging 30 min' });
    expect(actRes.status).toBe(201);

    const patchedAct = await request(app)
      .patch(`/api/activities/${actRes.body.id}`)
      .set('X-Telegram-Init-Data', initData)
      .send({ deltaMin: 15 });
    expect(patchedAct.status).toBe(200);
    expect(patchedAct.body.durationMin).toBe(45);

    // Cached insight and cached weekly review reuse existing records without extra AI calls
    const insightCached = await request(app)
      .get(`/api/insight?date=${past}`)
      .set('X-Telegram-Init-Data', initData);
    expect(insightCached.status).toBe(200);
    expect(insightCached.body.signature).toBe(dashAfter.body.selectedDateSignature);

    const insightCachedAgain = await request(app)
      .get(`/api/insight?date=${past}`)
      .set('X-Telegram-Init-Data', initData);
    expect(insightCachedAgain.status).toBe(200);
    expect(insightCachedAgain.body.generatedAt).toBe(insightCached.body.generatedAt);

    const revUpdated = await request(app)
      .post('/api/reviews/generate')
      .set('X-Telegram-Init-Data', initData);
    expect(revUpdated.status).toBe(201);

    const revReused = await request(app)
      .post('/api/reviews/generate')
      .set('X-Telegram-Init-Data', initData);
    expect(revReused.status).toBe(200);
    expect(revReused.body.createdAt).toBe(revUpdated.body.createdAt);
  });
});
