import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { GeminiService } from '../src/services/gemini.js';
import type { FoodLog } from '../src/types/domain.js';

async function setup() {
  const repo = new MemoryRepository();
  const gemini = new GeminiService({});
  const userId = 'diary-edits';
  const api = request(createApiApp({ repo, gemini, devUserId: userId, adminIds: [userId], botToken: '', nodeEnv: 'test' }));
  const dashboard = (await api.get('/api/dashboard').expect(200)).body;
  return { api, repo, gemini, userId, dateKey: dashboard.todayKey as string };
}

function guard(entry: { revision?: number }) {
  return { revision: entry.revision ?? 0, editRequestId: randomUUID() };
}

describe('reversible diary totals and reliable edit retries', () => {
  it('keeps both reference ingredients, serves the manual total in the diary and restores 388 kcal', async () => {
    const { api, gemini, dateKey } = await setup();
    const estimate = vi.spyOn(gemini, 'refineFoodEstimate');
    const logged = (await api.post('/api/logs').send({ text: '150 g nasi putih + 100 g rendang sapi' }).expect(201)).body;
    const path = `/api/logs/${logged.id}`;
    const original: FoodLog = (await api.patch(`${path}/paid`).send({ paidIdr: 22000 }).expect(200)).body;
    expect(original.totals.calories).toBe(388);
    expect(original.items).toHaveLength(2);
    expect(original.items.map((item) => item.portion)).toEqual(['150 g', '100 g']);
    expect(original.items.every((item) => item.evidence)).toBe(true);
    const body = { manualTotals: { ...original.totals, calories: 450 }, ...guard(original) };
    const first = (await api.patch(path).send(body).expect(200)).body;
    expect(first).toMatchObject({ paidIdr: 22000, totals: { calories: 450 }, nutritionOverride: { originalTotals: original.totals } });
    expect(first.items).toEqual(original.items);
    await api.patch(path).send(body).expect(200, first);
    await api.patch(path).send({ ...body, manualTotals: { ...body.manualTotals, calories: 999 } }).expect(409);
    const updatedDiary = (await api.get('/api/dashboard').expect(200)).body;
    expect(updatedDiary.todayLogs).toEqual([first]);
    expect(updatedDiary.todayTotals.calories).toBe(450);

    const edits = [{ kind: 'existing', index: 0, factor: 1 }, { kind: 'existing', index: 1, factor: .5 }];
    for (const [url, payload] of [
      [path, { correction: 'Half the rendang' }],
      [path, { scaleMultiplier: .5 }],
      [`${path}/scale`, { multiplier: .5 }],
      [`${path}/components`, { ...guard(first), edits }]
    ] as const) {
      await api.patch(url).send(payload).expect(409).expect(({ body }) => expect(body.code).toBe('DIARY_OVERRIDE_ACTIVE'));
    }
    expect(estimate).not.toHaveBeenCalled();

    const favorite = (await api.post('/api/saved-meals').send({ logId: original.id, name: 'Lunch' }).expect(201)).body;
    const adjustFavorite = { name: favorite.name, expectedUpdatedAt: favorite.updatedAt, components: { revision: 0, edits } };
    await api.patch(`/api/saved-meals/${favorite.id}`).send(adjustFavorite).expect(409);
    const repeated = (await api.post('/api/repeat-meal').send({
      dateKey, requestId: randomUUID(), source: { kind: 'saved', id: favorite.id }
    }).expect(200)).body;
    expect(repeated.totals.calories).toBe(450);
    expect(repeated.nutritionOverride).toEqual(first.nutritionOverride);
    expect(repeated.paidIdr).toBeUndefined();

    const second = (await api.patch(path).send({
      items: [{ name: 'Legacy clients sent one item' }], totals: { ...first.totals, calories: 460 }, ...guard(first)
    }).expect(200)).body;
    expect(second.items).toEqual(original.items);
    expect(second.nutritionOverride).toEqual(first.nutritionOverride);
    const restored = (await api.patch(path).send({ ...guard(second), restoreOriginalTotals: true }).expect(200)).body;
    expect(restored).toMatchObject({ paidIdr: 22000, nutritionOverride: null });
    expect(restored.items).toEqual(original.items);
    expect(restored.totals).toEqual(original.totals);

    const selected = { ...guard(repeated), edits, replaceManualTotals: true };
    const recalculated = (await api.patch(`/api/logs/${repeated.id}/components`).send(selected).expect(200)).body;
    expect(recalculated).toMatchObject({ nutritionOverride: null, totals: { calories: 292 }, items: [
      { portion: '150 g' }, { portion: '50 g' }
    ] });
    await api.patch(`/api/logs/${repeated.id}/components`).send(selected).expect(200, recalculated);
  });

  it('applies the same workout duration edit once and keeps the reported calorie value', async () => {
    const { api, repo, userId, dateKey } = await setup();
    const entry = await repo.createActivityLog(userId, {
      telegramId: userId, dateKey, loggedAt: new Date().toISOString(), name: 'HIIT', durationMin: 32,
      reportedDurationSeconds: 1897, caloriesBurned: 127, status: 'confirmed', multiplier: 1, source: 'webapp'
    });
    const path = `/api/activities/${entry.id}`;
    const change = { deltaMin: 5, ...guard(entry) };
    const [first, second] = await Promise.all([api.patch(path).send(change).expect(200), api.patch(path).send(change).expect(200)]);
    expect(first.body).toEqual(second.body);
    expect(first.body).toMatchObject({ revision: 1, reportedDurationSeconds: 2197, caloriesBurned: 127 });
    await api.patch(path).send({ ...change, deltaMin: 15 }).expect(409);
    await api.patch(path).send({ ...change, editRequestId: randomUUID() }).expect(409);
    expect((await api.get('/api/dashboard').expect(200)).body.todayActivityTotals)
      .toMatchObject({ durationSeconds: 2197, caloriesBurned: 127, sessionsCount: 1 });
  });
});
