import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { createKalreBot } from '../src/bot/index.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { GeminiService, type GeminiClientLike } from '../src/services/gemini.js';
import { calculateDailyTargets, getLocalDateKey } from '../src/services/nutrition.js';
import type { UserProfile } from '../src/types/domain.js';

const telegramId = '42';
const botToken = '123:local';
const timezone = 'Asia/Jakarta';
const workout = { kind: 'activity', activity: { name: 'HIIT', durationText: '00:31:37', energyText: '127 kcal' } };
const telegramUser = { id: 42, is_bot: false, first_name: 'Test', language_code: 'id' };
const chat = { id: 42, type: 'private', first_name: 'Test' };

async function fixture() {
  const repo = new MemoryRepository();
  const now = new Date();
  const profile = { age: 30, gender: 'female', weightKg: 65, heightCm: 165, activityLevel: 'moderate', goal: 'maintain' } as const;
  const user: UserProfile = {
    ...profile, telegramId, language: 'id', timezone, targets: calculateDailyTargets(profile),
    reminders: { enabled: false, lastSent: {}, breakfast: '07:00', lunch: '12:00', dinner: '19:00',
      eveningCheckin: '20:30', weeklyReviewDay: 0, weeklyReviewTime: '20:00' },
    createdAt: now.toISOString(), updatedAt: now.toISOString(), onboardingStep: 'done', chatMode: 'default'
  };
  await repo.upsertUser(user);
  const generateContent = vi.fn<GeminiClientLike['models']['generateContent']>(async () => ({ text: JSON.stringify(workout) }));
  const gemini = new GeminiService({ client: { models: { generateContent } } });
  const bot = createKalreBot({ repo, gemini, botToken, webappUrl: '', adminIds: [], defaultAccessMode: 'open',
    starsProPrice: 150, starsProDays: 30 });
  bot.botInfo = {
    id: 123, is_bot: true, first_name: 'Kalre', username: 'kalre_test_bot', can_join_groups: false,
    can_read_all_group_messages: false, supports_guest_queries: false, supports_inline_queries: false,
    needs_inline_query_location: false, can_connect_to_business: false, has_main_web_app: false,
    has_topics_enabled: false, allows_users_to_create_topics: false, has_topic_sidebar: false,
    can_manage_bots: false, supports_join_request_queries: false
  };
  let messageId = 100;
  let updateId = 0;
  const calls = vi.fn<(method: string, payload: unknown) => void>();
  bot.api.config.use(async (_prev, method, payload) => {
    calls(method, payload);
    return { ok: true, result: { file_path: 'photos/workout', message_id: messageId++ } as never };
  });
  const download = vi.fn(async () => new Response(Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0])));
  vi.stubGlobal('fetch', download);
  const send = (body: Record<string, unknown>, id = 41) => bot.handleUpdate({
    update_id: ++updateId, message: { message_id: id, chat, date: 1, from: telegramUser, ...body }
  } as never);
  const tap = (data: string) => bot.handleUpdate({ update_id: ++updateId, callback_query: {
    id: String(updateId), data, from: telegramUser, chat_instance: 'local', message: { chat, date: 1, message_id: 100 }
  } });
  const today = getLocalDateKey(now, timezone);
  const activities = (confirmed: boolean) => repo.listActivityLogsByDateRange(telegramId, today, today, confirmed);
  const app = createApiApp({ repo, gemini, botToken, devUserId: telegramId, nodeEnv: 'test' });
  return { repo, gemini, generateContent, send, tap, calls, activities, app, download, today };
}

afterEach(() => vi.unstubAllGlobals());

