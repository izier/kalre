import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { GeminiService, type GeminiClientLike } from '../src/services/gemini.js';
import { rollQuotaWindows } from '../src/services/aiQuota.js';
import type { QuickLogChange, QuickLogReceipt, QuickLogRecord } from '../src/services/quickLog.js';

const batchText = 'Pagi 2 telur rebus, siang nasi padang rendang, sore es kopi susu';
const profile = { firstName: 'Sari', language: 'en', timezone: 'Asia/Jakarta', gender: 'female',
  age: 28, heightCm: 160, weightKg: 58, targetWeightKg: 54, goal: 'lose', activityLevel: 'moderate' };

async function setup() {
  const repo = new MemoryRepository();
  const generateContent = vi.fn<GeminiClientLike['models']['generateContent']>(async () => ({
    text: JSON.stringify({ meals: [
      { mealTypeSuggestion: 'breakfast', rawInput: 'Pagi 2 telur rebus', items: [
        { name: 'Eggs', portion: '2 pieces', proteinG: 12, carbsG: 1, fatG: 10 }] },
      { mealTypeSuggestion: 'lunch', rawInput: 'siang nasi padang rendang', items: [
        { name: 'Nasi padang', portion: '1 plate', proteinG: 26, carbsG: 52, fatG: 20 }] },
      { mealTypeSuggestion: 'snack', rawInput: 'sore es kopi susu', items: [
        { name: 'Iced coffee', portion: '1 cup', proteinG: 4, carbsG: 18, fatG: 5 }] }
    ] }),
    usageMetadata: { promptTokenCount: 30, candidatesTokenCount: 20 }
  }));
  const gemini = new GeminiService({ client: { models: { generateContent } } });
  const app = request(createApiApp({ repo, gemini, botToken: '123:test', nodeEnv: 'test',
    verifyWebToken: async (uid) => ({ uid, email_verified: true }) }));
  const auth = { Authorization: 'Bearer quick-log-test' };
  const other = { Authorization: 'Bearer other-quick-log-test' };
  await app.post('/api/profile/onboard').set(auth).send(profile).expect(201);
  await app.post('/api/profile/onboard').set(other).send(profile).expect(201);
  const initial = (await app.get('/api/dashboard').set(auth).expect(200)).body;
  const date = initial.todayKey as string;
  const owner = initial.user.telegramId as string;
  const payload = (text: string) => ({ requestId: randomUUID(), draftOwner: owner, dateKey: date, text });
  const dashboard = async () => (await app.get('/api/dashboard').set(auth).expect(200)).body;
  return { repo, app, auth, other, date, owner, payload, gemini, generateContent, dashboard };
}

