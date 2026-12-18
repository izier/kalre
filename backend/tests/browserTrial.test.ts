import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { checkUserAccess, startFreeTrial } from '../src/services/access.js';
import { GeminiService } from '../src/services/gemini.js';

const profile = { firstName: 'Ayu', language: 'id', timezone: 'Asia/Jakarta', gender: 'female', age: 28,
  heightCm: 163, weightKg: 63, targetWeightKg: 60, goal: 'lose', activityLevel: 'light' };

describe('Standalone Kalre browser and trial', () => {
  it('requires a verified Firebase identity, creates targets and one 7-day trial, and gates expired access', async () => {
    const repo = new MemoryRepository();
    const app = createApiApp({ repo, gemini: new GeminiService({}), adminIds: ['42'], botToken: 'test',
      defaultAccessMode: 'invite_only', nodeEnv: 'production', verifyWebToken: async (token) => {
        if (token === 'invalid') throw new Error('invalid token');
        return { uid: token === 'unverified' ? '42-unverified' : '42', email_verified: token === 'verified' };
      } });
    const web = { Authorization: 'Bearer verified' };
    const uid = 'web_NDI';
    await request(app).get('/api/account').expect(401);
    await request(app).get('/api/account').set('Authorization', 'Bearer invalid').expect(401);
    // Deferred email verification allows onboarding, while sensitive account deletion requires verified email
    await request(app).post('/api/profile/onboard').set('Authorization', 'Bearer unverified').send(profile).expect(201);
    await request(app).delete('/api/account').set('Authorization', 'Bearer unverified').send({ confirm: 'DELETE' }).expect(403);
    await request(app).get('/api/account').set(web).expect(200, {
      profileReady: false, allowed: false, expiresAt: null, source: null, reason: 'not_allowed'
    });
    await request(app).post('/api/profile/onboard').set(web).send({ ...profile, age: 18 }).expect(422);
    await request(app).post('/api/profile/onboard').set(web).send(profile).expect(201);
    const record = await repo.getAllowedUserByTelegramId(uid);
    expect(record?.source).toBe('trial');
    expect(Date.parse(record!.expiresAt!) - Date.parse(record!.createdAt)).toBe(7 * 86_400_000);
    expect(await repo.getUser('42')).toBeNull();
    expect(await repo.listWeightLogs(uid)).toHaveLength(1);
    const dash = await request(app).get('/api/dashboard').set(web).expect(200);
    expect(dash.body.user.targets).toMatchObject({ method: 'eer-2023' });
    expect(dash.body.isAdmin).toBe(false);
    await request(app).get('/api/admin/overview').set(web).expect(403);
    await request(app).post('/api/profile/onboard').set(web).send({ ...profile, weightKg: 80 }).expect(200);
    expect((await repo.getUser(uid))?.weightKg).toBe(63);
    expect(await repo.getAllowedUserByTelegramId(uid)).toEqual(record);
    await request(app).patch('/api/profile/language').set(web).send({ language: 'en' }).expect(200);
    await repo.upsertAllowedUser({ ...record!, expiresAt: '2000-01-01T00:00:00.000Z' });
    await request(app).get('/api/dashboard').set(web).expect(403);
    await request(app).post('/api/consult').set(web).send({ question: 'Apa menu saya?' }).expect(403);
    await request(app).get('/api/account').set(web).expect(200, {
      profileReady: true, allowed: false, expiresAt: '2000-01-01T00:00:00.000Z', source: 'trial', reason: 'expired', language: 'en'
    });
  });

  it('claims a trial only once across simultaneous attempts and retains the claim if access is deleted', async () => {
    const repo = new MemoryRepository();
    const results = await Promise.all(Array.from({ length: 4 }, () => startFreeTrial(repo, '50')));
    expect(results.filter(Boolean)).toHaveLength(1);
    await repo.deleteAllowedUser('id_50');
    expect(await startFreeTrial(repo, '50')).toBe(false);
    expect((await checkUserAccess({ repo, telegramId: '50', adminIds: [], defaultAccessMode: 'invite_only' })).allowed).toBe(false);
  });

  it('keeps an estimated photo out of totals until confirmation and saves consultation history', async () => {
    const repo = new MemoryRepository();
    const gemini = new GeminiService({});
    vi.spyOn(gemini, 'readLogPhoto').mockResolvedValue({ kind: 'food', estimate: {
      items: [{ name: 'Nasi', portion: 'sepiring', calories: 200, proteinG: 4, carbsG: 43, fatG: 1 }],
      totals: { calories: 200, proteinG: 4, carbsG: 43, fatG: 1, fiberG: 0 },
      confidence: 'high'
    } });
    const consult = vi.spyOn(gemini, 'answerNutritionQuestion').mockResolvedValue('Tambahkan lauk berprotein.');
    const app = createApiApp({ repo, gemini, botToken: 'test', defaultAccessMode: 'invite_only', nodeEnv: 'production',
      verifyWebToken: async () => ({ uid: 'photo', email_verified: true }) });
    const web = { Authorization: 'Bearer verified' };
    await request(app).post('/api/profile/onboard').set(web).send(profile).expect(201);
    const start = await request(app).get('/api/dashboard').set(web).expect(200);
    const imageBase64 = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(20)]).toString('base64');
    const draft = await request(app).post('/api/logs/photo').set(web).send({ imageBase64 }).expect(201);
    expect(draft.body.status).toBe('pending');
    expect(start.body.todayTotals.calories).toBe(0);
    expect((await request(app).get('/api/dashboard').set(web)).body.todayTotals.calories).toBe(0);
    await request(app).post(`/api/logs/${draft.body.id}/confirm-photo`).set(web).expect(200);
    await request(app).post(`/api/logs/${draft.body.id}/confirm-photo`).set(web).expect(200);
    expect((await request(app).get('/api/dashboard').set(web)).body.todayTotals.calories).toBe(200);
    await request(app).post('/api/consult').set(web).send({ question: 'Apa yang bisa saya tambah?' }).expect(200, { answer: 'Tambahkan lauk berprotein.' });
    expect(consult).toHaveBeenCalledWith(expect.objectContaining({ recentLogs: [expect.objectContaining({ id: draft.body.id })] }));
    expect(await repo.getRecentChatHistory('web_cGhvdG8')).toHaveLength(2);
  });
});
