import { deleteApp, getApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import request from 'supertest';
import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { FirestoreRepository } from '../src/db/firestoreRepo.js';
import { GeminiService } from '../src/services/gemini.js';
import { startFreeTrial } from '../src/services/access.js';
import {
  createAccountLinkChallenge,
  executeAccountLinkMerge,
  readAccountLinkChallenge
} from '../src/services/accountLink.js';
import { enforceAiQuota, rollQuotaWindows, TRIAL_AI_LIMIT } from '../src/services/aiQuota.js';
import { iapReceiptId, passiveSyncReceiptId, reconcileIapAccess } from '../src/services/pppBilling.js';
import { createTelegramLogin, readTelegramLogin } from '../src/services/telegramBrowserLogin.js';
import { withMealReplacements } from '../src/services/mealAdaptation.js';
import { quickLogKey } from '../src/services/quickLog.js';
import { getLocalDateKey } from '../src/services/nutrition.js';
import type { PaymentRecord } from '../src/types/domain.js';
import { defaultPersonalCoaching } from '../src/types/personalCoaching.js';

const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const projectId = 'demo-kalre-checks';
const now = '2026-01-01T00:00:00.000Z';

describe.runIf(Boolean(emulator))('Firestore emulator regressions', () => {
  let repo: FirestoreRepository;
  let db: Firestore;

  beforeAll(() => {
    if (!/^(localhost|127\.0\.0\.1):\d+$/.test(emulator ?? '')) {
      throw new Error('Run this suite only against a loopback Firestore emulator');
    }
    repo = new FirestoreRepository({
      FIREBASE_PROJECT_ID: projectId,
      FIREBASE_SERVICE_ACCOUNT_JSON: '',
      FIRESTORE_DATABASE_ID: ''
    });
    db = getFirestore();
  });

  afterAll(async () => {
    if (db) await deleteApp(getApp());
  });

  it('preserves concurrent coaching settings and physically clears private note fields', async () => {
    const id = 'coaching-settings';
    const ref = db.doc(`users/${id}`);
    await ref.set({
      telegramId: id, personalCoaching: { ...defaultPersonalCoaching(), memoryEnabled: true, memoryRevision: 'revision',
        memories: { dislikes: 'okra', equipment: 'rice cooker' } },
      reminders: { enabled: true, weeklyEnabled: false, weeklyReviewTime: '18:00', lastSent: {} }
    });
    await Promise.all([
      repo.updateCoaching(id, (user) => ({ personalCoaching: { ...user.personalCoaching!, mode: 'protein' } })),
      repo.updateCoaching(id, (user) => ({ reminders: { ...user.reminders, weeklyEnabled: true } })),
      repo.updateCoaching(id, (user) => ({
        personalCoaching: { ...user.personalCoaching!, memoryEnabled: false, memoryRevision: null, memories: {} }
      }))
    ]);
    expect((await ref.get()).data()).toMatchObject({
      personalCoaching: { mode: 'protein', memoryEnabled: false, memoryRevision: null },
      reminders: { enabled: true, weeklyEnabled: true, weeklyReviewTime: '18:00' }
    });
    expect((await ref.get()).get('personalCoaching.memories')).toEqual({});
    expect((await repo.listUsersWithWeeklyReminders()).filter((user) => user.telegramId === id)).toHaveLength(1);
  }, 30_000);

  it('deduplicates cross-kind photo retries and prevents replay after a synced record is removed', async () => {
    const id = 'offline-resume';
    await db.doc(`users/${id}`).set({ telegramId: id });
    const dateKey = '2026-12-13';
    const key = 'offline-photo-firestore';
    const base = { telegramId: id, dateKey, loggedAt: now, source: 'photo', rawInput: '', status: 'pending', multiplier: 1 } as const;
    const totals = { calories: 250, proteinG: 15, carbsG: 30, fatG: 8, fiberG: 2 };
    const [a, b] = await Promise.all([
      repo.createResumableLog(id, key, { kind: 'food', draft: { ...base, mealType: 'lunch', items: [], totals } }),
      repo.createResumableLog(id, key, { kind: 'activity', draft: { ...base, name: 'Walking', durationMin: 30, caloriesBurned: 60 } })
    ]);
    expect(a).toEqual(b);
    const [food, activity] = await Promise.all([repo.getFoodLog(id, key), repo.getActivityLog(id, key)]);
    expect(Number(!!food) + Number(!!activity)).toBe(1);
    if (food) await repo.deleteFoodLog(id, key);
    if (activity) await repo.deleteActivityLog(id, key);
    expect(await repo.getResumableLog(id, key)).toBeNull();
    expect(await repo.createResumableLog(id, key, { kind: 'food', draft: { ...base, mealType: 'lunch', items: [], totals } })).toBeNull();
  }, 30_000);

  it('claims one growth visit once across multiple accounts and ignores later visit metadata', async () => {
    const visit = { id: 'growth-concurrency', variant: 'demo-first' as const, ref: 'quiz' as const, createdAt: now };
    const accounts = ['growth-claim-first', 'growth-claim-second'];
    await Promise.all(accounts.map((id) => db.doc(`users/${id}`).set({ telegramId: id, createdAt: now })));
    await Promise.all([repo.recordGrowthVisit(visit), repo.recordGrowthVisit({ ...visit, ref: 'recipe' })]);
    const original = (await repo.listGrowthVisits(now, 10)).find((item) => item.id === visit.id);
    await Promise.all(accounts.map((id) => repo.claimGrowthVisit(id, visit.id, now)));
    const users = await Promise.all(accounts.map((id) => repo.getUser(id)));
    expect(users.filter((user) => user?.growthVisit === visit.id)).toHaveLength(1);
    await Promise.all(accounts.map((id) => repo.markGrowthConversion(id, 'activated')));
    const observed = (await repo.listGrowthVisits(now, 10)).find((item) => item.id === visit.id);
    expect(observed).toMatchObject({ ref: original?.ref, claimed: true, activated: true });
  }, 30_000);

  it('confirms a checked meal only once across simultaneous requests', async () => {
    const user = 'meal-check-pilot';
    const date = '2026-12-15';
    const totals = { calories: 400, proteinG: 20, carbsG: 50, fatG: 12, fiberG: 2 };
    const log = await repo.createFoodLog(user, { telegramId: user, mealCheck: true, dateKey: date, loggedAt: now,
      mealType: 'lunch', rawInput: 'Test meal', items: [{ name: 'Lunch', portion: 'Plate', ...totals }],
      totals, multiplier: 1, status: 'pending', source: 'text' });
    expect(await repo.listMealCheckDays(user, '2026-12-01')).toEqual([date]);
    expect(await repo.listFoodLogsByDateRange(user, date, date)).toEqual([]);
    const [first, second] = await Promise.all([repo.confirmMealCheck(user, log.id, .5, date), repo.confirmMealCheck(user, log.id, 1, date)]);
    expect(first?.status).toBe('confirmed');
    expect(first).toEqual(second);
    expect(await repo.listFoodLogsByDateRange(user, date, date)).toEqual([first]);
  }, 30_000);

  it('commits a split serving and its explicit payment once in Firestore', async () => {
    const user = 'emulator-serving-split';
    const api = request(createApiApp({ repo, gemini: new GeminiService({}), botToken: '',
      devUserId: user, adminIds: [user], nodeEnv: 'test' }));
    const dashboard = await api.get('/api/dashboard').expect(200);
    const date = dashboard.body.todayKey;
    const check = await api.post('/api/meal-check').send({ text: '200 g rendang sapi' }).expect(200);
    const path = `/api/meal-check/${check.body.id}/log`;
    const input = { revision: check.body.revision, servingSelection: { servings: 3, share: 1 }, paidIdr: 14667 };
    const [first, second] = await Promise.all([api.post(path).send(input).expect(200), api.post(path).send(input).expect(200)]);
    expect(first.body).toEqual(second.body);
    expect(first.body).toMatchObject({ paidIdr: 14667, multiplier: 1,
      items: [{ portion: '66.67 g' }], totals: { calories: 129, proteinG: 15.1 } });
    const [log] = await repo.listFoodLogsByDateRange(user, date, date);
    expect(log).toEqual(first.body);
    expect((await api.get('/api/food-budget').expect(200)).body.recorded.day).toBe(14667);
  }, 30_000);

  it('replays concurrent guarded workout edits without adding the time twice', async () => {
    const user = 'emulator-workout-edit';
    const api = request(createApiApp({ repo, gemini: new GeminiService({}), botToken: '',
      devUserId: user, adminIds: [user], nodeEnv: 'test' }));
    const dateKey = (await api.get('/api/dashboard').expect(200)).body.todayKey;
    const entry = await repo.createActivityLog(user, {
      telegramId: user, dateKey, loggedAt: now, name: 'HIIT', durationMin: 32, reportedDurationSeconds: 1897,
      caloriesBurned: 127, status: 'confirmed', multiplier: 1, source: 'webapp'
    });
    const path = `/api/activities/${entry.id}`;
    const change = { revision: 0, deltaMin: 5, editRequestId: randomUUID() };
    const [first, second] = await Promise.all([api.patch(path).send(change).expect(200), api.patch(path).send(change).expect(200)]);
    expect(first.body).toEqual(second.body);
    expect(await repo.getActivityLog(user, entry.id)).toMatchObject({
      revision: 1, durationMin: 37, reportedDurationSeconds: 2197, caloriesBurned: 127
    });
  }, 30_000);

  it('deduplicates repeat requests and prevents replay after undo', async () => {
    const user = 'release11-repeat';
    const dateKey = '2026-12-13';
    await db.doc(`users/${user}`).set({ telegramId: user, timezone: 'Asia/Jakarta' });
    const totals = { calories: 400, proteinG: 20, carbsG: 50, fatG: 12, fiberG: 2 };
    const source = await repo.createFoodLog(user, { telegramId: user, dateKey, loggedAt: now,
      mealType: 'lunch', rawInput: '', items: [{ name: 'Lunch', portion: 'Plate', ...totals }],
      totals, multiplier: 1, status: 'confirmed', source: 'text' });
    const payload = { source: { kind: 'log' as const, id: source.id }, dateKey, requestId: 'one' };
    const [first, second] = await Promise.all([repo.repeatMeal(user, payload), repo.repeatMeal(user, payload)]);
    expect(first).toMatchObject({ id: 'repeat-one', dateKey, totals });
    expect(second).toEqual(first);
    await repo.deleteFoodLog(user, 'repeat-one');
    expect(await repo.repeatMeal(user, payload)).toBeNull();
    expect(await repo.getFoodLog(user, source.id)).toEqual(source);
  }, 30_000);

  it('discards every staged Firestore write if a middle meal collides and reuses the analysis on retry', async () => {
    const owner = 'emulator-quick-batch';
    const gemini = new GeminiService({});
    const estimate = vi.spyOn(gemini, 'estimateBatchMealsFromText').mockResolvedValue(
      ([['breakfast', 142], ['lunch', 492], ['snack', 133]] as const).map(([mealTypeSuggestion, calories]) => {
        const totals = { calories, proteinG: 10, carbsG: 20, fatG: 5, fiberG: 0 };
        return { mealTypeSuggestion, totals, items: [{ name: mealTypeSuggestion, portion: '1 bowl', ...totals }], aiNote: '' };
      })
    );
    const api = request(createApiApp({ repo, gemini, botToken: '', devUserId: owner, adminIds: [owner], nodeEnv: 'test' }));
    const dateKey = (await api.get('/api/dashboard').expect(200)).body.todayKey;
    const requestId = randomUUID();
    const key = quickLogKey('food', requestId);
    const id = `ql-${createHash('sha256').update(key).digest('hex')}`;
    const logs = db.doc(`users/${owner}`).collection('foodLogs');
    const collision = logs.doc(id + '-1');
    await collision.set({ marker: true });
    const input = { requestId, draftOwner: owner, dateKey, text: 'Pagi telur, siang nasi, sore es kopi susu' };
    const status = `/api/quick-logs/food/${requestId}`;
    await api.post('/api/logs').send(input).expect(500);
    expect((await logs.get()).docs.map((log) => log.id)).toEqual([collision.id]);
    await api.get(status).expect(200, { state: 'retry' });
    await collision.delete();
    const [first, second] = await Promise.all([api.post('/api/logs').send(input), api.post('/api/logs').send(input)]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(first.body).toEqual(second.body);
    expect(first.body.batchLogs.map((log: { totals: { calories: number } }) => log.totals.calories)).toEqual([142, 492, 133]);
    expect(estimate).toHaveBeenCalledTimes(1);
    const entries = first.body.batchLogs.map(({ id, revision }: { id: string; revision?: number }) => ({ id, revision: revision ?? 0 }));
    await api.patch(`/api/logs/${entries[1].id}`).send({ scaleMultiplier: .5 }).expect(200);
    await api.delete(status).send({ entries }).expect(409);
    expect((await repo.listFoodLogsByDateRange(owner, dateKey, dateKey)).map((meal) => meal.totals.calories).sort()).toEqual([133, 142, 246]);
  }, 30_000);

  it('serializes an adaptive change with a competing planned meal log', async () => {
    const id = 'release13-adaptation';
    const timezone = 'Asia/Jakarta';
    const dateKey = getLocalDateKey(new Date(), timezone);
    await db.doc(`users/${id}`).set({ telegramId: id, timezone, onboardingStep: 'done' });
    const user = (await repo.getUser(id))!;
    const totals = { calories: 500, proteinG: 25, carbsG: 60, fatG: 17, fiberG: 4 };
    const dinner = { mealType: 'dinner' as const, title: 'Original dinner', description: 'Rice plate', ...totals };
    const day = { dayLabel: 'Today', meals: [dinner], totalCalories: 500 };
    const plan = await repo.saveMealPlan(id, { checked: true, period: 'daily', createdAt: new Date().toISOString(),
      startDateKey: dateKey, summaryNote: '', days: [day] });
    const selection = { planId: plan.id, dayIndex: 0, revision: 0 };
    const replacement = { ...dinner, title: 'Different dinner' };
    const [swap, log] = await Promise.all([
      repo.replaceMealPlanDay(id, selection, withMealReplacements(day, [{ itemIndex: 0, meal: replacement }], dateKey),
        { dateKey, user, slots: ['dinner'] }),
      repo.createPlannedFoodLog(id, { telegramId: id, dateKey, source: 'plan', mealType: 'dinner',
        loggedAt: now, status: 'confirmed', multiplier: 1, items: [], totals, rawInput: dinner.title,
        planned: { ...selection, itemIndex: 0 } }, 'release13-planned-log')
    ]);
    expect(Number(swap) + Number(log !== null)).toBe(1);
    expect((await repo.getLatestMealPlan(id))?.days[0].meals[0].title).toBe(swap ? replacement.title : dinner.title);
    expect(await repo.listFoodLogsByDateRange(id, dateKey, dateKey)).toHaveLength(log ? 1 : 0);
  }, 30_000);

  it('atomically redeems a Telegram QR approval into only one browser session', async () => {
    const login = createTelegramLogin('emulator');
    const challenge = readTelegramLogin('emulator', login.challenge)!;
    const approve = { decision: 'approve', telegramId: '551' } as const;
    const decisions = await Promise.all([repo.decideTelegramLogin(challenge, approve), repo.decideTelegramLogin(challenge, approve)]);
    expect(decisions.filter(Boolean)).toHaveLength(1);
    const keys = ['telegram-session-a', 'telegram-session-b'];
    const expiresAt = Date.now() + 60_000;
    const attempts = await Promise.all(keys.map((key) => repo.redeemTelegramLogin(challenge, key, expiresAt)));
    expect(attempts.sort()).toEqual(['expired', 'signed_in']);
    const sessions = (await Promise.all(keys.map((key) => repo.getTelegramBrowserSession(key)))).filter(Boolean);
    expect(sessions).toEqual([{ telegramId: '551', expiresAt }]);
  }, 30_000);

  it('claims a 7-day trial exactly once across concurrent Firestore transactions', async () => {
    const id = 'firestore-trial';
    const results = await Promise.all(Array.from({ length: 3 }, () => startFreeTrial(repo, id, 'Trial', new Date(now))));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await repo.getAllowedUserByTelegramId(id)).toMatchObject({ source: 'trial', expiresAt: '2026-01-08T00:00:00.000Z' });
    await repo.deleteAllowedUser(`id_${id}`);
    expect(await startFreeTrial(repo, id)).toBe(false);
  }, 30_000);

  it('deletes the full profile subtree through the admin API and can retry an orphaned subtree', async () => {
    const user = db.doc('users/delete-target');
    const otherUser = db.doc('users/other-user');
    const profileRecords = [
      user,
      user.collection('foodLogs').doc('meal'),
      user.collection('weightLogs').doc('weigh-in'),
      user.collection('chatHistory').doc('reply'),
      user.collection('activityLogs').doc('workout'),
      user.collection('mealPlans').doc('plan').collection('details').doc('recipe')
    ];
    const retained = [
      otherUser.collection('chatHistory').doc('reply'),
      db.doc('allowedUsers/id_delete-target'),
      db.doc('payments/delete-target-receipt'),
      db.doc('accessRequests/delete-target')
    ];
    const batch = db.batch();
    for (const ref of [...profileRecords, ...retained]) batch.set(ref, { test: true });
    await batch.commit();

    const app = createApiApp({
      repo, gemini: new GeminiService({}), botToken: '', adminIds: ['123'],
      devUserId: '123', nodeEnv: 'test'
    });
    await request(app).delete('/api/admin/profiles/delete-target').expect(200, { ok: true });
    expect((await db.getAll(...profileRecords)).every((snapshot) => !snapshot.exists)).toBe(true);
    expect((await db.getAll(...retained)).every((snapshot) => snapshot.exists)).toBe(true);

    const orphan = user.collection('chatHistory').doc('orphan');
    await orphan.set({ test: true });
    await request(app).delete('/api/admin/profiles/delete-target').expect(200, { ok: true });
    expect((await orphan.get()).exists).toBe(false);
  }, 30_000);

  it('selects up to 100 pending access requests, newest first, beyond the first 100 stored records', async () => {
    const requests = db.collection('accessRequests');
    const batch = db.batch();
    for (let i = 0; i < 105; i++) {
      for (const status of ['approved', 'pending']) {
        const telegramId = `${status}-${String(i).padStart(3, '0')}`;
        batch.set(requests.doc(telegramId), {
          telegramId,
          status,
          requestedAt: new Date(Date.parse(now) + i * 1000).toISOString()
        });
      }
    }
    await batch.commit();

    const pending = await repo.listPendingAccessRequests();
    expect(pending).toHaveLength(100);
    expect(pending.every((entry) => entry.status === 'pending')).toBe(true);
    expect(pending[0].telegramId).toBe('pending-104');
    expect(pending.at(-1)?.telegramId).toBe('pending-005');
  }, 30_000);

  it('deduplicates concurrent planned logs and preserves other days when the same day is edited twice', async () => {
    const user = 'plan-fixture';
    const plan = await repo.saveMealPlan(user, { checked: true, period: 'weekly', createdAt: now, summaryNote: '', days: [
      { dayLabel: 'Day 1', meals: [], totalCalories: 0 },
      { dayLabel: 'Day 2', meals: [], totalCalories: 0 }
    ] });
    const entry = { planId: plan.id, dayIndex: 1, revision: 0, itemIndex: 0 };
    const log = {
      telegramId: user, dateKey: '2026-01-01', loggedAt: now, source: 'plan', planned: entry,
      rawInput: 'Nasi', mealType: 'breakfast', items: [], multiplier: 1, status: 'confirmed',
      totals: { calories: 120, proteinG: 3, carbsG: 27, fatG: 0, fiberG: 1 }
    } as const;
    const saves = await Promise.all([repo.createFoodLog(user, { ...log, items: [] }, 'planned-log'),
      repo.createFoodLog(user, { ...log, items: [] }, 'planned-log')]);
    expect(saves[0]).toEqual(saves[1]);
    expect(await repo.listFoodLogsByDateRange(user, log.dateKey, log.dateKey)).toHaveLength(1);

    const edits = await Promise.all([100, 200].map((totalCalories) => repo.replaceMealPlanDay(user, entry, {
      dayLabel: 'Day 2', meals: [], totalCalories
    })));
    expect(edits.sort()).toEqual([false, true]);
    const saved = await repo.getLatestMealPlan(user);
    expect(saved?.days[0]).toEqual(plan.days[0]);
    expect(saved?.days[1].revision).toBe(1);
  }, 30_000);

  it('commits each distinct charge and entitlement together, even with concurrent duplicate delivery', async () => {
    const purchase: Omit<PaymentRecord, 'id'> = {
      telegramId: '42', username: 'tester', currency: 'XTR', amount: 150,
      daysGranted: 30, telegramPaymentChargeId: 'charge-one', createdAt: now
    };
    const invite = db.doc('allowedUsers/u_tester');
    await invite.set({
      id: 'u_tester', username: 'tester', status: 'active', source: 'manual',
      expiresAt: '2026-01-10T00:00:00.000Z', createdAt: now, updatedAt: now
    });
    const outcomes = await Promise.all([
      repo.recordStarsPayment(purchase, 'Tester'),
      repo.recordStarsPayment(purchase, 'Tester'),
      repo.recordStarsPayment({ ...purchase, telegramPaymentChargeId: 'charge-two' }, 'Tester')
    ]);
    expect(outcomes.filter(Boolean)).toHaveLength(2);
    expect((await invite.get()).exists).toBe(false);
    expect((await repo.getAllowedUserByTelegramId('42'))?.expiresAt).toBe('2026-03-11T00:00:00.000Z');
    const payments = await db.collection('payments').where('telegramId', '==', '42').get();
    expect(payments.docs.map((entry) => entry.get('telegramPaymentChargeId')).sort())
      .toEqual(['charge-one', 'charge-two']);

    const legacy = { ...purchase, id: 'legacy-random-id', telegramPaymentChargeId: 'legacy-charge' };
    await db.collection('payments').doc(legacy.id).set(legacy);
    expect(await repo.recordStarsPayment(legacy, 'Tester')).toBeNull();
    expect((await repo.getAllowedUserByTelegramId('42'))?.expiresAt).toBe('2026-03-11T00:00:00.000Z');
  }, 30_000);

  it('applies an edited nutrition target once under concurrent requests', async () => {
    const ref = db.doc('users/goal-target');
    const old = { bmr: 1600, tdee: 2200, calories: 2500, proteinG: 140, carbsG: 300, fatG: 65, fiberG: 35 };
    await ref.set({ telegramId: 'goal-target', goal: 'gain', targets: old, onboardingStep: 'done' });
    const user = (await repo.getUser('goal-target'))!;
    const targets = { ...old, calories: 2600, carbsG: 325 };
    const results = await Promise.all([
      repo.updateNutritionPlan(user, { targets, targetUpdatedAt: now }),
      repo.updateNutritionPlan(user, { targets, targetUpdatedAt: now })
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect((await ref.get()).data()).toMatchObject({ targets, targetUpdatedAt: expect.any(String) });
  }, 30_000);

  it('keeps the profile and daily weigh-in together and cannot create an orphan weigh-in', async () => {
    const log = { dateKey: '2026-01-01', loggedAt: now, weightKg: 70.2 };
    const existing = db.doc('users/weigh-in-target');
    await existing.set({ telegramId: 'weigh-in-target', weightKg: 70 });
    await expect(repo.recordUserWeight('weigh-in-target', log)).resolves.toEqual(log);
    expect((await existing.get()).get('weightKg')).toBe(70.2);
    expect(await repo.listWeightLogs('weigh-in-target')).toEqual([log]);

    await expect(repo.recordUserWeight('no-such-profile', log)).rejects.toThrow();
    expect(await repo.listWeightLogs('no-such-profile')).toEqual([]);
  }, 30_000);

  it('commits a weigh-in and its calorie target together when two requests overlap', async () => {
    const telegramId = 'weigh-in-calories';
    await db.doc(`users/${telegramId}`).set({
      telegramId, onboardingStep: 'done', gender: 'female', age: 35, heightCm: 165,
      weightKg: 70, activityLevel: 'active', goal: 'lose', targetWeightKg: 65
    });
    const entry = { dateKey: '2026-01-01', loggedAt: now };
    await Promise.all([
      repo.recordUserWeight(telegramId, { ...entry, weightKg: 65 }),
      repo.recordUserWeight(telegramId, { ...entry, weightKg: 66 })
    ]);

    const logs = await repo.listWeightLogs(telegramId);
    expect(logs).toHaveLength(1);
    const { weightKg } = logs[0];
    const targets = weightKg === 65 ? { tdee: 2346, calories: 2346 } : { tdee: 2358, calories: 1886 };
    expect(await repo.getUser(telegramId)).toMatchObject({ weightKg, targets });
  }, 30_000);

  it('commits meal plans and AI credits in one Firestore transaction and replays the saved plan', async () => {
    const uid = 'plan-credits-firestore';
    const owner = `web_${Buffer.from(uid).toString('base64url')}`;
    const gemini = new GeminiService({});
    const api = request(createApiApp({ repo, gemini, botToken: '', nodeEnv: 'test', defaultAccessMode: 'invite_only',
      verifyWebToken: async () => ({ uid, email_verified: true }) }));
    const auth = { Authorization: 'Bearer test-token' };
    await api.post('/api/profile/onboard').set(auth).send({ firstName: 'Ayu', language: 'en', timezone: 'Asia/Jakarta',
      gender: 'female', age: 28, heightCm: 163, weightKg: 63, goal: 'maintain', targetWeightKg: null, activityLevel: 'light' }).expect(201);
    await repo.consumeAiQuota(owner, (current) => ({ ...rollQuotaWindows(current, owner, new Date()), trialUsed: 13 }));
    const model = vi.spyOn(gemini, 'generateMealPlan').mockResolvedValue({ summaryNote: 'Fixture plan', days: [{
      dayLabel: 'Day 1', totalCalories: 410, meals: [{ mealType: 'lunch', title: 'Rice and tofu', description: 'One bowl',
        calories: 410, proteinG: 20, carbsG: 50, fatG: 14, fiberG: 4 }]
    }] });
    const intent = { period: 'daily', requestId: randomUUID() };
    const generate = (payload = intent) => api.post('/api/meal-plan').set(auth).send(payload);
    const concurrent = await Promise.all([generate(), generate()]);
    const first = concurrent.find(({ status }) => status === 201);
    expect(first).toBeDefined();
    expect(concurrent.every(({ status }) => [200, 201, 409].includes(status))).toBe(true);
    await generate().expect(200, first!.body);
    expect(model).toHaveBeenCalledTimes(1);
    expect((await repo.getAiQuota(owner))?.trialUsed).toBe(14);
    const second = await generate({ ...intent, requestId: randomUUID() }).expect(201);
    expect(second.body.id).not.toBe(first!.body.id);
    expect(model).toHaveBeenCalledTimes(2);
    expect((await repo.getAiQuota(owner))?.trialUsed).toBe(15);
    const saved = await db.doc(`users/${owner}`).collection('mealPlans').get();
    expect(saved.size).toBe(2);
  }, 30_000);

  it('persists AI usage events and enforces trial AI quota atomically under concurrent requests', async () => {
    const userId = 'quota-concurrent';
    await startFreeTrial(repo, userId, 'Concurrent', new Date(now));
    const accessRecord = await repo.getAllowedUserByTelegramId(userId);
    // Pre-seed to TRIAL_AI_LIMIT - 2 so only 2 concurrent requests may pass.
    await repo.consumeAiQuota(userId, () => ({
      userId,
      trialUsed: TRIAL_AI_LIMIT - 2,
      dayKey: '2026-01-01',
      dayUsed: 0,
      dayFeatures: {},
      monthKey: '2026-01',
      monthUsed: 0,
      monthFeatures: {},
      burstWindowStartMs: Date.now(),
      burstCount: 0,
      updatedAt: now
    }));

    const attempts = await Promise.allSettled(
      Array.from({ length: 4 }, () => enforceAiQuota({
        repo,
        userId,
        feature: 'food_text',
        language: 'id',
        isAdmin: false,
        accessRecord,
        now: new Date(now)
      }))
    );
    expect(attempts.filter((a) => a.status === 'fulfilled')).toHaveLength(2);
    expect(attempts.filter((a) => a.status === 'rejected')).toHaveLength(2);

    await repo.recordAiUsage({
      userId,
      channel: 'web',
      feature: 'food_text',
      model: 'gemini-3.5-flash-lite',
      promptTokens: 300,
      outputTokens: 100,
      thoughtsTokens: 20,
      cachedTokens: 0,
      usageMissing: false,
      costUsd: 0.00039,
      latencyMs: 210,
      cacheHit: false,
      createdAt: now
    });
    const events = await repo.listAiUsageEvents('2025-12-31T00:00:00.000Z', 10);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ userId, feature: 'food_text', costUsd: 0.00039 });
  }, 30_000);

  it('merges Firestore subcollections idempotently and redeems link approval only once concurrently', async () => {
    const webId = 'web_ZnMtMQ';
    const tgId = '9911';
    const created = createAccountLinkChallenge('test-bot-secret', webId, Date.now() + 60_000);
    const challenge = readAccountLinkChallenge('test-bot-secret', created.challenge)!;
    await repo.decideAccountLink(challenge, { decision: 'approve', telegramId: tgId, username: 'merge_tester' });

    const redemptions = await Promise.all([
      repo.consumeAccountLinkApproval(challenge),
      repo.consumeAccountLinkApproval(challenge)
    ]);
    expect(redemptions.filter(Boolean)).toHaveLength(1);

    await db.doc(`users/${webId}`).set({
      telegramId: webId, firstName: 'Web', language: 'id', timezone: 'Asia/Jakarta',
      onboardingStep: 'done', chatMode: 'default', createdAt: now, updatedAt: now
    });
    await db.doc(`users/${webId}/foodLogs/meal-w`).set({
      id: 'meal-w', telegramId: webId, dateKey: '2026-01-01', loggedAt: now,
      source: 'webapp', mealType: 'breakfast', rawInput: 'telur',
      items: [{ name: 'Telur', portion: '2 butir', calories: 155, proteinG: 13, carbsG: 1, fatG: 11, fiberG: 0 }],
      totals: { calories: 155, proteinG: 13, carbsG: 1, fatG: 11, fiberG: 0 }, multiplier: 1, status: 'confirmed'
    });
    await db.doc(`users/${tgId}`).set({
      telegramId: tgId, firstName: 'TG', username: 'merge_tester', language: 'id', timezone: 'Asia/Jakarta',
      onboardingStep: 'done', chatMode: 'default', createdAt: now, updatedAt: now
    });
    await db.doc(`users/${tgId}/foodLogs/meal-t`).set({
      id: 'meal-t', telegramId: tgId, dateKey: '2026-01-01', loggedAt: now,
      source: 'text', mealType: 'lunch', rawInput: 'soto',
      items: [{ name: 'Soto', portion: '1 porsi', calories: 350, proteinG: 20, carbsG: 35, fatG: 12, fiberG: 2 }],
      totals: { calories: 350, proteinG: 20, carbsG: 35, fatG: 12, fiberG: 2 }, multiplier: 1, status: 'confirmed'
    });
    await repo.upsertAllowedUser({
      id: `id_${tgId}`, telegramId: tgId, status: 'active', source: 'stars',
      expiresAt: '2027-01-01T00:00:00.000Z', createdAt: now, updatedAt: now
    });

    const merged = await executeAccountLinkMerge({
      repo,
      primaryAccountId: webId,
      primaryProvider: 'firebase',
      primaryProviderId: 'fb-1',
      primaryMeta: { email: 'm@example.com', signInProvider: 'google.com' },
      targetProvider: 'telegram',
      targetProviderId: tgId,
      targetMeta: { username: 'merge_tester' },
      keepProfileFrom: 'secondary'
    });
    expect(merged.canonicalAccountId).toBe(tgId);
    expect(await repo.resolveAccountId('firebase', 'fb-1')).toBe(tgId);
    expect(await repo.resolveAccountId('telegram', tgId)).toBe(tgId);
    expect(await repo.listFoodLogsByDateRange(tgId, '2026-01-01', '2026-01-01', true)).toHaveLength(2);
    expect((await db.doc(`users/${webId}`).get()).exists).toBe(false);
  }, 30_000);

  it('deduplicates concurrent passive health sync and reconciles IAP receipts atomically in Firestore', async () => {
    const userId = '9955';
    await db.doc(`users/${userId}`).set({
      telegramId: userId, firstName: 'Fit', language: 'id', timezone: 'Asia/Jakarta',
      weightKg: 70, onboardingStep: 'done', chatMode: 'default', createdAt: now, updatedAt: now
    });

    const actReceipt = passiveSyncReceiptId('activity', 'health_connect', 'hc-workout-concurrent');
    const actPayload = {
      telegramId: userId,
      dateKey: '2026-01-01',
      loggedAt: now,
      source: 'health_connect' as const,
      name: 'Cycling',
      durationMin: 40,
      intensity: 'moderate' as const,
      caloriesBurned: 320,
      multiplier: 1,
      status: 'confirmed' as const
    };
    const [a1, a2] = await Promise.all([
      repo.syncPassiveActivity(userId, actReceipt, actPayload),
      repo.syncPassiveActivity(userId, actReceipt, actPayload)
    ]);
    expect([a1.synced, a2.synced].sort()).toEqual([false, true]);
    expect(a1.log.id).toBe(a2.log.id);
    expect(await repo.listActivityLogsByDateRange(userId, '2026-01-01', '2026-01-01')).toHaveLength(1);

    const wtReceipt = passiveSyncReceiptId('weight', 'health_connect', 'hc-wt-concurrent');
    const wtEntry = { dateKey: '2026-01-02', weightKg: 69.2, note: 'Health Connect', loggedAt: '2026-01-02T07:00:00.000Z' };
    const [w1, w2] = await Promise.all([
      repo.syncPassiveWeight(userId, wtReceipt, wtEntry),
      repo.syncPassiveWeight(userId, wtReceipt, wtEntry)
    ]);
    expect([w1.synced, w2.synced].sort()).toEqual([false, true]);
    expect((await repo.getUser(userId))?.weightKg).toBe(69.2);

    const futureExpiry = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const txId = 'gpa.fs-001';
    const baseReceipt = {
      id: iapReceiptId('google_play', txId),
      accountId: userId,
      store: 'google_play' as const,
      productId: 'kalre_pro_monthly',
      plan: 'monthly' as const,
      transactionId: txId,
      currency: 'IDR',
      amountMinor: 49_000,
      status: 'active' as const,
      expiresAt: futureExpiry,
      verifiedAt: now,
      updatedAt: now
    };
    const granted = await repo.upsertIapReceiptAndAccess(
      baseReceipt,
      (existing, receipts) => reconcileIapAccess(userId, 'Fit', existing, receipts)
    );
    expect(granted.access).toMatchObject({ status: 'active', source: 'iap', expiresAt: futureExpiry });

    const refunded = await repo.upsertIapReceiptAndAccess(
      { ...baseReceipt, status: 'refunded', updatedAt: new Date().toISOString() },
      (existing, receipts) => reconcileIapAccess(userId, 'Fit', existing, receipts)
    );
    expect(Date.parse(refunded.access!.expiresAt!)).toBeLessThanOrEqual(Date.now());
  }, 30_000);
});
