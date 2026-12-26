import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApiApp, type VerifiedWebIdentity } from '../src/api/server.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { getAiContext } from '../src/services/aiUsage.js';
import {
  buildGuestDeviceKeys,
  extractIpPrefix,
  GUEST_INACTIVITY_DAYS,
  hashGuestDeviceKey
} from '../src/services/guestQuota.js';
import type { GeminiService } from '../src/services/gemini.js';

function createTestHarness() {
  const repo = new MemoryRepository();
  const tokens = new Map<string, VerifiedWebIdentity>();
  const deletedUids: string[] = [];

  const gemini = {
    setCacheRepo: () => {},
    estimateBatchMealsFromText: vi.fn(async () => ({
      items: [{ name: 'Nasi Goreng', portion: '1 porsi', calories: 520, proteinG: 18, carbsG: 62, fatG: 20, fiberG: 3 }],
      totals: { calories: 520, proteinG: 18, carbsG: 62, fatG: 20, fiberG: 3 },
      mealType: 'lunch',
      confidence: 'medium',
      aiNote: 'Estimasi AI'
    })),
    estimateMealFromText: vi.fn(async () => ({
      items: [{ name: 'Nasi Goreng', portion: '1 porsi', calories: 520, proteinG: 18, carbsG: 62, fatG: 20, fiberG: 3 }],
      totals: { calories: 520, proteinG: 18, carbsG: 62, fatG: 20, fiberG: 3 },
      mealType: 'lunch',
      confidence: 'medium',
      aiNote: 'Estimasi AI'
    })),
    answerNutritionQuestion: vi.fn(async () => {
      const ctx = getAiContext();
      if (ctx?.checkQuota) await ctx.checkQuota('consult');
      ctx?.onModelInvoke?.();
      return 'Protein cukup penting untuk kenyang lebih lama.';
    })
  } as unknown as GeminiService;

  const app = createApiApp({
    repo,
    gemini,
    botToken: 'test-bot-token',
    nodeEnv: 'test',
    verifyWebToken: async (token) => {
      const identity = tokens.get(token);
      if (!identity) throw new Error('invalid token');
      return identity;
    },
    deleteAuthUser: async (uid) => {
      deletedUids.push(uid);
    }
  });

  return { app, repo, tokens, deletedUids, gemini };
}

