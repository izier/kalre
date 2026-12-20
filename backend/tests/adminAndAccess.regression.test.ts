import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { createKalreBot } from '../src/bot/index.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { scheduledAccess } from '../src/scheduler/jobs.js';
import { checkUserAccess } from '../src/services/access.js';
import { accountLinkDocId, defaultAccountId } from '../src/services/accountLink.js';
import { GeminiService } from '../src/services/gemini.js';
import { calculateDailyTargets } from '../src/services/nutrition.js';
import { createStarsInvoicePayload } from '../src/services/stars.js';
import {
  createTelegramBrowserToken,
  createTelegramLogin,
  matchesTelegramLoginProof,
  readTelegramLogin,
  TELEGRAM_BROWSER_COOKIE,
  TELEGRAM_BROWSER_SESSION_MS
} from '../src/services/telegramBrowserLogin.js';
import type { UserProfile } from '../src/types/domain.js';
import { buildSignedInitData } from './telegramAuth.test.js';

const BOT_TOKEN = '123456:M1-REGRESSION-TEST';

const baseProfile = {
  firstName: 'Admin User',
  language: 'en' as const,
  timezone: 'Asia/Jakarta',
  gender: 'male' as const,
  age: 30,
  heightCm: 175,
  weightKg: 72,
  targetWeightKg: 68,
  goal: 'lose' as const,
  activityLevel: 'moderate' as const
};

function makeHarness(opts: {
  adminIds?: string[];
  defaultAccessMode?: 'invite_only' | 'open';
  nodeEnv?: 'development' | 'test' | 'production';
} = {}) {
  const repo = new MemoryRepository();
  const gemini = new GeminiService({});
  const adminIds = opts.adminIds ?? [];
  const defaultAccessMode = opts.defaultAccessMode ?? 'invite_only';
  const app = createApiApp({
    repo,
    gemini,
    botToken: BOT_TOKEN,
    adminIds,
    defaultAccessMode,
    nodeEnv: opts.nodeEnv ?? 'production',
    verifyWebToken: async (token) => {
      if (token === 'admin-web') {
        return { uid: 'adm-uid-1', email: 'admin@gmail.com', email_verified: true, sign_in_provider: 'google.com' };
      }
      if (token === 'member-web') {
        return { uid: 'mem-uid-1', email: 'member@gmail.com', email_verified: true, sign_in_provider: 'google.com' };
      }
      throw new Error('invalid token');
    }
  });
  const bot = createKalreBot({
    botToken: BOT_TOKEN,
    repo,
    gemini,
    webappUrl: 'https://kalre.web.app',
    adminIds,
    defaultAccessMode,
    starsProPrice: 49,
    starsProDays: 30
  });
  bot.botInfo = {
    id: 123,
    is_bot: true,
    first_name: 'Kalre',
    username: 'kalreapp_bot',
    can_join_groups: false,
    can_read_all_group_messages: false,
    supports_guest_queries: false,
    supports_inline_queries: false,
    needs_inline_query_location: false,
    can_connect_to_business: false,
    has_main_web_app: true,
    has_topics_enabled: false,
    has_topic_sidebar: false,
    allows_users_to_create_topics: false,
    can_manage_bots: false,
    supports_join_request_queries: false
  };
  const apiCalls: Array<{ method: string; payload: Record<string, unknown> }> = [];
  bot.api.config.use(async (_prev, method, payload) => {
    apiCalls.push({ method, payload: payload as Record<string, unknown> });
    return { ok: true, result: { message_id: apiCalls.length } as never };
  });
  return { repo, app, bot, apiCalls };
}

