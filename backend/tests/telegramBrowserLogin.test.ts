import { Bot } from 'grammy';
import type { Update } from 'grammy/types';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { registerBrowserLoginHandlers } from '../src/bot/handlers/browserLogin.js';
import { KALRE_WEBAPP_URL } from '../src/config/brand.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { GeminiService } from '../src/services/gemini.js';
import { calculateDailyTargets } from '../src/services/nutrition.js';
import { createTelegramLogin, readTelegramLogin, TELEGRAM_LOGIN_LIFETIME_MS } from '../src/services/telegramBrowserLogin.js';
import type { UserProfile } from '../src/types/domain.js';

const botToken = '123:qr-test-token';
const login = '/api/telegram-login';
const alice = { id: 42, is_bot: false, first_name: 'Alice', language_code: 'en' };
const chat = { type: 'private' as const, id: alice.id, first_name: 'Alice' };
const website = { Origin: KALRE_WEBAPP_URL };

function setup(adminIds: string[] = []) {
  const repo = new MemoryRepository();
  const bot = new Bot(botToken, { botInfo: {
    id: 123, is_bot: true, first_name: 'Kalre', username: 'kalreapp_bot', can_join_groups: false,
    can_read_all_group_messages: false, supports_guest_queries: false, supports_inline_queries: false,
    needs_inline_query_location: false, can_connect_to_business: false, has_main_web_app: true,
    has_topics_enabled: false, has_topic_sidebar: false, allows_users_to_create_topics: false,
    can_manage_bots: false, supports_join_request_queries: false
  } });
  const send = vi.fn<(method: string, payload: unknown) => void>();
  bot.api.config.use(async (_previous, method, payload) => {
    send(method, payload);
    return { ok: true, result: true as never };
  });
  registerBrowserLoginHandlers(bot, repo);
  const app = createApiApp({ repo, gemini: new GeminiService({}), botToken, adminIds, defaultAccessMode: 'invite_only', nodeEnv: 'production' });
  return { repo, start: () => request(app).post(`${login}/challenge`).set(website),
    exchange: (body: object) => request(app).post(`${login}/exchange`).set(website).send(body),
    web: request(app), send, bot };
}

function startUpdate(challenge: string): Update {
  return { update_id: 1, message: {
    message_id: 1, date: 1, from: alice, chat, text: `/start ${challenge}`,
    entities: [{ type: 'bot_command', offset: 0, length: 6 }]
  } };
}

function decisionUpdate(challenge: string, approve: boolean, sender = alice): Update {
  return { update_id: 2, callback_query: { id: 'qr-approval', from: sender, chat_instance: 'qr-private',
    message: { message_id: 2, date: 1, chat, text: 'Approve sign-in?' }, data: `ql:${approve ? 'a' : 'd'}:${challenge}` } };
}

async function seedProfile(repo: MemoryRepository) {
  const measurements = { age: 31, gender: 'female', heightCm: 165, weightKg: 70, activityLevel: 'light', goal: 'lose' } as const;
  const now = new Date().toISOString();
  const profile: UserProfile = {
    telegramId: '42', language: 'en', firstName: 'Alice', timezone: 'Asia/Jakarta', onboardingStep: 'done', chatMode: 'default',
    ...measurements, targets: calculateDailyTargets(measurements), createdAt: now, updatedAt: now,
    reminders: { enabled: true, breakfast: '07:30', lunch: '12:30', dinner: '19:00', eveningCheckin: '21:00', weeklyReviewDay: 0, weeklyReviewTime: '20:00', lastSent: {} }
  };
  await repo.upsertUser(profile);
  await repo.upsertAllowedUser({ id: 'id_42', telegramId: '42', source: 'stars', status: 'active',
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(), createdAt: now, updatedAt: now });
  return profile;
}