describe('quick workout and meal save receipts', () => {
  it('saves an exact catalog food at zero AI checks and replays the same receipt', async () => {
    const { app, auth, repo, owner, payload, dashboard, generateContent } = await setup();
    await repo.consumeAiQuota(owner, (current) => ({ ...rollQuotaWindows(current, owner, new Date()), trialUsed: 15 }));
    await app.post('/api/logs').set(auth).send(payload('blueberry dessert')).expect(429);
    const catalog = (await app.get('/api/meal-components/catalog?q=white%20rice').set(auth).expect(200)).body;
    const reference = { query: catalog.matches[0].name, grams: 150 };
    const { item } = (await app.post('/api/meal-components/reference').set(auth).send(reference).expect(200)).body;
    const submission = { ...payload(`${reference.grams} g ${reference.query}`), reference };
    const first = await app.post('/api/logs').set(auth).send(submission).expect(201);
    expect(first.body.items).toEqual([item]);
    expect(first.body.totals.calories).toBe(Math.round(item.calories));
    await app.get(`/api/quick-logs/food/${submission.requestId}`).set(auth)
      .expect(200, { state: 'saved', receipt: { kind: 'food', logs: [first.body] } });
    await app.post('/api/logs').set(auth).send(submission).expect(200, first.body);
    await app.post('/api/logs').set(auth).send({ ...submission, reference: { ...reference, grams: 151 } }).expect(409);
    await app.post('/api/logs').set(auth).send({ ...payload('unknown'), reference: { query: 'unknown food', grams: 150 } }).expect(422);
    const state = await dashboard();
    expect(state.todayLogs).toHaveLength(1);
    expect(state.aiQuota.remaining).toBe(0);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('replays one workout through concurrent retries and keeps deliberate repeats separate', async () => {
    const { app, auth, other, payload, gemini, dashboard } = await setup();
    const workout = payload('HIIT 31:37 127 kcal');
    const original = gemini.estimateActivityFromText.bind(gemini);
    let release!: () => void;
    let claimed!: () => void;
    const wait = new Promise<void>((resolve) => { release = resolve; });
    const accepted = new Promise<void>((resolve) => { claimed = resolve; });
    const model = vi.spyOn(gemini, 'estimateActivityFromText').mockImplementationOnce(async (args) => {
      claimed();
      await wait;
      return original(args);
    });
    const submit = () => app.post('/api/activities').set(auth).send(workout);
    const status = `/api/quick-logs/activity/${workout.requestId}`;
    const saving = submit().then((res) => res);
    await accepted;
    try {
      await app.get(status).set(auth).expect(200, { state: 'processing' });
      await app.get(status).set(other).expect(200, { state: 'missing' });
      await app.post('/api/activities').set(other).send(workout).expect(409);
      await submit().expect(409).expect(({ body }) => expect(body.code).toBe('QUICK_LOG_PROCESSING'));
    } finally { release(); }
    const first = await saving;
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ caloriesBurned: 127, reportedDurationSeconds: 1897 });
    await app.get(status).set(auth).expect(200, { state: 'saved', receipt: { kind: 'activity', log: first.body } });
    await submit().expect(200, first.body);
    await app.post('/api/activities').set(auth).send({ ...workout, text: 'HIIT 31:37 300 kcal' }).expect(409);
    expect(model).toHaveBeenCalledTimes(1);
    expect((await dashboard()).todayActivityTotals).toMatchObject({ caloriesBurned: 127, durationSeconds: 1897, sessionsCount: 1 });
    await app.post('/api/activities').set(auth).send({ ...workout, requestId: randomUUID() }).expect(201);
    expect((await dashboard()).todayActivityTotals).toMatchObject({
      caloriesBurned: 254, durationSeconds: 3794, durationMin: 63, sessionsCount: 2
    });
    await app.delete(`/api/activities/${first.body.id}`).set(auth).expect(200);
    await submit().expect(410);
    await app.get(status).set(auth).expect(200, { state: 'removed' });
  });

  it('reuses completed analysis when a batch commit fails and supports atomic undo', async () => {
    const { app, auth, repo, dashboard, payload, generateContent } = await setup();
    const input = payload(batchText);
    const status = `/api/quick-logs/food/${input.requestId}`;
    let interrupted = false;
    const transact = repo.transactQuickLog.bind(repo);
    repo.transactQuickLog = <T>(owner: string, key: string,
      update: (record: QuickLogRecord | undefined, receipt: QuickLogReceipt | null) => QuickLogChange<T>) =>
      transact(owner, key, (record, receipt) => {
        const change = update(record, receipt);
        if (change.create?.kind === 'food' && change.create.logs.length === 3 && !interrupted) {
          interrupted = true;
          throw new Error('Interrupted before batch publication');
        }
        return change;
      });
    const submit = () => app.post('/api/logs').set(auth).send(input);
    await submit().expect(500);
    expect((await dashboard()).todayLogs).toHaveLength(0);
    expect((await dashboard()).aiQuota.remaining).toBe(14);
    await app.get(status).set(auth).expect(200, { state: 'retry' });
    const [first, second] = await Promise.all([submit(), submit()]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(first.body).toEqual(second.body);
    expect(first.body.batchLogs.map((log: { totals: { calories: number } }) => log.totals.calories)).toEqual([142, 492, 133]);
    expect(first.body.batchLogs.map((log: { mealType: string }) => log.mealType)).toEqual(['breakfast', 'lunch', 'snack']);
    expect(generateContent).toHaveBeenCalledTimes(1);
    expect((await dashboard()).aiQuota.remaining).toBe(14);
    await app.get(status).set(auth).expect(200, { state: 'saved', receipt: { kind: 'food', logs: first.body.batchLogs } });
    const entries = first.body.batchLogs.map(({ id, revision }: { id: string; revision?: number }) => ({ id, revision: revision ?? 0 }));
    await app.delete(status).set(auth).send({ entries: entries.map((entry: typeof entries[number], index: number) =>
      index === 1 ? { ...entry, revision: 99 } : entry) }).expect(409);
    expect((await dashboard()).todayLogs).toHaveLength(3);
    await app.delete(status).set(auth).send({ entries }).expect(204);
    expect((await dashboard()).todayLogs).toHaveLength(0);
    await submit().expect(410);
  });

  it('reports an older partial batch without creating more entries or claiming it was complete', async () => {
    const { app, auth, repo, date, owner, payload, dashboard, generateContent } = await setup();
    const input = payload(batchText);
    const totals = { calories: 142, proteinG: 12, carbsG: 1, fatG: 10, fiberG: 0 };
    await repo.createResumableLog(owner, `offline-text-${input.requestId}`, { kind: 'food', draft: {
      telegramId: owner, dateKey: date, loggedAt: new Date().toISOString(), source: 'webapp', rawInput: 'Pagi 2 telur rebus',
      status: 'confirmed', mealType: 'breakfast', multiplier: 1, totals, items: [{ name: 'Eggs', portion: '2', ...totals }]
    } });
    await app.post('/api/logs').set(auth).send(input).expect(409).expect(({ body }) => expect(body.code).toBe('QUICK_LOG_LEGACY'));
    expect((await dashboard()).todayTotals.calories).toBe(142);
    expect(generateContent).not.toHaveBeenCalled();
  });
});
