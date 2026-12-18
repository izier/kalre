import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { componentTotals, foodPortionLabel, scaleComponent } from '../src/services/foodComponents.js';
import { GeminiService } from '../src/services/gemini.js';
import { DEFAULT_TIMEZONE, getLocalDateKey, shiftDateKey } from '../src/services/nutrition.js';
import type { FoodLog } from '../src/types/domain.js';

const items = [
  { name: 'Nasi putih', portion: '200 g', calories: 260, proteinG: 5.38, carbsG: 56.34, fatG: .56 },
  { name: 'Rendang', portion: '1 piece', calories: 280, proteinG: 25, carbsG: 0, fatG: 20 },
  { name: 'Kuah', portion: '2 tbsp', calories: 80, proteinG: 1, carbsG: 2, fatG: 8 }
];
const totals = componentTotals(items);
const today = getLocalDateKey(new Date(), DEFAULT_TIMEZONE);
const yesterday = shiftDateKey(today, -1);
const components = { revision: 0, edits: [
  { kind: 'existing', index: 0, factor: .5 },
  { kind: 'existing', index: 1, factor: 1 }
] };

async function setup() {
  const repo = new MemoryRepository();
  const gemini = new GeminiService({});
  const estimate = vi.spyOn(gemini, 'estimateFoodFromText').mockResolvedValue({ items, totals, aiNote: '' });
  const apiFor = (devUserId: string) => request(createApiApp({ repo, gemini, devUserId, botToken: '', nodeEnv: 'test', defaultAccessMode: 'open' }));
  const api = apiFor('42');
  await api.get('/api/dashboard').expect(200);
  const create = (patch: Partial<FoodLog> = {}) => repo.createFoodLog('42', {
    telegramId: '42', dateKey: yesterday, loggedAt: new Date().toISOString(), mealType: 'lunch',
    rawInput: '', source: 'photo', items, totals, multiplier: 1, status: 'confirmed', ...patch
  });
  return { repo, create, api, estimate, apiFor };
}