describe('Telegram QR browser sign-in', () => {
  it('requires a separate browser proof and an explicit Telegram approval before returning the original profile', async () => {
    const { repo, start, exchange, web, bot, send } = setup();
    const profile = await seedProfile(repo);
    const { body: link } = await start().expect(201);
    expect(new URL(link.telegramUrl).searchParams.get('start')).toBe(link.challenge);
    expect(link.telegramUrl).not.toContain(link.proof);
    await bot.handleUpdate(startUpdate(link.challenge));
    expect(send.mock.calls[0]).toEqual(['sendMessage', expect.objectContaining({
      text: expect.stringContaining(link.code), reply_markup: { inline_keyboard: [
        [{ text: 'Approve sign-in', callback_data: `ql:a:${link.challenge}` }],
        [{ text: 'Deny', callback_data: `ql:d:${link.challenge}` }]
      ] }
    })]);
    await exchange(link).expect(200, { status: 'pending' });
    await bot.handleUpdate(decisionUpdate(link.challenge, true, { ...alice, id: 43 }));
    await exchange(link).expect(200, { status: 'pending' });
    await bot.handleUpdate(decisionUpdate(link.challenge, true));
    await exchange({ ...link, proof: createTelegramLogin(botToken).proof }).expect(403);
    const response = await exchange(link).expect(200, { status: 'signed_in' });
    const cookie = response.headers['set-cookie'][0];
    expect(cookie).toMatch(/^__session=kt1_/);
    expect(cookie).toMatch(/HttpOnly; Secure; SameSite=Strict/);
    expect(response.header['cache-control']).toContain('no-store');
    const headers = { Cookie: cookie.split(';')[0] };
    await web.get(`${login}/session`).set(headers).expect(200, { signedIn: true });
    const dashboard = await web.get('/api/dashboard').set(headers).expect(200);
    expect(dashboard.body.user).toEqual(profile);
    expect((await web.get('/api/account').set(headers).expect(200)).body.source).toBe('stars');
    await web.patch('/api/profile/language').set(headers).set('Origin', 'https://other.example').send({ language: 'id' }).expect(403);
    await web.patch('/api/profile/language').set(headers).set(website).send({ language: 'id' }).expect(200);
    await web.post(`${login}/logout`).set(headers).set(website).expect(200, { signedIn: false });
    await web.get(`${login}/session`).set(headers).expect(200, { signedIn: false });
    await web.get('/api/dashboard').set(headers).expect(401);
    await exchange(link).expect(200, { status: 'expired' });
  });

  it('rejects unauthorized origins, modified challenges, denied requests and expired codes', async () => {
    const { start, exchange, web, bot } = setup();
    await web.post(`${login}/challenge`).set('Origin', 'https://other.example').expect(403);
    const { body: link } = await start().expect(201);
    await exchange({ ...link, challenge: `${link.challenge.slice(0, -1)}${link.challenge.endsWith('A') ? 'B' : 'A'}` }).expect(403);
    await bot.handleUpdate(decisionUpdate(link.challenge, false));
    await bot.handleUpdate(decisionUpdate(link.challenge, true));
    const denied = await exchange(link).expect(200, { status: 'denied' });
    expect(denied.header['set-cookie']).toBeUndefined();
    const expired = createTelegramLogin(botToken, Date.now() - TELEGRAM_LOGIN_LIFETIME_MS - 1000);
    await bot.handleUpdate(decisionUpdate(expired.challenge, true));
    await exchange(expired).expect(200, { status: 'expired' });
  });

  it('keeps admin tools limited to the Mini App and enforces access expiry for browser sessions', async () => {
    const { repo, start, exchange, web } = setup(['42']);
    await seedProfile(repo);
    const { body: link } = await start().expect(201);
    await repo.decideTelegramLogin(readTelegramLogin(botToken, link.challenge)!, { decision: 'approve', telegramId: '42' });
    const session = await exchange(link).expect(200);
    const headers = { Cookie: session.headers['set-cookie'][0].split(';')[0] };
    expect((await web.get('/api/dashboard').set(headers).expect(200)).body.isAdmin).toBe(false);
    await web.get('/api/admin/overview').set(headers).expect(403);
    // Telegram browser users are allowed to onboard via /api/profile/onboard (returns 200 when profile already exists)
    await web.post('/api/profile/onboard').set(headers).set(website).send({ skipped: true }).expect(200);
    const expired = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 8 * 86_400_000);
    try { await web.get(`${login}/session`).set(headers).expect(200, { signedIn: false }); }
    finally { expired.mockRestore(); }
  });
});