describe('workout photo logging', () => {
  it('reviews displayed values, confirms once, and shows the reported data on the dashboard', async () => {
    const { send, tap, calls, activities, generateContent, app, today } = await fixture();
    const message = { photo: [{ file_id: 'watch-photo', file_unique_id: 'unique', width: 300, height: 400 }] };
    await send(message);
    expect(generateContent.mock.calls[0][0]).toMatchObject({ model: 'gemini-3.5-flash-lite', contents: [{ parts: [
      { inlineData: { mimeType: 'image/png' } }, { text: expect.stringContaining('elapsed workout duration') }
    ] }] });
    expect(calls.mock.calls.at(-1)?.[1]).toMatchObject({ text: expect.stringContaining('Durasi: <b>31:37</b>') });
    const [pending] = await activities(false);
    expect(pending).toMatchObject({ source: 'photo', name: 'HIIT', reportedDurationSeconds: 1897, durationMin: 32,
      caloriesBurned: 127, intensity: null, activityReference: null, status: 'pending' });
    expect(await activities(true)).toEqual([]);
    await tap('act:ok:' + pending.id);
    await send(message);
    await tap('act:ok:' + pending.id);
    await tap('act:no:' + pending.id);
    expect(await activities(true)).toHaveLength(1);

    const dashboard = await request(app).get('/api/dashboard').query({ date: today }).expect(200);
    expect(dashboard.body.selectedDateActivities[0]).toMatchObject({ reportedDurationSeconds: 1897, caloriesBurned: 127 });
    const edited = await request(app).patch('/api/activities/' + pending.id).send({ durationMin: 35 }).expect(200);
    expect(edited.body).toMatchObject({ durationMin: 35, reportedDurationSeconds: 2100, caloriesBurned: 127 });
  });

  it('accepts screenshot files and asks for a clearer photo when a reading is absent', async () => {
    const { send, calls, activities, generateContent } = await fixture();
    generateContent.mockResolvedValueOnce({ text: JSON.stringify({
      kind: 'activity', activity: { name: 'Treadmill', durationText: '18:04' }
    }) });
    await send({ document: { file_id: 'treadmill', file_unique_id: 'unique', file_name: 'workout.png', mime_type: 'image/png' } });
    expect(calls.mock.calls.at(-1)?.[1]).toMatchObject({ text: expect.stringContaining('gambar yang lebih jelas') });
    expect(await activities(false)).toEqual([]);
    await send({ document: { file_id: 'workout-file', file_unique_id: 'other', file_name: 'workout.png' } }, 42);
    expect(await activities(false)).toMatchObject([{ source: 'photo', caloriesBurned: 127 }]);
  });

  it('logs both typed examples with their reported calories even when Gemini is unavailable', async () => {
    const { send, activities, generateContent } = await fixture();
    generateContent.mockRejectedValue(new Error('Gemini unavailable'));
    await send({ text: 'CARDIO HIIT 31.37 127kkal' });
    await send({ text: 'cardio hiit 32 menit 127 kkal' }, 42);
    expect((await activities(false)).map(({ reportedDurationSeconds, caloriesBurned, activityReference }) =>
      [reportedDurationSeconds, caloriesBurned, activityReference]).sort()).toEqual([[1897, 127, null], [1920, 127, null]]);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('uses the nutrition result from text routing and falls back when it fails validation', async () => {
    const { send, calls, generateContent } = await fixture();
    const food = { items: [{ name: 'Pasta pesto', portion: '1 porsi', proteinG: 15, carbsG: 55, fatG: 12, fiberG: 4 }] };
    generateContent.mockResolvedValueOnce({ text: JSON.stringify({ intent: 'food_log', food }) });
    await send({ text: 'pasta pesto truffle' });
    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(calls.mock.calls.at(-1)?.[1]).toMatchObject({ text: expect.stringContaining('Pasta pesto') });

    generateContent.mockResolvedValueOnce({ text: JSON.stringify({ intent: 'food_log', food: { items: [] } }) });
    generateContent.mockResolvedValueOnce({ text: JSON.stringify(food) });
    await send({ text: 'pasta pesto porsi besar' }, 42);
    expect(generateContent).toHaveBeenCalledTimes(3);
    expect(calls.mock.calls.at(-1)?.[1]).toMatchObject({ text: expect.stringContaining('Pasta pesto') });
  });
});
