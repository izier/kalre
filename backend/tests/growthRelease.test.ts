import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { GeminiService } from '../src/services/gemini.js';
import { MidtransSandbox, reconcileSandboxOrder, sandboxAccessUntil } from '../src/services/midtransSandbox.js';
import { growthVariant } from '../src/types/growthPilot.js';

const profile = { firstName: 'Ayu', language: 'id', timezone: 'Asia/Jakarta', gender: 'female', age: 28,
  heightCm: 163, weightKg: 63, targetWeightKg: null, goal: 'maintain', activityLevel: 'light' };
const fixtureKey = 'SB-Mid-server-fixture';
const userKey = (token: string) => 'web_' + Buffer.from(token).toString('base64url');
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const id = 'alpha';
const owner = userKey(id);
const totals = { calories: 210, proteinG: 6, carbsG: 36, fatG: 4, fiberG: 2 };
const estimate = { totals, items: [{ name: 'Fixture food', portion: '1 porsi', ...totals }], confidence: 'high' as const };
const imageBase64 = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(20)]).toString('base64');

function setup(sandbox?: MidtransSandbox, nodeEnv: 'test' | 'production' = 'test') {
  const repo = new MemoryRepository();
  const gemini = new GeminiService({});
  const app = createApiApp({ repo, gemini, botToken: 'fixture', sandbox, nodeEnv, defaultAccessMode: 'invite_only',
    adminIds: ['42'], devUserId: '42', verifyWebToken: async (token) => ({ uid: token, email_verified: true }) });
  return { api: request(app), repo, gemini };
}