describe('v1.1 meal components, repeat logging and coverage', () => {
  it('scales from stable nutrition and quantities without accumulating rounding', () => {
    const split = scaleComponent(items[0], .3333333333);
    expect(split.portion).toBe('66.67 g');
    const restored = scaleComponent(split, 3);
    expect(restored).toMatchObject(items[0]);
    expect(scaleComponent(items[1], .5).portion).toBe('0.5 × 1 piece');
  });

  it('preserves a revised serving in history, favorites and repeats without copying the payment', async () => {
    const { api, repo } = await setup();
    const original = { name: 'Rendang sapi', portion: '200 g', calories: 386, proteinG: 45.2,
      carbsG: 15.6, fatG: 15.8, sugarG: 0, alcoholG: 2 };
    const source = await repo.createFoodLog('42', {
      telegramId: '42', dateKey: today, loggedAt: new Date().toISOString(), mealType: 'lunch',
      rawInput: '', source: 'text', items: [original], totals: componentTotals([original]), multiplier: 1,
      status: 'confirmed', paidIdr: 22000
    });
    const scaled = (await api.patch(`/api/logs/${source.id}`).send({ scaleMultiplier: .5 }).expect(200)).body;
    expect(scaled).toMatchObject({ paidIdr: 22000, items: [{ portion: '100 g', sugarG: 0, alcoholG: 1 }],
      totals: { calories: 193, proteinG: 22.6, sugarG: 0 } });
    expect((await api.get('/api/dashboard').expect(200)).body.todayLogs[0]).toEqual(scaled);
    const favorite = (await api.post('/api/saved-meals').send({ logId: source.id, name: 'Rendang lunch' }).expect(201)).body;
    expect(favorite.items).toEqual(scaled.items);
    const request = { source: { kind: 'saved', id: favorite.id }, dateKey: today, requestId: 'half-rendang' };
    const repeated = (await api.post('/api/repeat-meal').send(request).expect(200)).body;
    expect(repeated.items).toEqual(scaled.items);
    expect(repeated.totals).toEqual(scaled.totals);
    expect(repeated.paidIdr).toBeUndefined();
    await api.delete(`/api/logs/${repeated.id}`).expect(200);
    await api.post('/api/repeat-meal').send(request).expect(404);
    const restored = (await api.patch(`/api/logs/${source.id}/scale`).send({ multiplier: 1 }).expect(200)).body;
    expect(restored).toMatchObject({ items: [original], totals: source.totals, paidIdr: 22000 });
    expect((await repo.getSavedMeal('42', favorite.id))?.items).toEqual(scaled.items);
  });

  it('flags a previously scaled entry with no portion evidence and preserves its recorded values', async () => {
    const { api, create, repo } = await setup();
    const oldItem = { ...items[0], calories: 130 };
    const legacy = await create({ multiplier: .5, items: [oldItem], totals: componentTotals([oldItem]), paidIdr: 17000 });
    expect(foodPortionLabel(oldItem, 'en', legacy.multiplier)).toBe('Portion needs review');
    const favorite = (await api.post('/api/saved-meals').send({ logId: legacy.id, name: 'Legacy rice' }).expect(201)).body;
    expect(favorite.items[0]).toMatchObject({ calories: 130, portionUnverified: true });
    const repeated = (await api.post('/api/repeat-meal').send({
      source: { kind: 'log', id: legacy.id }, dateKey: today, requestId: 'legacy-rice'
    }).expect(200)).body;
    expect(foodPortionLabel(repeated.items[0], 'en', repeated.multiplier)).toBe('Portion needs review');
    expect(repeated.totals).toEqual(legacy.totals);
    expect(repeated.paidIdr).toBeUndefined();
    expect(await repo.getFoodLog('42', legacy.id)).toEqual(legacy);
  });

  it('saves a meal check once and ignores stale confirmations after a confirmed edit', async () => {
    const { api, apiFor, repo, estimate } = await setup();
    const check = (await api.post('/api/meal-check').send({ text: 'Nasi Padang' }).expect(200)).body;
    expect(check.basedOnPartialDiary).toBe(true);
    expect(await repo.listFoodLogsByDateRange('42', today, today)).toHaveLength(0);
    const endpoint = `/api/meal-check/${check.id}/log`;
    await apiFor('44').post(endpoint).send(components).expect(404);
    await api.post(endpoint).send({ revision: 0, edits: [] }).expect(422);
    const log = (await api.post(endpoint).send(components).expect(200)).body;
    expect(log).toMatchObject({ totals: { calories: 410 }, items: [
      { name: 'Nasi putih', portion: '100 g', calories: 130 }, items[1]
    ] });
    const patch = { revision: log.revision, edits: [{ kind: 'existing', index: 1, factor: 1 }] };
    await api.patch(`/api/logs/${log.id}/components`).send(patch).expect(200);
    await api.patch(`/api/logs/${log.id}/components`).send(patch).expect(409);
    const replay = (await api.post(endpoint).send({ portion: .5 }).expect(200)).body;
    expect(replay.totals.calories).toBe(280);
    expect(await repo.listFoodLogsByDateRange('42', today, today)).toHaveLength(1);
    expect(estimate).toHaveBeenCalledTimes(1);
  });

  it('preserves a legacy manual total and accepts reference additions to a photo draft', async () => {
    const { api, create, estimate } = await setup();
    const legacy = await create({ items: [{ ...items[1], portion: 'Manual nutrition', calories: 515 }],
      totals: { ...totals, calories: 515 } });
    const retrieved = await api.get(`/api/dashboard?date=${yesterday}`).expect(200);
    expect(retrieved.body.selectedDateLogs[0].totals.calories).toBe(515);
    const draft = await create({ status: 'pending' });
    const entry = await api.post(`/api/logs/${draft.id}/confirm-photo`).send({
      revision: 0, edits: [...components.edits, { kind: 'reference', query: 'nasi putih', grams: 50, factor: 1 }]
    }).expect(200);
    expect(entry.body.totals.calories).toBe(475);
    expect(entry.body.items[2].referenceId).toBe(169757);
    await api.delete(`/api/logs/${entry.body.id}?draft=1`).expect(200);
    const list = (await api.get(`/api/dashboard?date=${yesterday}`).expect(200)).body.selectedDateLogs;
    expect(list).toHaveLength(2);
    expect(list.find((log: FoodLog) => log.id === legacy.id).totals.calories).toBe(515);
    expect(estimate).not.toHaveBeenCalled();
  });

  it('copies private snapshots, preserves history and keeps a receipt after undo', async () => {
    const { api, apiFor, repo, create, estimate } = await setup();
    const first = await create();
    await create({ mealType: 'dinner' });
    const saved = (await api.post('/api/saved-meals').send({ logId: first.id, name: 'My order', vendor: 'Cafe' }).expect(201)).body;
    const choices = (await api.get(`/api/saved-meals?date=${today}`).expect(200)).body;
    expect(choices.yesterday).toHaveLength(2);
    expect(choices.saved[0].name).toBe('My order');
    const submission = { source: { kind: 'saved', id: saved.id }, requestId: 'one-request', dateKey: today };
    await apiFor('44').post('/api/repeat-meal').send(submission).expect(404);
    const newLog = (await api.post('/api/repeat-meal').send(submission).expect(200)).body;
    const updated = await api.patch(`/api/saved-meals/${saved.id}`).send({
      name: 'Different name', vendor: '', expectedUpdatedAt: saved.updatedAt, components
    }).expect(200);
    expect(updated.body.totals.calories).toBe(410);
    expect((await repo.getFoodLog('42', first.id))?.totals).toEqual(totals);
    expect((await repo.getFoodLog('42', newLog.id))?.totals).toEqual(totals);
    await repo.updateUser('42', { timezone: 'Pacific/Honolulu' });
    const retry = await api.post('/api/repeat-meal').send({ ...submission, dateKey: yesterday }).expect(200);
    expect(retry.body.dateKey).toBe(today);
    await api.delete(`/api/logs/${newLog.id}`).expect(200);
    await api.post('/api/repeat-meal').send(submission).expect(404);
    await api.post('/api/repeat-meal').send({ ...submission, requestId: 'new-intent' }).expect(200);
    await api.delete(`/api/saved-meals/${saved.id}`).expect(204);
    expect(await repo.getFoodLog('42', first.id)).not.toBeNull();
    expect(estimate).not.toHaveBeenCalled();
  });

  it('updates coverage on cached reviews without changing the logged-day denominator', async () => {
    const { api, create } = await setup();
    await create();
    const initial = (await api.post('/api/reviews/generate').expect(201)).body;
    expect(initial.coverage).toEqual({ complete: 0, partial: 0, unsure: 7, skipped: 0 });
    expect(initial.stats.daysLogged).toBe(1);
    await api.put(`/api/diary-days/${yesterday}`).send({ status: 'partial', skipped: ['breakfast'] }).expect(200);
    const reviews = (await api.get('/api/reviews').expect(200)).body;
    expect(reviews[0].coverage).toEqual({ complete: 0, partial: 1, unsure: 6, skipped: 1 });
    expect(reviews[0].stats.daysLogged).toBe(1);
    await create({ mealType: 'breakfast' });
    const dashboard = (await api.get(`/api/dashboard?date=${yesterday}`).expect(200)).body;
    expect(dashboard.diaryDay).toEqual({ dateKey: yesterday, status: 'partial', skipped: [] });
    expect(dashboard.reviews[0].coverage.skipped).toBe(0);
  });
});
