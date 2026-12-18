import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { checkUserAccess, grantUserAccess, revokeUserAccess } from '../src/services/access.js';
import { GeminiService } from '../src/services/gemini.js';
import { buildSignedInitData } from './telegramAuth.test.js';

const BOT_TOKEN = '123456:TEST-TOKEN';

describe('access control & admin API', () => {
  it('allows admins, blocks unlisted users in invite_only, and binds @username on first check', async () => {
    const repo = new MemoryRepository();
    const adminIds = ['1001'];

    const adminRes = await checkUserAccess({
      repo,
      telegramId: '1001',
      adminIds,
      defaultAccessMode: 'invite_only'
    });
    expect(adminRes.allowed).toBe(true);
    expect(adminRes.isAdmin).toBe(true);

    const strangerRes = await checkUserAccess({
      repo,
      telegramId: '2002',
      username: 'sari_id',
      adminIds,
      defaultAccessMode: 'invite_only'
    });
    expect(strangerRes.allowed).toBe(false);
    expect(strangerRes.reason).toBe('not_allowed');

    await grantUserAccess({
      repo,
      username: '@Sari_ID',
      days: 30,
      source: 'manual'
    });

    const invitedRes = await checkUserAccess({
      repo,
      telegramId: '2002',
      username: 'Sari_ID',
      adminIds,
      defaultAccessMode: 'invite_only'
    });
    expect(invitedRes.allowed).toBe(true);
    expect(invitedRes.isAdmin).toBe(false);

    // Should now be bound to id_2002
    const bound = await repo.getAllowedUserByTelegramId('2002');
    expect(bound?.id).toBe('id_2002');

    // Revoking blocks even in open mode
    await revokeUserAccess({ repo, identifier: '2002' });
    const revokedInOpen = await checkUserAccess({
      repo,
      telegramId: '2002',
      adminIds,
      defaultAccessMode: 'open'
    });
    expect(revokedInOpen.allowed).toBe(false);
    expect(revokedInOpen.reason).toBe('revoked');
  });

  it('protects admin API endpoints and allows admin management', async () => {
    const repo = new MemoryRepository();
    const gemini = new GeminiService({});
    const app = createApiApp({
      repo,
      gemini,
      botToken: BOT_TOKEN,
      adminIds: ['1001'],
      defaultAccessMode: 'invite_only',
      nodeEnv: 'production'
    });

    const userInit = buildSignedInitData(BOT_TOKEN, { id: 2002, first_name: 'Budi' });
    const adminInit = buildSignedInitData(BOT_TOKEN, { id: 1001, first_name: 'Admin' });

    const forbidden = await request(app)
      .get('/api/admin/overview')
      .set('X-Telegram-Init-Data', userInit);
    expect(forbidden.status).toBe(403);

    const addRes = await request(app)
      .post('/api/admin/users')
      .set('X-Telegram-Init-Data', adminInit)
      .send({ identifier: '@budi_fit', days: 30 });
    expect(addRes.status).toBe(201);
    expect(addRes.body.username).toBe('budi_fit');

    await repo.upsertUser({
      telegramId: '2002',
      firstName: 'Budi',
      username: 'budi_fit',
      language: 'id',
      timezone: 'Asia/Jakarta',
      reminders: {
        enabled: true,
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
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });

    const modeRes = await request(app)
      .patch('/api/admin/mode')
      .set('X-Telegram-Init-Data', adminInit)
      .send({ accessMode: 'open' });
    expect(modeRes.status).toBe(200);
    expect(modeRes.body.accessMode).toBe('open');

    const overview = await request(app)
      .get('/api/admin/overview')
      .set('X-Telegram-Init-Data', adminInit);
    expect(overview.status).toBe(200);
    expect(overview.body.accessMode).toBe('open');
    expect(overview.body.allowedUsers).toHaveLength(1);
    expect(overview.body.registeredUsers).toHaveLength(1);
    expect(overview.body.registeredUsers[0].accessStatus).toBe('active');

    const delProfile = await request(app)
      .delete('/api/admin/profiles/2002')
      .set('X-Telegram-Init-Data', adminInit);
    expect(delProfile.status).toBe(200);
    expect(await repo.listAllUsers()).toHaveLength(0);
  });

  it('adds and revokes users by numeric Telegram ID or @username without undefined fields', async () => {
    const repo = new MemoryRepository();
    const gemini = new GeminiService({});
    const app = createApiApp({
      repo,
      gemini,
      botToken: BOT_TOKEN,
      adminIds: ['1001'],
      defaultAccessMode: 'invite_only',
      nodeEnv: 'production'
    });

    const adminInit = buildSignedInitData(BOT_TOKEN, { id: 1001, first_name: 'Admin' });

    // Add by numeric Telegram ID with no user profile and no username
    const addById = await request(app)
      .post('/api/admin/users')
      .set('X-Telegram-Init-Data', adminInit)
      .send({ identifier: '1752598175', days: 30 });
    expect(addById.status).toBe(201);
    expect(addById.body.id).toBe('id_1752598175');
    expect(addById.body.telegramId).toBe('1752598175');
    expect('username' in addById.body).toBe(false);
    expect(Object.values(addById.body).every((v) => v !== undefined)).toBe(true);

    // Add by @username with lifetime access
    const addByUsername = await request(app)
      .post('/api/admin/users')
      .set('X-Telegram-Init-Data', adminInit)
      .send({ identifier: '@new_tester', days: null });
    expect(addByUsername.status).toBe(201);
    expect(addByUsername.body.id).toBe('u_new_tester');
    expect(addByUsername.body.username).toBe('new_tester');
    expect(addByUsername.body.expiresAt).toBeNull();
    expect('telegramId' in addByUsername.body).toBe(false);

    // Revoke by numeric ID cleanly
    const revokeById = await request(app)
      .delete('/api/admin/users/1752598175')
      .set('X-Telegram-Init-Data', adminInit);
    expect(revokeById.status).toBe(200);
    expect(revokeById.body.status).toBe('revoked');
  });
});
