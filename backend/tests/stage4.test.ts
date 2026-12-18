import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { GeminiService } from '../src/services/gemini.js';
import { IAP_PRODUCT_IDS, resolvePppCatalog } from '../src/services/pppBilling.js';
import type { IapVerifier } from '../src/types/billing.js';

const BOT_TOKEN = '123456:TEST-TOKEN';

const sampleProfile = {
  firstName: 'Dina',
  language: 'id' as const,
  timezone: 'Asia/Jakarta',
  gender: 'female' as const,
  age: 26,
  heightCm: 160,
  weightKg: 58,
  targetWeightKg: 54,
  goal: 'lose' as const,
  activityLevel: 'moderate' as const
};

describe('Stage 4 passive health sync & global PPP mobile IAP', () => {
  it('returns localized PPP pricing tiers for Indonesia, emerging markets, and Tier-1 regions', async () => {
    const idCatalog = resolvePppCatalog(undefined, 'Asia/Jakarta');
    expect(idCatalog).toMatchObject({ countryCode: 'ID', tier: 'id', currency: 'IDR' });
    expect(idCatalog.plans.map((p) => p.priceDisplay)).toEqual(['Rp49.000', 'Rp119.000', 'Rp399.000']);

    const myCatalog = resolvePppCatalog('MY');
    expect(myCatalog).toMatchObject({ countryCode: 'MY', tier: 'emerging', currency: 'USD' });
    expect(myCatalog.plans[0]?.priceDisplay).toBe('$2.49');

    const usCatalog = resolvePppCatalog('US');
    expect(usCatalog).toMatchObject({ countryCode: 'US', tier: 'tier1', currency: 'USD' });
    expect(usCatalog.plans[0]?.priceDisplay).toBe('$4.99');
  });

  it('deduplicates passive workouts & weigh-ins without touching Gemini and protects newer profile weight', async () => {
    const repo = new MemoryRepository();
    const generateContent = vi.fn();
    const app = createApiApp({
      repo,
      gemini: new GeminiService({ client: { models: { generateContent } } }),
      botToken: BOT_TOKEN,
      adminIds: [],
      verifyWebToken: async (token) => ({ uid: token, email_verified: true })
    });

    const auth = { Authorization: 'Bearer sync-user' };
    await request(app).post('/api/profile/onboard').set(auth).send(sampleProfile).expect(201);

    const todayIso = new Date().toISOString();
    const yesterdayIso = new Date(Date.now() - 2 * 86_400_000).toISOString();

    const firstSync = await request(app)
      .post('/api/sync/passive')
      .set(auth)
      .send({
        activities: [
          {
            source: 'health_connect',
            externalId: 'hc-run-001',
            loggedAt: todayIso,
            name: 'Morning Run',
            durationMinutes: 35,
            caloriesBurned: 310,
            intensity: 'high'
          }
        ],
        weights: [
          {
            source: 'health_connect',
            externalId: 'hc-wt-today',
            loggedAt: todayIso,
            weightKg: 57.4
          }
        ]
      })
      .expect(200);

    expect(firstSync.body).toMatchObject({
      syncedActivities: 1,
      duplicateActivities: 0,
      syncedWeights: 1,
      duplicateWeights: 0
    });
    expect(generateContent).not.toHaveBeenCalled();

    // Replay same records + historical backfill
    const replaySync = await request(app)
      .post('/api/sync/passive')
      .set(auth)
      .send({
        activities: [
          {
            source: 'health_connect',
            externalId: 'hc-run-001',
            loggedAt: todayIso,
            name: 'Morning Run',
            durationMinutes: 35,
            caloriesBurned: 310
          }
        ],
        weights: [
          {
            source: 'health_connect',
            externalId: 'hc-wt-today',
            loggedAt: todayIso,
            weightKg: 57.4
          },
          {
            source: 'health_connect',
            externalId: 'hc-wt-older',
            loggedAt: yesterdayIso,
            weightKg: 59.1
          }
        ]
      })
      .expect(200);

    expect(replaySync.body).toMatchObject({
      syncedActivities: 0,
      duplicateActivities: 1,
      syncedWeights: 1,
      duplicateWeights: 1
    });

    const dash = await request(app).get('/api/dashboard').set(auth).expect(200);
    expect(dash.body.todayActivities).toHaveLength(1);
    expect(dash.body.todayActivityTotals.caloriesBurned).toBe(310);
    // Historical backfill must not overwrite today's newer 57.4 kg profile weight
    expect(dash.body.user.weightKg).toBe(57.4);
  });

  it('verifies mobile IAP purchases, guards against cross-account replay, and reconciles renewals & refunds', async () => {
    const repo = new MemoryRepository();
    const thirtyDaysLater = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const sixtyDaysLater = new Date(Date.now() + 60 * 86_400_000).toISOString();

    const verifier: IapVerifier = {
      async verifyPurchase({ store, productId, transactionId }) {
        if (transactionId === 'bad-tx') return null;
        return {
          store,
          productId,
          plan: 'monthly',
          transactionId,
          countryCode: 'ID',
          currency: 'IDR',
          amountMinor: 49_000,
          status: 'active',
          expiresAt: thirtyDaysLater
        };
      },
      async parseNotification(body, headers) {
        if (headers['x-iap-secret'] !== 'test-secret') return null;
        return body as {
          store: 'google_play' | 'apple_store';
          transactionId: string;
          status: 'active' | 'canceled' | 'refunded';
          expiresAt?: string;
        };
      }
    };

    const app = createApiApp({
      repo,
      gemini: new GeminiService({}),
      botToken: BOT_TOKEN,
      adminIds: [],
      defaultAccessMode: 'invite_only',
      verifyWebToken: async (token) => ({ uid: token, email_verified: true }),
      iapVerifier: verifier
    });

    const userA = { Authorization: 'Bearer iap-user-a' };
    const userB = { Authorization: 'Bearer iap-user-b' };
    await request(app).post('/api/profile/onboard').set(userA).send(sampleProfile).expect(201);
    await request(app).post('/api/profile/onboard').set(userB).send(sampleProfile).expect(201);
    const trialBilling = await request(app).get('/api/billing').set(userA).expect(200);
    expect(trialBilling.body).toMatchObject({ status: { source: 'trial' }, receipts: [], iapReceipts: [] });

    const plansRes = await request(app).get('/api/billing/plans?country=ID').expect(200);
    expect(plansRes.body.tier).toBe('id');

    await request(app)
      .post('/api/billing/iap/verify')
      .set(userA)
      .send({ store: 'google_play', productId: IAP_PRODUCT_IDS.monthly, transactionId: 'bad-tx' })
      .expect(400);

    const verified = await request(app)
      .post('/api/billing/iap/verify')
      .set(userA)
      .send({
        store: 'google_play',
        productId: IAP_PRODUCT_IDS.monthly,
        transactionId: 'gpa.1234-5678',
        purchaseToken: 'tok-abc'
      })
      .expect(200);
    expect(verified.body.status).toMatchObject({ allowed: true, source: 'iap', expiresAt: thirtyDaysLater });

    // Cross-account replay must fail
    await request(app)
      .post('/api/billing/iap/verify')
      .set(userB)
      .send({
        store: 'google_play',
        productId: IAP_PRODUCT_IDS.monthly,
        transactionId: 'gpa.1234-5678'
      })
      .expect(409);

    // Unauthorized webhook must fail
    await request(app)
      .post('/api/billing/iap/notification')
      .send({ store: 'google_play', transactionId: 'gpa.1234-5678', status: 'refunded' })
      .expect(401);

    // Renewal webhook extends expiry
    const renewed = await request(app)
      .post('/api/billing/iap/notification')
      .set('x-iap-secret', 'test-secret')
      .send({ store: 'google_play', transactionId: 'gpa.1234-5678', status: 'active', expiresAt: sixtyDaysLater })
      .expect(200);
    expect(renewed.body.expiresAt).toBe(sixtyDaysLater);

    const billingAfterRenew = await request(app).get('/api/billing').set(userA).expect(200);
    expect(billingAfterRenew.body.status.expiresAt).toBe(sixtyDaysLater);
    expect(billingAfterRenew.body.iapReceipts).toHaveLength(1);
    expect(billingAfterRenew.body.iapReceipts[0]).toMatchObject({ store: 'google_play', status: 'active', amountMinor: 49_000 });

    // Refund webhook revokes IAP access immediately
    await request(app)
      .post('/api/billing/iap/notification')
      .set('x-iap-secret', 'test-secret')
      .send({ store: 'google_play', transactionId: 'gpa.1234-5678', status: 'refunded' })
      .expect(200);

    const accountAfterRefund = await request(app).get('/api/account').set(userA).expect(200);
    expect(accountAfterRefund.body.allowed).toBe(false);
    expect(accountAfterRefund.body.reason).toBe('expired');
    const refundedBilling = await request(app).get('/api/billing').set(userA).expect(200);
    expect(refundedBilling.body).toMatchObject({
      status: { allowed: false },
      receipts: [],
      iapReceipts: [{ store: 'google_play', status: 'refunded', amountMinor: 49_000 }]
    });
  });
});