describe('Kalre guest temp account architecture', () => {
  it('uses 6-month (180-day) inactivity threshold by default', () => {
    expect(GUEST_INACTIVITY_DAYS).toBe(180);
  });

  it('normalizes IPv4 /24 and IPv6 /48 prefixes and hashes device keys', () => {
    expect(extractIpPrefix('203.0.113.42, 10.0.0.1')).toBe('203.0.113.0/24');
    expect(extractIpPrefix('2001:db8:abcd:1234::1')).toBe('2001:db8:abcd::/48');
    const a = hashGuestDeviceKey('token', 'dt_1234567890abcdef', 'salt-1');
    const b = hashGuestDeviceKey('token', 'dt_1234567890abcdef', 'salt-1');
    const c = hashGuestDeviceKey('token', 'dt_differenttoken12', 'salt-1');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(buildGuestDeviceKeys({ deviceToken: 'dt_1234567890abcdef', fingerprint: 'fp_abcdefgh', ip: '198.51.100.7' })).toHaveLength(2);
  });

  it('allows anonymous guest onboarding without trial burn and enforces 1-use AI quota + device ledger', async () => {
    const { app, repo, tokens } = createTestHarness();
    tokens.set('guest-token-1', { uid: 'anon_1', sign_in_provider: 'anonymous' });
    tokens.set('guest-token-2', { uid: 'anon_2', sign_in_provider: 'anonymous' });

    const onboard = await request(app)
      .post('/api/profile/onboard')
      .set('Authorization', 'Bearer guest-token-1')
      .send({ skipped: true, language: 'en', timezone: 'Asia/Jakarta' });
    expect(onboard.status).toBe(201);
    expect(onboard.body.isGuest).toBe(true);

    const account = await request(app)
      .get('/api/account')
      .set('Authorization', 'Bearer guest-token-1');
    expect(account.status).toBe(200);
    expect(account.body.isGuest).toBe(true);
    expect(account.body.tier).toBe('guest');
    expect(account.body.aiQuota.remaining).toBe(1);

    // Non-AI route wrapped in mealRoute (GET /api/saved-meals) must NEVER consume guest AI quota
    const savedMeals = await request(app)
      .get('/api/saved-meals?date=2026-12-27')
      .set('Authorization', 'Bearer guest-token-1')
      .set('X-Device-Token', 'dt_shared_device_token_1234')
      .set('X-Device-Fingerprint', 'fp_shared_browser_1234');
    expect(savedMeals.status).toBe(200);

    // 1st AI call succeeds
    const ai1 = await request(app)
      .post('/api/consult')
      .set('Authorization', 'Bearer guest-token-1')
      .set('X-Device-Token', 'dt_shared_device_token_1234')
      .set('X-Device-Fingerprint', 'fp_shared_browser_1234')
      .send({ question: 'How much protein should I eat daily?' });
    expect(ai1.status).toBe(200);

    // 2nd AI call on same guest account returns GUEST_AI_LIMIT_REACHED
    const ai2 = await request(app)
      .post('/api/consult')
      .set('Authorization', 'Bearer guest-token-1')
      .set('X-Device-Token', 'dt_shared_device_token_1234')
      .set('X-Device-Fingerprint', 'fp_shared_browser_1234')
      .send({ question: 'Second question?' });
    expect(ai2.status).toBe(403);
    expect(ai2.body.code).toBe('GUEST_AI_LIMIT_REACHED');

    // New anonymous account on same device cannot bypass 1-use AI limit
    await request(app)
      .post('/api/profile/onboard')
      .set('Authorization', 'Bearer guest-token-2')
      .send({ skipped: true, language: 'en', timezone: 'Asia/Jakarta' });
    const aiFromNewGuest = await request(app)
      .post('/api/consult')
      .set('Authorization', 'Bearer guest-token-2')
      .set('X-Device-Token', 'dt_shared_device_token_1234')
      .set('X-Device-Fingerprint', 'fp_shared_browser_1234')
      .send({ question: 'Bypass attempt?' });
    expect(aiFromNewGuest.status).toBe(403);
    expect(aiFromNewGuest.body.code).toBe('GUEST_AI_LIMIT_REACHED');

    // Inactive guest query respects 180-day cutoff
    const guestId = await repo.resolveAccountId('firebase', 'anon_1');
    await repo.updateUser(guestId, { lastActiveAt: new Date(Date.now() - 181 * 86_400_000).toISOString() });
    const stale = await repo.listInactiveGuestUsers(new Date(Date.now() - GUEST_INACTIVITY_DAYS * 86_400_000).toISOString(), 10);
    expect(stale.some((u) => u.telegramId === guestId)).toBe(true);
  });

  it('upgrades guest to free without losing data and merges guest data into existing account', async () => {
    const { app, repo, tokens, deletedUids } = createTestHarness();
    tokens.set('guest-upgrade-tok', { uid: 'guest_u1', sign_in_provider: 'anonymous' });

    await request(app)
      .post('/api/profile/onboard')
      .set('Authorization', 'Bearer guest-upgrade-tok')
      .send({ skipped: true, language: 'en', timezone: 'Asia/Jakarta' });

    const guestAccId = await repo.resolveAccountId('firebase', 'guest_u1');
    await repo.createFoodLog(guestAccId, {
      telegramId: guestAccId,
      dateKey: '2026-12-27',
      loggedAt: new Date().toISOString(),
      source: 'webapp',
      mealType: 'lunch',
      rawInput: 'Manual oatmeal',
      items: [{ name: 'Oatmeal', portion: '1 bowl', calories: 300, proteinG: 10, carbsG: 50, fatG: 6, fiberG: 5 }],
      totals: { calories: 300, proteinG: 10, carbsG: 50, fatG: 6, fiberG: 5 },
      multiplier: 1,
      status: 'confirmed'
    });

    // Simulate linked token (same uid, non-anonymous provider)
    tokens.set('linked-tok', { uid: 'guest_u1', email: 'user@example.com', email_verified: true, sign_in_provider: 'google.com' });
    const upgrade = await request(app)
      .post('/api/account/guest-upgrade')
      .set('Authorization', 'Bearer linked-tok');
    expect(upgrade.status).toBe(200);
    expect(upgrade.body.tier).toBe('free');
    expect(upgrade.body.isGuest).toBe(false);

    const logsAfterUpgrade = await repo.listFoodLogsByDateRange(guestAccId, '2026-12-01', '2026-12-31');
    expect(logsAfterUpgrade).toHaveLength(1);

    // Test conflict merge into a different existing account
    tokens.set('guest-merge-source-tok', { uid: 'guest_src', sign_in_provider: 'anonymous' });
    tokens.set('existing-target-tok', { uid: 'real_target', email: 'real@example.com', email_verified: true, sign_in_provider: 'google.com' });
    await request(app).post('/api/profile/onboard').set('Authorization', 'Bearer guest-merge-source-tok').send({ skipped: true, language: 'en' });
    await request(app).post('/api/profile/onboard').set('Authorization', 'Bearer existing-target-tok').send({ skipped: true, language: 'en' });
    const srcId = await repo.resolveAccountId('firebase', 'guest_src');
    const dstId = await repo.resolveAccountId('firebase', 'real_target');
    await repo.createFoodLog(srcId, {
      telegramId: srcId,
      dateKey: '2026-12-27',
      loggedAt: new Date().toISOString(),
      source: 'webapp',
      mealType: 'dinner',
      rawInput: 'Guest soup',
      items: [{ name: 'Soup', portion: '1 bowl', calories: 210, proteinG: 12, carbsG: 20, fatG: 8, fiberG: 3 }],
      totals: { calories: 210, proteinG: 12, carbsG: 20, fatG: 8, fiberG: 3 },
      multiplier: 1,
      status: 'confirmed'
    });

    const mergeRes = await request(app)
      .post('/api/account/guest-merge')
      .set('Authorization', 'Bearer existing-target-tok')
      .send({ guestIdToken: 'guest-merge-source-tok' });
    expect(mergeRes.status).toBe(200);
    expect(mergeRes.body.merged.foodLogs).toBe(1);
    expect(deletedUids).toContain('guest_src');

    const dstLogs = await repo.listFoodLogsByDateRange(dstId, '2026-12-01', '2026-12-31');
    expect(dstLogs).toHaveLength(1);
    expect(dstLogs[0]?.rawInput).toBe('Guest soup');
  });
});
