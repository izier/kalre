import request from 'supertest';
import { Bot } from 'grammy';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { GeminiService } from '../src/services/gemini.js';
import { getLocalDateKey, shiftDateKey } from '../src/services/nutrition.js';
import { registerMealCheckHandlers } from '../src/bot/handlers/mealCheck.js';
import { scoreMealForGoal } from '../src/services/mealScore.js';

const target = { calories: 1800, proteinG: 100, carbsG: 200, fatG: 60, fiberG: 25, tdee: 2200, bmr: 1600, method: 'eer-2023' as const };
const totals = { calories: 600, proteinG: 35, carbsG: 60, fatG: 24, fiberG: 4 };
const imageBase64 = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(64)]).toString('base64');
const beforeLocalMidnight = new Date('2026-12-14T16:59:59.000Z');
const afterLocalMidnight = new Date('2026-12-14T17:00:01.000Z');
const comparisonChoices = [
  { label: '100 g rendang sapi', priceIdr: 17000, available: true },
  { label: '150 g nasi putih', priceIdr: 9000, available: true }
];

afterEach(() => vi.useRealTimers());

async function setup(accessMode: 'open' | 'invite_only' = 'open') {
  const repo = new MemoryRepository();
  const gemini = new GeminiService({});
  const dev = request(createApiApp({ repo, gemini, botToken: '', devUserId: '42', adminIds: ['42'], nodeEnv: 'test' }));
  await dev.get('/api/dashboard').expect(200);
  await repo.updateUser('42', { targets: target });
  const api = request(createApiApp({ repo, gemini, botToken: '', devUserId: '42', defaultAccessMode: accessMode, nodeEnv: 'test' }));
  const user = (await repo.getUser('42'))!;
  const date = getLocalDateKey(new Date(), user.timezone);
  return { repo, gemini, api, dev, date };
}