describe('v1.5 growth and account continuity', () => {
  it('binds sandbox status and checkout to the verified account and preserves real access after a refund', async () => {
    const send = vi.fn<typeof fetch>();
    let status = 'pending';
    let amount = '119000.00';
    let remoteId = '';
    send.mockImplementation(async (target, init) => {
      const url = String(target);
      if (url.includes('/snap/v1/')) {
        const { transaction_details } = JSON.parse(String(init?.body));
        expect(transaction_details.gross_amount).toBe(119_000);
        remoteId = transaction_details.order_id;
        return Response.json({ redirect_url: 'https://app.sandbox.midtrans.com/snap/v2/vtweb/fixture' }, { status: 201 });
      }
      expect(url).toBe(`https://api.sandbox.midtrans.com/v2/${remoteId}/status`);
      return Response.json({ order_id: remoteId, gross_amount: amount, status_code: '200', fraud_status: 'accept', transaction_status: status });
    });
    const { api, repo } = setup(new MidtransSandbox(fixtureKey, send));
    await api.post('/api/profile/onboard').set(bearer(id)).send(profile).expect(201);
    await api.post('/api/profile/onboard').set(bearer('other')).send(profile).expect(201);
    const initial = await repo.getAllowedUserByTelegramId(owner);
    const draft = { requestId: randomUUID(), plan: 'quarterly' };
    await api.post('/api/billing/sandbox').set(bearer(id)).send({ ...draft, amountIdr: 1 }).expect(422);
    const attempts = await Promise.all([1, 2].map(() => api.post('/api/billing/sandbox').set(bearer(id)).send(draft)));
    expect(attempts.map((attempt) => attempt.body.id)).toEqual([remoteId, remoteId]);
    expect(send.mock.calls.filter(([url]) => String(url).includes('/snap/v1/'))).toHaveLength(1);
    const verify = `/api/billing/sandbox/${remoteId}/status`;
    await api.post(verify).set(bearer('other')).expect(404);
    const notify = '/api/billing/midtrans/sandbox/notification';
    const signature = createHash('sha512').update(remoteId + '200' + amount + fixtureKey).digest('hex');
    const event = { order_id: remoteId, gross_amount: amount, status_code: '200', signature_key: signature };
    await api.post(notify).send({ ...event, signature_key: '0'.repeat(128) }).expect(401);
    expect((await api.post(verify).set(bearer(id)).expect(200)).body.state).toBe('pending');
    status = 'settlement';
    amount = '1.00';
    await api.post(verify).set(bearer(id)).expect(502);
    amount = '119000.00';
    await api.post(notify).send({ ...event, transaction_status: 'cancel' }).expect(200);
    status = 'pending';
    expect((await api.post(verify).set(bearer(id)).expect(200)).body.state).toBe('paid');
    const paid = (await api.get('/api/billing/sandbox').set(bearer(id)).expect(200)).body;
    expect(paid.orders).toHaveLength(1);
    expect(paid.simulatedAccessUntil).toEqual(expect.any(String));
    status = 'refund';
    await api.post(notify).send(event).expect(200);
    status = 'settlement';
    await api.post(notify).send(event).expect(200);
    expect((await api.get('/api/billing/sandbox').set(bearer(id)).expect(200)).body)
      .toMatchObject({ simulatedAccessUntil: null, orders: [{ state: 'refunded' }] });
    expect(await repo.getAllowedUserByTelegramId(owner)).toEqual(initial);
  });

  it('handles challenged capture, cancellations, partial refunds and independent renewal terms', () => {
    const gateway = new MidtransSandbox(fixtureKey);
    const first = gateway.newOrder(owner, 'monthly', randomUUID());
    const other = gateway.newOrder(owner, 'monthly', randomUUID());
    const at = new Date('2026-12-01T00:00:00Z');
    const status = (orderId: string, state: string, fraud = 'accept') =>
      ({ order_id: orderId, gross_amount: '49000.00', status_code: '200', transaction_status: state, fraud_status: fraud });
    expect(reconcileSandboxOrder(first, status(first.id, 'capture', 'challenge'), at).state).toBe('created');
    expect(reconcileSandboxOrder(first, status(first.id, 'expire'), at).state).toBe('expired');
    expect(reconcileSandboxOrder(first, status(first.id, 'cancel'), at).state).toBe('canceled');
    const paid = reconcileSandboxOrder(first, status(first.id, 'capture'), at);
    const partial = reconcileSandboxOrder(other, status(other.id, 'partial_refund'), at);
    expect(sandboxAccessUntil([paid, partial])).toBe('2027-01-30T00:00:00.000Z');
    expect(sandboxAccessUntil([reconcileSandboxOrder(paid, status(first.id, 'refund'), at), partial]))
      .toBe('2026-12-31T00:00:00.000Z');
  });

  it('keeps sandbox routes off in production and returns only the signed-in profile’s receipts after expiry', async () => {
    const { api, repo } = setup(new MidtransSandbox(fixtureKey), 'production');
    await api.post('/api/profile/onboard').set(bearer(id)).send(profile).expect(201);
    await api.post('/api/profile/onboard').set(bearer('other')).send(profile).expect(201);
    await api.post('/api/billing/sandbox').set(bearer(id)).send({ plan: 'monthly', requestId: randomUUID() }).expect(404);
    await repo.recordStarsPayment({ telegramId: owner, currency: 'XTR', amount: 150, daysGranted: 30,
      telegramPaymentChargeId: 'private-provider-id', createdAt: '2020-01-01T00:00:00Z' }, 'Ayu');
    await repo.upsertAllowedUser({ ...(await repo.getAllowedUserByTelegramId(owner))!, expiresAt: '2020-02-01T00:00:00Z' });
    const billing = (await api.get('/api/billing').set(bearer(id)).expect(200)).body;
    expect(billing).toMatchObject({ account: 'email', sandboxAvailable: false, status: { allowed: false }, receipts: [{ amount: 150 }] });
    expect(billing.receipts[0]).not.toHaveProperty('telegramPaymentChargeId');
    expect((await api.get('/api/billing').set(bearer('other')).expect(200)).body.receipts).toEqual([]);
  });

  it('recovers offline text and photo requests without duplicate or resurrected entries', async () => {
    const { api, repo, gemini } = setup();
    const textModel = vi.spyOn(gemini, 'estimateFoodFromText').mockResolvedValue(estimate);
    const photoModel = vi.spyOn(gemini, 'readLogPhoto').mockResolvedValue({ kind: 'food', estimate });
    await api.post('/api/profile/onboard').set(bearer(id)).send(profile).expect(201);
    await api.post('/api/profile/onboard').set(bearer('other')).send(profile).expect(201);
    const today = (await api.get('/api/dashboard').set(bearer(id)).expect(200)).body.todayKey;
    const local = { requestId: randomUUID(), draftOwner: owner, dateKey: today, text: 'Nasi 100 g' };
    await api.post('/api/logs').set(bearer('other')).send(local).expect(409);
    const first = (await api.post('/api/logs').set(bearer(id)).send(local).expect(201)).body;
    expect((await api.post('/api/logs').set(bearer(id)).send(local).expect(200)).body.id).toBe(first.id);
    expect(textModel).toHaveBeenCalledTimes(1);
    const photo = { requestId: randomUUID(), draftOwner: owner, dateKey: today, imageBase64 };
    const attempts = await Promise.all([1, 2].map(() => api.post('/api/logs/photo/auto').set(bearer(id)).send(photo)));
    const draft = attempts[0].body.draft;
    expect(draft.status).toBe('pending');
    expect(attempts[1].body.draft.id).toBe(draft.id);
    expect(await repo.listFoodLogsByDateRange(owner, today, today, true)).toHaveLength(1);
    await api.post(`/api/logs/${draft.id}/confirm-photo`).set(bearer(id)).expect(200);
    expect((await api.post('/api/logs/photo/auto').set(bearer(id)).send(photo).expect(200)).body.draft.status).toBe('confirmed');
    await api.delete(`/api/logs/${draft.id}`).set(bearer(id)).expect(200);
    await api.post('/api/logs/photo/auto').set(bearer(id)).send(photo).expect(410);
    expect(photoModel.mock.calls.length).toBeLessThanOrEqual(2);
    expect(await repo.listFoodLogsByDateRange(owner, today, today, true)).toHaveLength(1);
  });

  it('counts each new exposure once and attributes only confirmed meal logging and paid receipts', async () => {
    const { api, repo, gemini } = setup();
    vi.spyOn(gemini, 'estimateFoodFromText').mockResolvedValue(estimate);
    const visit = { id: randomUUID(), ref: 'quiz' };
    await api.post('/api/growth/visits').set('Origin', 'https://other.example').send(visit).expect(403);
    await api.post('/api/growth/visits').set('Origin', 'https://kalre.web.app').send(visit).expect(204);
    await api.post('/api/growth/visits').set('Origin', 'https://kalre.web.app').send({ ...visit, ref: 'comparison' }).expect(204);
    await api.post('/api/profile/onboard').set(bearer(id)).send(profile).expect(201);
    await api.post('/api/growth/claim').set(bearer(id)).send({ id: visit.id }).expect(204);
    expect((await api.get('/api/admin/growth').expect(200)).body.sources.quiz)
      .toEqual({ visits: 1, claimed: 1, activated: 0, paid: 0 });
    await api.post('/api/logs').set(bearer(id)).send({ text: 'Confirmed meal' }).expect(201);
    await api.put('/api/trainer-pilot/interest').set(bearer(id)).send({ role: 'trainer', budget: '100k-249k' }).expect(200);
    await api.get('/api/admin/growth').set(bearer(id)).expect(403);
    const report = (await api.get('/api/admin/growth').expect(200)).body;
    expect(report.variants[growthVariant(visit.id)]).toEqual({ visits: 1, claimed: 1, activated: 1, paid: 0 });
    expect(report.trainerInterest['100k-249k']).toBe(1);
    expect(await repo.listUserPayments(owner)).toHaveLength(0);
    await api.delete('/api/trainer-pilot/interest').set(bearer(id)).expect(200);
    expect((await api.get('/api/admin/growth').expect(200)).body.trainerInterest['100k-249k']).toBe(0);
  });
});