async function seedLinkedAccount(
  repo: MemoryRepository,
  params: {
    canonicalId: string;
    firebaseUid: string;
    email: string;
    telegramId: string;
    username?: string;
    firstName?: string;
    language?: 'id' | 'en';
    age?: number;
  }
): Promise<UserProfile> {
  const now = '2026-12-10T00:00:00.000Z';
  const profile: UserProfile = {
    telegramId: params.canonicalId,
    firstName: params.firstName ?? 'Linked User',
    username: params.username,
    language: params.language ?? 'en',
    timezone: 'Asia/Jakarta',
    gender: 'male',
    age: params.age ?? 30,
    heightCm: 175,
    weightKg: 72,
    targetWeightKg: 68,
    activityLevel: 'moderate',
    goal: 'lose',
    targets: calculateDailyTargets({
      gender: 'male',
      age: params.age ?? 30,
      heightCm: 175,
      weightKg: 72,
      activityLevel: 'moderate',
      goal: 'lose'
    }),
    reminders: {
      enabled: false,
      breakfast: '07:30',
      lunch: '12:30',
      dinner: '19:00',
      eveningCheckin: '21:00',
      weeklyReviewDay: 0,
      weeklyReviewTime: '20:00',
      lastSent: {}
    },
    onboardingStep: 'done',
    chatMode: 'default',
    linkedProviders: {
      firebaseUid: params.firebaseUid,
      email: params.email,
      firebaseProvider: 'google.com',
      telegramId: params.telegramId,
      ...(params.username ? { telegramUsername: params.username } : {})
    },
    createdAt: now,
    updatedAt: now
  };
  await repo.mergeAccounts({
    canonicalAccountId: params.canonicalId,
    absorbedAccountId: params.telegramId,
    linkedProviders: profile.linkedProviders!,
    links: [
      {
        id: accountLinkDocId('firebase', params.firebaseUid),
        provider: 'firebase',
        providerId: params.firebaseUid,
        accountId: params.canonicalId,
        email: params.email,
        signInProvider: 'google.com',
        linkedAt: now
      },
      {
        id: accountLinkDocId('telegram', params.telegramId),
        provider: 'telegram',
        providerId: params.telegramId,
        accountId: params.canonicalId,
        username: params.username,
        linkedAt: now
      }
    ],
    mergedAccess: null,
    mergedQuota: {
      userId: params.canonicalId,
      trialUsed: 0,
      dayKey: '2026-12-10',
      dayUsed: 0,
      dayFeatures: {},
      monthKey: '2026-12',
      monthUsed: 0,
      monthFeatures: {},
      burstWindowStartMs: 0,
      burstCount: 0,
      updatedAt: now
    },
    trialClaimIds: []
  });
  await repo.upsertUser(profile);
  return profile;
}

async function issueTelegramBrowserCookie(repo: MemoryRepository, telegramId: string): Promise<string> {
  const login = createTelegramLogin(BOT_TOKEN);
  const challenge = readTelegramLogin(BOT_TOKEN, login.challenge);
  expect(challenge).not.toBeNull();
  expect(matchesTelegramLoginProof(challenge!, login.proof)).toBe(true);
  await repo.decideTelegramLogin(challenge!, { decision: 'approve', telegramId });
  const { token, key } = createTelegramBrowserToken();
  const status = await repo.redeemTelegramLogin(challenge!, key, Date.now() + TELEGRAM_BROWSER_SESSION_MS);
  expect(status).toBe('signed_in');
  return `${TELEGRAM_BROWSER_COOKIE}=${token}`;
}