describe('pre-meal decisions', () => {
  it('pins checks to the account day and still allows direct logging on an earlier date', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(beforeLocalMidnight);
    const { api, repo, gemini, date } = await setup();
    const yesterday = shiftDateKey(date, -1);
    const estimate = vi.spyOn(gemini, 'estimateFoodFromText');
    const photo = vi.spyOn(gemini, 'readMealCheckPhoto');
    expect(date).toBe('2026-12-14');
    await api.post('/api/meal-check').send({ text: '100 g rendang sapi', dateKey: yesterday })
      .expect(409).expect(({ body }) => expect(body.code).toBe('MEAL_CHECK_DATE_CHANGED'));
    await api.post('/api/meal-check').send({ imageBase64, dateKey: yesterday }).expect(409);
    await api.post('/api/meal-comparison').send({ requestId: 'past-date', dateKey: yesterday, choices: comparisonChoices }).expect(409);
    await api.get(`/api/food-budget?date=${yesterday}`).expect(409);
    expect(estimate).not.toHaveBeenCalled();
    expect(photo).not.toHaveBeenCalled();
    expect(await repo.listFoodLogsByDateRange('42', yesterday, date, false)).toEqual([]);

    const historical = await api.post('/api/logs').send({ dateKey: yesterday, text: '150 g nasi putih' }).expect(201);
    expect(historical.body).toMatchObject({ dateKey: yesterday, totals: { calories: 195 } });
    const comparison = await api.post('/api/meal-comparison').send({ requestId: 'today-date', dateKey: date, choices: comparisonChoices }).expect(200);
    expect(comparison.body.dateKey).toBe(date);
    expect(comparison.body.choices.every((row: { estimate: { dateKey: string } }) => row.estimate.dateKey === date)).toBe(true);
    const selected = comparison.body.choices[0].estimate;
    const path = `/api/meal-check/${selected.id}/log`;
    const serving = { revision: selected.revision, servingSelection: { servings: 1, share: 1 } };
    await api.post(path).send({ ...serving, dateKey: yesterday }).expect(409);
    const receipt = await api.post(path).send({ ...serving, dateKey: date, paidIdr: 17000 }).expect(200);
    expect(receipt.body).toMatchObject({ dateKey: date, totals: { calories: 193 }, paidIdr: 17000 });
    const dashboard = await api.get(`/api/dashboard?date=${yesterday}`).expect(200);
    expect(dashboard.body).toMatchObject({ todayKey: date, selectedDateKey: yesterday, todayTotals: { calories: 193 },
      selectedDateTotals: { calories: 195 } });
  });

  it('rejects a pending check after local midnight and replays an acknowledged save without a new entry', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(beforeLocalMidnight);
    const { api, repo, date, gemini } = await setup();
    const first = (await api.post('/api/meal-check').send({ dateKey: date, text: '100 g rendang sapi' }).expect(200)).body;
    const pending = (await api.post('/api/meal-check').send({ dateKey: date, text: '150 g nasi putih' }).expect(200)).body;
    const input = { dateKey: date, revision: first.revision, portion: 1, paidIdr: 17000 };
    const path = `/api/meal-check/${first.id}/log`;
    const saved = await api.post(path).send(input).expect(200);
    vi.setSystemTime(afterLocalMidnight);
    const tomorrow = shiftDateKey(date, 1);
    await api.post(path).send(input).expect(200, saved.body);
    const confirmation = `/api/meal-check/${pending.id}/log`;
    await api.post(confirmation).send({ dateKey: date, revision: pending.revision, portion: 1 })
      .expect(409).expect(({ body }) => expect(body.code).toBe('MEAL_CHECK_DATE_CHANGED'));
    const refine = vi.spyOn(gemini, 'refineFoodEstimate');
    await api.post(`/api/meal-check/${pending.id}/refine`).send({ dateKey: date, detail: '200 g', revision: pending.revision }).expect(409);
    expect(refine).not.toHaveBeenCalled();
    expect((await repo.getFoodLog('42', pending.id))?.status).toBe('pending');
    expect(await repo.listFoodLogsByDateRange('42', date, date)).toHaveLength(1);
    expect(await repo.listFoodLogsByDateRange('42', tomorrow, tomorrow)).toEqual([]);
    expect((await api.get('/api/dashboard').expect(200)).body.todayKey).toBe(tomorrow);
  });

  it.each(['text', 'photo', 'batched comparison'])('does not move an in-flight %s estimate onto the next day', async (flow) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(beforeLocalMidnight);
    const { api, repo, gemini, date } = await setup();
    const estimate = { items: [{ name: 'Rice', portion: '150 g', ...totals }], totals, aiNote: '' };
    const rollOver = () => { vi.setSystemTime(afterLocalMidnight); return estimate; };
    if (flow === 'text') {
      vi.spyOn(gemini, 'estimateFoodFromText').mockImplementation(async () => rollOver());
      await api.post('/api/meal-check').send({ dateKey: date, text: 'Rice' }).expect(409);
    } else if (flow === 'photo') {
      vi.spyOn(gemini, 'readMealCheckPhoto').mockImplementation(async () => ({ kind: 'meal', estimate: rollOver() }));
      await api.post('/api/meal-check').send({ dateKey: date, imageBase64 }).expect(409);
    } else {
      vi.spyOn(gemini, 'compareMenuChoices').mockImplementation(async () => ({ estimates: [rollOver(), estimate], reasons: [], coachSummary: '' }));
      await api.post('/api/meal-comparison').send({ dateKey: date, requestId: 'crossed-midnight', menuContext: 'Two dishes', choices: comparisonChoices }).expect(409);
    }
    expect(await repo.listFoodLogsByDateRange('42', date, shiftDateKey(date, 1), false)).toEqual([]);
  });

  it('rebuilds a cached today insight when viewing the same date as history', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(beforeLocalMidnight);
    const { api, date, repo } = await setup();
    await repo.updateUser('42', { language: 'en' });
    await api.post('/api/logs').send({ dateKey: date, text: '150 g nasi putih' }).expect(201);
    const endpoint = `/api/insight?date=${date}`;
    await api.get(endpoint).expect(200).expect(({ body }) => expect(body.historical).toBe(false));
    vi.setSystemTime(afterLocalMidnight);
    const historicalDashboard = await api.get(`/api/dashboard?date=${date}`).expect(200);
    expect(historicalDashboard.body.selectedDateInsight).toBeNull();
    const historical = await api.get(endpoint).expect(200);
    expect(historical.body).toMatchObject({ dateKey: date, historical: true });
    expect(historical.body.feedback).toContain('195');
    expect(JSON.stringify(historical.body)).not.toMatch(/\btoday\b/i);
  });

  it('uses confirmed intake and saves the chosen portion once', async () => {
    const { api, repo, gemini, date } = await setup();
    await repo.createFoodLog('42', {
      telegramId: '42', dateKey: date, loggedAt: new Date().toISOString(), source: 'text', mealType: 'breakfast', rawInput: 'Breakfast',
      items: [], totals: { ...totals, calories: 1200, proteinG: 50 }, multiplier: 1, status: 'confirmed'
    });
    const estimate = vi.spyOn(gemini, 'estimateFoodFromText').mockResolvedValue({ items: [{ name: 'Nasi Padang', portion: '1 plate', ...totals }], totals, aiNote: '' });
    const { body: check } = await api.post('/api/meal-check').send({ text: 'Nasi Padang, one plate' }).expect(200);
    expect(estimate).toHaveBeenCalledWith(expect.objectContaining({ forMealCheck: true }));
    expect(check).toMatchObject({ kind: 'meal', fit: 'close', remainingCalories: 600, remainingProteinG: 50, afterCalories: 0,
      afterProteinG: 15, range: { low: 450, high: 750 }, half: { calories: 300, proteinG: 17.5 } });
    expect((await api.get('/api/history').expect(200)).body.foodLogs).toHaveLength(1);
    await api.post(`/api/meal-check/${check.id}/log`).send({ portion: 0.5 }).expect(200);
    const repeat = (await api.post(`/api/meal-check/${check.id}/log`).send({ portion: 1 }).expect(200)).body;
    expect(repeat).toMatchObject({ multiplier: 0.5, totals: { calories: 300 }, status: 'confirmed' });
    expect((await api.get('/api/history').expect(200)).body.foodLogs).toHaveLength(2);
  });

  it.each([
    [1, 1, '200 g', 386, 45.2],
    [2, 1, '100 g', 193, 22.6],
    [2, .5, '50 g', 97, 11.3],
    [3, 1, '66.67 g', 129, 15.1],
    [20, .5, '5 g', 10, 1.1]
  ])('confirms %s equal servings at share %s from the original estimate', async (servings, share, portion, calories, proteinG) => {
    const { api, gemini, repo, date } = await setup();
    const model = vi.spyOn(gemini, 'compareMenuChoices');
    const { body: comparison } = await api.post('/api/meal-comparison').send({
      requestId: 'split-rendang', priority: 'score', choices: [
        { label: '200 g rendang sapi', priceIdr: 44000, servings, available: true },
        { label: '200 g gado-gado', priceIdr: 23000, available: true }
      ]
    }).expect(200);
    expect(model).not.toHaveBeenCalled();
    const estimate = comparison.choices[0].estimate;
    expect(estimate).toMatchObject({ calories: 386, items: [{ portion: '200 g' }] });
    const path = `/api/meal-check/${estimate.id}/log`;
    const confirmation = { revision: estimate.revision, servingSelection: { servings, share } };
    const saved = (await api.post(path).send(confirmation).expect(200)).body;
    expect(saved).toMatchObject({ multiplier: 1, items: [{ portion }], totals: { calories, proteinG } });
    expect(saved.paidIdr).toBeUndefined();
    expect(saved.items[0].evidence).toEqual(estimate.items[0].evidence);
    expect(await repo.listFoodLogsByDateRange('42', date, date)).toHaveLength(1);
    expect((await api.get('/api/dashboard').expect(200)).body.todayLogs[0].totals.calories).toBe(calories);
    if (servings === 2 && share === 1) {
      const user = (await repo.getUser('42'))!;
      expect(comparison.coachSummary).toContain(`skor ${scoreMealForGoal({ totals: saved.totals,
        lang: user.language, goal: user.goal, targets: user.targets }).score}/100`);
    }
  });

  it('keeps a split payment idempotent and rejects mixed, stale and foreign confirmations', async () => {
    const { api, dev, repo, date } = await setup();
    const { body: estimate } = await api.post('/api/meal-check').send({ text: '200 g rendang sapi' }).expect(200);
    const path = `/api/meal-check/${estimate.id}/log`;
    const other = request(createApiApp({ repo, gemini: new GeminiService({}), botToken: '', devUserId: '43', adminIds: ['43'], nodeEnv: 'test' }));
    await other.get('/api/dashboard').expect(200);
    const valid = { revision: estimate.revision, servingSelection: { servings: 3, share: 1 }, paidIdr: 14667 };
    for (const servings of [0, 21, 2.5]) await api.post(path).send({ ...valid, servingSelection: { ...valid.servingSelection, servings } }).expect(422);
    await api.post(path).send({ ...valid, servingSelection: { servings: 3, share: .75 } }).expect(422);
    await api.post(path).send({ ...valid, portion: 1 }).expect(422);
    await api.post(path).send({ ...valid, edits: [{ kind: 'existing', index: 0, factor: 1 }] }).expect(422);
    await api.post(path).send({ ...valid, revision: valid.revision + 1 }).expect(409);
    await other.post(path).send(valid).expect(404);
    expect(await repo.listFoodLogsByDateRange('42', date, date)).toHaveLength(0);
    const [first, retry] = await Promise.all([api.post(path).send(valid).expect(200), api.post(path).send(valid).expect(200)]);
    expect(first.body).toEqual(retry.body);
    await api.post(path).send({ ...valid, paidIdr: 22000 }).expect(409);
    expect((await dev.get('/api/food-budget').expect(200)).body.recorded.day).toBe(14667);
    expect(await repo.listFoodLogsByDateRange('42', date, date)).toHaveLength(1);
  });

  it('starts component edits at the selected 1/40 share and leaves added ingredients at their stated amount', async () => {
    const { api } = await setup();
    const { body: estimate } = await api.post('/api/meal-check').send({ text: '200 g rendang sapi' }).expect(200);
    const { body: saved } = await api.post(`/api/meal-check/${estimate.id}/log`).send({
      revision: estimate.revision, servingSelection: { servings: 20, share: .5 },
      componentEdits: [
        { kind: 'existing', index: 0, factor: .5 },
        { kind: 'manual', factor: 1, item: { name: 'Sauce', portion: '10 g', calories: 20, proteinG: 0, carbsG: 5, fatG: 0 } }
      ]
    }).expect(200);
    expect(saved).toMatchObject({ items: [{ portion: '2.5 g' }, { portion: '10 g' }], totals: { calories: 25, proteinG: .6 } });
    const resized = await api.patch(`/api/logs/${saved.id}`).send({ scaleMultiplier: 2 }).expect(200);
    expect(resized.body.items.map((item: { portion: string }) => item.portion)).toEqual(['5 g', '20 g']);
    const restored = await api.patch(`/api/logs/${saved.id}`).send({ scaleMultiplier: 1 }).expect(200);
    expect(restored.body.totals).toEqual(saved.totals);
    expect(restored.body.items).toMatchObject(saved.items);
  });

  it('returns menu choices without making a food draft and uses measured portions without a scenario range', async () => {
    const { api, repo, gemini, date } = await setup();
    vi.spyOn(gemini, 'readMealCheckPhoto').mockResolvedValue({ kind: 'menu', options: ['Soto ayam', 'Nasi goreng'] });
    await api.post('/api/meal-check').send({ imageBase64 }).expect(200, { kind: 'menu', options: ['Soto ayam', 'Nasi goreng'] });
    expect(await repo.listFoodLogsByDateRange('42', date, date, false)).toEqual([]);
    const { body } = await api.post('/api/meal-check').send({ text: '150 g cooked white rice' }).expect(200);
    expect(body.kind).toBe('meal');
    expect(body.range).toBeNull();
    expect(body.items[0].referenceId).toBeDefined();
  });

  it('exposes only confirmed read-only history after expiry and denies revoked accounts', async () => {
    const { api, repo, date } = await setup('invite_only');
    const record = { id: 'id_42', telegramId: '42', status: 'active', source: 'trial', expiresAt: '2000-01-01T00:00:00Z',
      createdAt: '1999-12-28T00:00:00Z', updatedAt: '1999-12-28T00:00:00Z' } as const;
    await repo.upsertAllowedUser(record);
    const oldDate = shiftDateKey(date, -54);
    await repo.upsertWeightLog('42', { dateKey: oldDate, weightKg: 68, loggedAt: '2026-10-01T10:00:00Z' });
    await api.get('/api/dashboard').expect(403);
    await api.post('/api/meal-check').send({ text: 'Soto ayam' }).expect(403);
    await api.post('/api/weight').send({ weightKg: 69 }).expect(403);
    const history = await api.get(`/api/history?end=${oldDate}`).expect(200);
    expect(history.body.weightLogs).toMatchObject([{ dateKey: oldDate, weightKg: 68 }]);
    await repo.upsertAllowedUser({ ...record, status: 'revoked' });
    await api.get('/api/history').expect(403);
  });

  it('reports recent repeated use to admins without including meal contents', async () => {
    const { api, dev, repo, date } = await setup();
    for (const day of [date, date, shiftDateKey(date, -1)]) await repo.createFoodLog('42', {
      telegramId: '42', dateKey: day, loggedAt: `${day}T02:00:00Z`, mealCheck: true, source: 'text', mealType: 'lunch',
      rawInput: 'Dummy meal', items: [], totals, multiplier: 1, status: 'pending'
    });
    await api.get('/api/admin/meal-check-pilot').expect(403);
    await dev.get('/api/admin/meal-check-pilot').expect(200, { profiles: 1, triedCheck: 1, repeatCheck: 1, starsBuyers: 0, repeatStarsBuyers: 0 });
  });

  it('routes Telegram’s meal-check reply and half-serving button through the same confirmation flow', async () => {
    const { repo, gemini, date } = await setup();
    vi.spyOn(gemini, 'estimateFoodFromText').mockResolvedValue({ items: [{ name: 'Soto', portion: '1 bowl', ...totals }], totals, aiNote: '' });
    const botUser = { id: 123, is_bot: true as const, first_name: 'Kalre', username: 'kalreapp_bot' };
    const bot = new Bot('123:meal-check-test', { botInfo: { ...botUser, can_join_groups: false, can_read_all_group_messages: false,
      supports_inline_queries: false, supports_guest_queries: false, needs_inline_query_location: false,
      can_connect_to_business: false, has_main_web_app: true, has_topics_enabled: false, allows_users_to_create_topics: false,
      has_topic_sidebar: false, can_manage_bots: false, supports_join_request_queries: false } });
    const sent = vi.fn();
    bot.api.config.use(async (_previous, method, payload) => {
      sent(method, payload);
      return { ok: true, result: (method === 'sendMessage' ? { message_id: 100 } : true) as never };
    });
    registerMealCheckHandlers(bot, repo, gemini);
    const from = { id: 42, first_name: 'Ayu', is_bot: false };
    const chat = { id: 42, type: 'private' as const, first_name: 'Ayu' };
    await bot.handleUpdate({ update_id: 1, message: { message_id: 1, date: 1, from, chat, text: '/canieat',
      entities: [{ type: 'bot_command', offset: 0, length: 8 }] } });
    const prompt = sent.mock.calls[0][1].text;
    expect(sent.mock.calls[0][1].reply_markup).toEqual({ force_reply: true });
    await bot.handleUpdate({ update_id: 2, message: { message_id: 2, date: 2, from, chat, text: 'Soto ayam, satu mangkuk',
      reply_to_message: { message_id: 100, date: 1, from: botUser, chat, text: prompt } } });
    const [log] = await repo.listFoodLogsByDateRange('42', date, date, false);
    expect(log).toMatchObject({ status: 'pending', mealCheck: true });
    expect(sent.mock.calls.at(-1)?.[1].reply_markup.inline_keyboard[0][1].callback_data).toBe(`mc:save:h:${log.id}`);
    await bot.handleUpdate({ update_id: 3, callback_query: { id: 'meal-check-save', from, chat_instance: 'test',
      data: `mc:save:h:${log.id}`, message: { message_id: 100, date: 2, from: botUser, chat, text: 'Preview' } } });
    expect(await repo.getFoodLog('42', log.id)).toMatchObject({ status: 'confirmed', multiplier: .5,
      items: [{ portion: '0.5 × 1 bowl' }], totals: { calories: 300 } });
  });
});