describe('Milestone M1 regression suite: security, linked admin & cleanup', () => {
  const originalCorsEnv = process.env.CORS_ALLOWED_ORIGINS;

  afterEach(() => {
    if (originalCorsEnv === undefined) delete process.env.CORS_ALLOWED_ORIGINS;
    else process.env.CORS_ALLOWED_ORIGINS = originalCorsEnv;
  });

  it('checkUserAccess grants admin access via linkedTelegramId even when canonical ID is web_<uid>', async () => {
    const repo = new MemoryRepository();
    const res = await checkUserAccess({
      repo,
      telegramId: 'web_YWRtLXVpZC0x',
      linkedTelegramId: '999001',
      adminIds: ['999001'],
      defaultAccessMode: 'invite_only'
    });
    expect(res).toEqual({ allowed: true, isAdmin: true, expiresAt: null });

    const nonAdmin = await checkUserAccess({
      repo,
      telegramId: 'web_bWVtLXVpZC0x',
      linkedTelegramId: '444001',
      adminIds: ['999001'],
      defaultAccessMode: 'invite_only'
    });
    expect(nonAdmin).toEqual({ allowed: false, isAdmin: false, reason: 'not_allowed', expiresAt: null });

    const eligibility = scheduledAccess(repo, ['999001'], 'invite_only');
    const linkedAdminProfile = await seedLinkedAccount(repo, {
      canonicalId: defaultAccountId('firebase', 'K9xP2mQ8rT5vW1zA4bC7dE0fG3hJ'),
      firebaseUid: 'K9xP2mQ8rT5vW1zA4bC7dE0fG3hJ',
      email: 'sched-admin@gmail.com',
      telegramId: '999001'
    });
    const linkedMemberProfile = await seedLinkedAccount(repo, {
      canonicalId: defaultAccountId('firebase', 'L9xP2mQ8rT5vW1zA4bC7dE0fG3hK'),
      firebaseUid: 'L9xP2mQ8rT5vW1zA4bC7dE0fG3hK',
      email: 'sched-member@gmail.com',
      telegramId: '444001'
    });
    expect(await eligibility(linkedAdminProfile)).toBe(true);
    expect(await eligibility(linkedMemberProfile)).toBe(false);
  });

  it('enforces CORS allowlist and /api security headers while letting requests without Origin pass', async () => {
    process.env.CORS_ALLOWED_ORIGINS = 'https://staging.kalre.example, https://partner.kalre.example/';
    const prod = makeHarness({ nodeEnv: 'production' }).app;
    const dev = makeHarness({ nodeEnv: 'development' }).app;

    // Requests without Origin header pass cleanly with all security headers
    const noOrigin = await request(prod).get('/api/health').expect(200);
    expect(noOrigin.headers['cache-control']).toBe('no-store');
    expect(noOrigin.headers['x-content-type-options']).toBe('nosniff');
    expect(noOrigin.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(noOrigin.headers['x-frame-options']).toBe('DENY');

    // Allowed production & Capacitor & CORS_ALLOWED_ORIGINS origins
    for (const origin of [
      'https://kalre.web.app',
      'https://kalre.firebaseapp.com',
      'capacitor://localhost',
      'https://localhost',
      'http://localhost',
      'https://staging.kalre.example',
      'https://partner.kalre.example'
    ]) {
      const okRes = await request(prod).get('/api/health').set('Origin', origin).expect(200);
      expect(okRes.headers['access-control-allow-origin']).toBe(origin);
    }

    // Disallowed origins never throw HTTP 500 on preflight or GET and omit Access-Control-Allow-Origin
    for (const badOrigin of ['https://evil.example', 'http://localhost:5173', 'http://127.0.0.1:4173']) {
      const preflight = await request(prod)
        .options('/api/health')
        .set('Origin', badOrigin)
        .set('Access-Control-Request-Method', 'GET');
      expect(preflight.status).toBeLessThan(500);
      expect(preflight.headers['access-control-allow-origin']).toBeUndefined();

      const getRes = await request(prod).get('/api/health').set('Origin', badOrigin).expect(200);
      expect(getRes.headers['access-control-allow-origin']).toBeUndefined();
    }

    // Localhost with arbitrary port is allowed in non-production
    for (const devOrigin of ['http://localhost:5173', 'http://127.0.0.1:4173']) {
      const devRes = await request(dev).get('/api/health').set('Origin', devOrigin).expect(200);
      expect(devRes.headers['access-control-allow-origin']).toBe(devOrigin);
    }
  });

  it('preserves admin privileges for linked web_<uid> admin across API & bot while blocking Telegram browser sessions', async () => {
    const adminTgId = '999001';
    const webAdminId = defaultAccountId('firebase', 'adm-uid-1');
    const { repo, app, bot, apiCalls } = makeHarness({ adminIds: [adminTgId], defaultAccessMode: 'invite_only' });

    await seedLinkedAccount(repo, {
      canonicalId: webAdminId,
      firebaseUid: 'adm-uid-1',
      email: 'admin@gmail.com',
      telegramId: adminTgId,
      username: 'kalre_adm',
      firstName: 'Boss',
      language: 'en'
    });

    // Firebase web session for linked admin gets full admin privileges
    const accountRes = await request(app).get('/api/account').set('Authorization', 'Bearer admin-web').expect(200);
    expect(accountRes.body.allowed).toBe(true);
    expect(accountRes.body.aiQuota.isAdmin).toBe(true);

    const billingRes = await request(app).get('/api/billing').set('Authorization', 'Bearer admin-web').expect(200);
    expect(billingRes.body.status.allowed).toBe(true);

    const dashRes = await request(app).get('/api/dashboard').set('Authorization', 'Bearer admin-web').expect(200);
    expect(dashRes.body.isAdmin).toBe(true);

    const overviewRes = await request(app).get('/api/admin/overview').set('Authorization', 'Bearer admin-web').expect(200);
    const listedAdmin = overviewRes.body.registeredUsers.find((u: { telegramId: string }) => u.telegramId === webAdminId);
    expect(listedAdmin?.accessStatus).toBe('admin');

    // Telegram Mini App initData for linked admin also gets admin privileges
    const initData = buildSignedInitData(BOT_TOKEN, { id: Number(adminTgId), first_name: 'Boss', username: 'kalre_adm' });
    const miniAppDash = await request(app).get('/api/dashboard').set('X-Telegram-Init-Data', initData).expect(200);
    expect(miniAppDash.body.isAdmin).toBe(true);
    await request(app).get('/api/admin/overview').set('X-Telegram-Init-Data', initData).expect(200);

    // Telegram browser cookie session must NEVER grant admin privileges
    const tgBrowserCookie = await issueTelegramBrowserCookie(repo, adminTgId);
    const browserDash = await request(app).get('/api/dashboard').set('Cookie', tgBrowserCookie).expect(200);
    expect(browserDash.body.isAdmin).toBe(false);
    await request(app).get('/api/admin/overview').set('Cookie', tgBrowserCookie).expect(403);

    // Bot /admin resolves caller's canonical account language ('en') and /admin users marks linked web_<uid> as Admin
    const tgUser = { id: Number(adminTgId), is_bot: false, first_name: 'Boss', username: 'kalre_adm', language_code: 'id' };
    const chat = { type: 'private' as const, id: Number(adminTgId), first_name: 'Boss' };
    await bot.handleUpdate({
      update_id: 10,
      message: {
        message_id: 10, date: 10, from: tgUser, chat, text: '/admin',
        entities: [{ type: 'bot_command', offset: 0, length: 6 }]
      }
    });
    expect(apiCalls.some((c) => c.method === 'sendMessage' && String(c.payload.text).includes('Kalre Admin Panel'))).toBe(true);

    apiCalls.length = 0;
    await bot.handleUpdate({
      update_id: 11,
      message: {
        message_id: 11, date: 11, from: tgUser, chat, text: '/admin users',
        entities: [{ type: 'bot_command', offset: 0, length: 6 }]
      }
    });
    const usersReply = apiCalls.find((c) => c.method === 'sendMessage')?.payload.text as string;
    expect(usersReply).toContain(webAdminId);
    expect(usersReply).toContain('<b>Admin</b>');
  });

  it('handles adm:ap and adm:rj callbacks for web_<uid> targets and notifies their numeric Telegram chat ID', async () => {
    const adminTgId = '999002';
    const memberTgId = '444002';
    const webMemberId = defaultAccountId('firebase', 'mem-uid-1');
    const { repo, bot, apiCalls } = makeHarness({ adminIds: [adminTgId], defaultAccessMode: 'invite_only' });

    await seedLinkedAccount(repo, {
      canonicalId: webMemberId,
      firebaseUid: 'mem-uid-1',
      email: 'member@gmail.com',
      telegramId: memberTgId,
      username: 'member_tg',
      firstName: 'Member',
      language: 'en'
    });

    const memberFrom = { id: Number(memberTgId), is_bot: false, first_name: 'Member', username: 'member_tg', language_code: 'en' };
    const memberChat = { type: 'private' as const, id: Number(memberTgId), first_name: 'Member' };
    const adminFrom = { id: Number(adminTgId), is_bot: false, first_name: 'Admin', username: 'adm', language_code: 'en' };
    const adminChat = { type: 'private' as const, id: Number(adminTgId), first_name: 'Admin' };

    // Linked user requests access -> callback buttons carry canonical web_<uid>
    await bot.handleUpdate({
      update_id: 20,
      callback_query: {
        id: 'req-1', from: memberFrom, chat_instance: 'priv',
        message: { message_id: 20, date: 20, chat: memberChat, text: 'Invite only' },
        data: 'req:access'
      }
    });
    const adminPrompt = apiCalls.find((c) => c.method === 'sendMessage' && String(c.payload.chat_id) === adminTgId);
    expect(adminPrompt).toBeDefined();
    expect(String(adminPrompt?.payload.text)).toContain(webMemberId);

    // Admin approves via adm:ap:30:<webMemberId>
    apiCalls.length = 0;
    await bot.handleUpdate({
      update_id: 21,
      callback_query: {
        id: 'ap-1', from: adminFrom, chat_instance: 'priv',
        message: { message_id: 21, date: 21, chat: adminChat, text: 'Request' },
        data: `adm:ap:30:${webMemberId}`
      }
    });
    const grantedAccess = await repo.getAllowedUserByTelegramId(webMemberId);
    expect(grantedAccess?.status).toBe('active');
    expect((await repo.getAccessRequest(webMemberId))?.status).toBe('approved');
    const notifyApproved = apiCalls.find((c) => c.method === 'sendMessage');
    expect(String(notifyApproved?.payload.chat_id)).toBe(memberTgId);

    // Admin rejects via adm:rj:<webMemberId>
    apiCalls.length = 0;
    await bot.handleUpdate({
      update_id: 22,
      callback_query: {
        id: 'rj-1', from: adminFrom, chat_instance: 'priv',
        message: { message_id: 22, date: 22, chat: adminChat, text: 'Request' },
        data: `adm:rj:${webMemberId}`
      }
    });
    expect((await repo.getAccessRequest(webMemberId))?.status).toBe('rejected');
    const notifyRejected = apiCalls.find((c) => c.method === 'sendMessage');
    expect(String(notifyRejected?.payload.chat_id)).toBe(memberTgId);

    // Unlinked non-numeric web target skips sendMessage cleanly without erroring
    await repo.upsertAccessRequest({
      telegramId: 'web_unlinkedUser1',
      firstName: 'Unlinked',
      status: 'pending',
      requestedAt: '2026-12-10T00:00:00.000Z'
    });
    apiCalls.length = 0;
    await bot.handleUpdate({
      update_id: 23,
      callback_query: {
        id: 'ap-unlinked', from: adminFrom, chat_instance: 'priv',
        message: { message_id: 23, date: 23, chat: adminChat, text: 'Request' },
        data: 'adm:ap:30:web_unlinkedUser1'
      }
    });
    expect((await repo.getAllowedUserByTelegramId('web_unlinkedUser1'))?.status).toBe('active');
    expect(apiCalls.filter((c) => c.method === 'sendMessage')).toHaveLength(0);
  });

  it('uses resolved fallback lang in pre_checkout_query when user profile lacks language', async () => {
    const { repo, bot, apiCalls } = makeHarness({ defaultAccessMode: 'open' });
    const underageId = 555001;
    await repo.upsertUser({
      telegramId: String(underageId),
      firstName: 'Teen',
      language: undefined as unknown as 'id',
      timezone: 'Asia/Jakarta',
      age: 15,
      reminders: {
        enabled: false, breakfast: '07:30', lunch: '12:30', dinner: '19:00',
        eveningCheckin: '21:00', weeklyReviewDay: 0, weeklyReviewTime: '20:00', lastSent: {}
      },
      onboardingStep: 'done',
      chatMode: 'default',
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z'
    });

    const payload = createStarsInvoicePayload(underageId, 30, 49, BOT_TOKEN);
    await bot.handleUpdate({
      update_id: 30,
      pre_checkout_query: {
        id: 'pcq-1',
        from: { id: underageId, is_bot: false, first_name: 'Teen', language_code: 'en' },
        currency: 'XTR',
        total_amount: 49,
        invoice_payload: payload
      }
    });
    const answer = apiCalls.find((c) => c.method === 'answerPreCheckoutQuery');
    expect(answer?.payload.ok).toBe(false);
    expect(String(answer?.payload.error_message)).toContain('age 19');
  });

  it('purges accountLinks, allowedUsers, telegramBrowserSessions & aiQuotas on DELETE /api/admin/profiles/:id and /admin deleteuser', async () => {
    const adminTgId = '999003';
    const { repo, app, bot } = makeHarness({ adminIds: [adminTgId], defaultAccessMode: 'invite_only' });
    await seedLinkedAccount(repo, {
      canonicalId: adminTgId,
      firebaseUid: 'adm-uid-1',
      email: 'admin@gmail.com',
      telegramId: adminTgId,
      username: 'adm',
      firstName: 'Admin',
      language: 'en'
    });

    // Case 1: DELETE /api/admin/profiles/:telegramId on linked web_<uid> member
    const targetWebId = defaultAccountId('firebase', 'mem-uid-1');
    const targetTgId = '444003';
    await seedLinkedAccount(repo, {
      canonicalId: targetWebId,
      firebaseUid: 'mem-uid-1',
      email: 'member@gmail.com',
      telegramId: targetTgId,
      username: 'mem1',
      firstName: 'Member 1'
    });
    await repo.upsertAllowedUser({
      id: `id_${targetWebId}`,
      telegramId: targetWebId,
      status: 'active',
      source: 'trial',
      expiresAt: '2026-12-20T00:00:00.000Z',
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z'
    });
    const browserCookie1 = await issueTelegramBrowserCookie(repo, targetTgId);
    const tokenKey1 = browserCookie1.split('=')[1];
    expect(tokenKey1).toBeTruthy();

    await request(app)
      .delete(`/api/admin/profiles/${targetWebId}`)
      .set('Authorization', 'Bearer admin-web')
      .expect(200)
      .expect({ ok: true });

    expect(await repo.getUser(targetWebId)).toBeNull();
    expect(await repo.getAccountLink('telegram', targetTgId)).toBeNull();
    expect(await repo.getAccountLink('firebase', 'mem-uid-1')).toBeNull();
    expect(await repo.resolveAccountId('telegram', targetTgId)).toBe(targetTgId);
    expect(await repo.getAllowedUserByTelegramId(targetWebId)).toBeNull();
    expect(await repo.getAiQuota(targetWebId)).toBeNull();
    // Session for linked telegramId is purged
    await request(app).get('/api/account').set('Cookie', browserCookie1).expect(401);

    // Trial claim prevents re-claiming a free trial via the same email
    await request(app).post('/api/profile/onboard').set('Authorization', 'Bearer member-web').send(baseProfile).expect(201);
    const reOnboardAcc = await request(app).get('/api/account').set('Authorization', 'Bearer member-web').expect(200);
    expect(reOnboardAcc.body.allowed).toBe(false);

    // Case 2: Bot /admin deleteuser <web_<uid>> also purges linked records and sessions
    const targetWebId2 = 'web_ZGVsZXRldXNlcjI';
    const targetTgId2 = '444004';
    await seedLinkedAccount(repo, {
      canonicalId: targetWebId2,
      firebaseUid: 'del-uid-2',
      email: 'del2@gmail.com',
      telegramId: targetTgId2,
      username: 'mem2',
      firstName: 'Member 2'
    });
    await repo.upsertAllowedUser({
      id: `id_${targetWebId2}`,
      telegramId: targetWebId2,
      status: 'active',
      source: 'manual',
      expiresAt: null,
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z'
    });
    const browserCookie2 = await issueTelegramBrowserCookie(repo, targetTgId2);

    const adminFrom = { id: Number(adminTgId), is_bot: false, first_name: 'Admin', username: 'adm', language_code: 'en' };
    const adminChat = { type: 'private' as const, id: Number(adminTgId), first_name: 'Admin' };
    await bot.handleUpdate({
      update_id: 40,
      message: {
        message_id: 40,
        date: 40,
        from: adminFrom,
        chat: adminChat,
        text: `/admin deleteuser ${targetWebId2}`,
        entities: [{ type: 'bot_command', offset: 0, length: 6 }]
      }
    });

    expect(await repo.getUser(targetWebId2)).toBeNull();
    expect(await repo.getAccountLink('telegram', targetTgId2)).toBeNull();
    expect(await repo.getAccountLink('firebase', 'del-uid-2')).toBeNull();
    expect(await repo.getAllowedUserByTelegramId(targetWebId2)).toBeNull();
    expect(await repo.getAiQuota(targetWebId2)).toBeNull();
    await request(app).get('/api/account').set('Cookie', browserCookie2).expect(401);
  });

  it('grants and revokes access for web_* accounts via admin API endpoints', async () => {
    const adminTgId = '777001';
    const { repo, app } = makeHarness({ adminIds: [adminTgId], defaultAccessMode: 'invite_only' });
    await seedLinkedAccount(repo, {
      canonicalId: 'web_YWRtLXVpZC0x',
      firebaseUid: 'adm-uid-1',
      email: 'admin@gmail.com',
      telegramId: adminTgId,
      username: 'adm',
      firstName: 'Admin'
    });
    const targetWebId = 'web_bWVtLXVpZC0x';

    const granted = await request(app)
      .post('/api/admin/users')
      .set('Authorization', 'Bearer admin-web')
      .send({ identifier: targetWebId, days: 30, note: 'beta web grant' })
      .expect(201);
    expect(granted.body.id).toBe(`id_${targetWebId}`);
    expect(granted.body.telegramId).toBe(targetWebId);
    expect(granted.body.status).toBe('active');
    expect((await checkUserAccess({
      repo,
      telegramId: targetWebId,
      adminIds: [adminTgId],
      defaultAccessMode: 'invite_only'
    })).allowed).toBe(true);

    const revoked = await request(app)
      .delete(`/api/admin/users/${targetWebId}`)
      .set('Authorization', 'Bearer admin-web')
      .expect(200);
    expect(revoked.body.id).toBe(`id_${targetWebId}`);
    expect(revoked.body.status).toBe('revoked');
    expect((await checkUserAccess({
      repo,
      telegramId: targetWebId,
      adminIds: [adminTgId],
      defaultAccessMode: 'invite_only'
    })).allowed).toBe(false);
  });

  it('allows Firebase Hosting and Capacitor origins on Telegram browser login while rejecting unknown origins', async () => {
    const { app } = makeHarness({ nodeEnv: 'production' });
    await request(app)
      .post('/api/telegram-login/challenge')
      .set('Origin', 'https://kalre.firebaseapp.com')
      .expect(201);
    await request(app)
      .post('/api/telegram-login/challenge')
      .set('Origin', 'capacitor://localhost')
      .expect(201);
    await request(app)
      .post('/api/telegram-login/challenge')
      .set('Origin', 'https://evil.example')
      .expect(403);
  });

  it('blocks unverified Firebase emails from Gemini AI endpoints without consuming quota', async () => {
    const repo = new MemoryRepository();
    const gemini = new GeminiService({});
    const consultSpy = vi.spyOn(gemini, 'answerNutritionQuestion').mockResolvedValue('Answer');
    const photoSpy = vi.spyOn(gemini, 'readLogPhoto');
    const app = createApiApp({
      repo,
      gemini,
      botToken: BOT_TOKEN,
      defaultAccessMode: 'invite_only',
      nodeEnv: 'production',
      verifyWebToken: async (token) => ({
        uid: token === 'verified' ? 'v-uid' : 'u-uid',
        email: `${token}@example.com`,
        email_verified: token === 'verified',
        sign_in_provider: 'password'
      })
    });

    const unverified = { Authorization: 'Bearer unverified' };
    await request(app).post('/api/profile/onboard').set(unverified).send(baseProfile).expect(201);
    const consultBlocked = await request(app).post('/api/consult').set(unverified).send({ question: 'Halo?' }).expect(403);
    expect(consultBlocked.body.code).toBe('EMAIL_VERIFICATION_REQUIRED');

    const imageBase64 = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(20)]).toString('base64');
    const photoBlocked = await request(app).post('/api/logs/photo').set(unverified).send({ imageBase64 }).expect(403);
    expect(photoBlocked.body.code).toBe('EMAIL_VERIFICATION_REQUIRED');
    expect(consultSpy).not.toHaveBeenCalled();
    expect(photoSpy).not.toHaveBeenCalled();

    const verified = { Authorization: 'Bearer verified' };
    await request(app).post('/api/profile/onboard').set(verified).send(baseProfile).expect(201);
    await request(app).post('/api/consult').set(verified).send({ question: 'Halo?' }).expect(200);
    expect(consultSpy).toHaveBeenCalledTimes(1);
  });

  it('ignores client-spoofed ?country= in production PPP plans endpoint and honors cf-ipcountry', async () => {
    const { app } = makeHarness({ nodeEnv: 'production' });
    const spoofed = await request(app)
      .get('/api/billing/plans?country=ID')
      .set('cf-ipcountry', 'US')
      .expect(200);
    expect(spoofed.body.tier).not.toBe('id');
    const indonesia = await request(app)
      .get('/api/billing/plans?country=US')
      .set('cf-ipcountry', 'ID')
      .expect(200);
    expect(indonesia.body.tier).toBe('id');
  });
});
