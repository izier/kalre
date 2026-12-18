import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { GeminiService, looksLikeBatchMealText, type GeminiClientLike } from '../src/services/gemini.js';

const BOT_TOKEN = '123456:TEST-TOKEN';

const sampleProfile = {
  firstName: 'Budi',
  language: 'id' as const,
  timezone: 'Asia/Jakarta',
  gender: 'male' as const,
  age: 30,
  heightCm: 173,
  weightKg: 72,
  targetWeightKg: 68,
  goal: 'lose' as const,
  activityLevel: 'moderate' as const
};

describe('Stage 2 batch meal logging & PWA share target', () => {
  it('detects multi-meal batch text without flagging single meals', () => {
    expect(looksLikeBatchMealText('Pagi 2 telur rebus, siang nasi padang rendang, sore es kopi susu')).toBe(true);
    expect(looksLikeBatchMealText('Breakfast oatmeal\nLunch grilled chicken salad')).toBe(true);
    expect(looksLikeBatchMealText('ayam bakar + nasi putih + es teh')).toBe(false);
    expect(looksLikeBatchMealText('nasi goreng malam')).toBe(false);
    expect(looksLikeBatchMealText('150 g nasi putih + 80 g rendang sapi')).toBe(false);
  });

  it('keeps single-dish reference/cache fast paths and splits batch meals in one Gemini call', async () => {
    const generateContent = vi.fn<GeminiClientLike['models']['generateContent']>(async () => ({
      text: JSON.stringify({
        meals: [
          {
            rawInput: 'Pagi 2 telur rebus',
            mealTypeSuggestion: 'breakfast',
            items: [{ name: 'Telur rebus', portion: '2 butir', proteinG: 12, carbsG: 1, fatG: 10, fiberG: 0 }],
            aiNote: '2 telur ukuran sedang.'
          },
          {
            rawInput: 'siang nasi padang rendang',
            mealTypeSuggestion: 'lunch',
            items: [{ name: 'Nasi padang rendang', portion: '1 porsi', proteinG: 26, carbsG: 52, fatG: 20, fiberG: 3 }],
            aiNote: 'Nasi setengah dengan rendang.'
          },
          {
            rawInput: 'sore es kopi susu',
            mealTypeSuggestion: 'snack',
            items: [{ name: 'Es kopi susu', portion: '1 gelas', proteinG: 4, carbsG: 18, fatG: 5, fiberG: 0 }],
            aiNote: 'Estimasi standar.'
          }
        ]
      }),
      usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 220, thoughtsTokenCount: 40 }
    }));

    const gemini = new GeminiService({ client: { models: { generateContent } } });

    const catalogOnly = await gemini.estimateBatchMealsFromText({
      text: '150 g nasi putih + 80 g rendang sapi',
      language: 'id'
    });
    expect(catalogOnly).toHaveLength(1);
    expect(generateContent).toHaveBeenCalledTimes(0);

    const batched = await gemini.estimateBatchMealsFromText({
      text: 'Pagi 2 telur rebus, siang nasi padang rendang, sore es kopi susu',
      language: 'id'
    });
    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(batched).toHaveLength(3);
    expect(batched.map((m) => m.mealTypeSuggestion)).toEqual(['breakfast', 'lunch', 'snack']);
    expect(batched[0]?.rawInput).toBe('Pagi 2 telur rebus');
  });

  it('creates multiple confirmed logs on POST /api/logs for 1-line batch input while keeping single logs unchanged', async () => {
    const repo = new MemoryRepository();
    const generateContent = vi.fn<GeminiClientLike['models']['generateContent']>(async () => ({
      text: JSON.stringify({
        meals: [
          {
            rawInput: 'Pagi roti gandum',
            mealTypeSuggestion: 'breakfast',
            items: [{ name: 'Roti gandum', portion: '2 lembar', proteinG: 7, carbsG: 26, fatG: 2, fiberG: 4 }],
            aiNote: ''
          },
          {
            rawInput: 'siang soto ayam',
            mealTypeSuggestion: 'lunch',
            items: [{ name: 'Soto ayam', portion: '1 mangkuk', proteinG: 22, carbsG: 35, fatG: 11, fiberG: 2 }],
            aiNote: ''
          }
        ]
      })
    }));

    const app = createApiApp({
      repo,
      gemini: new GeminiService({ client: { models: { generateContent } } }),
      botToken: BOT_TOKEN,
      adminIds: [],
      verifyWebToken: async (token) => ({ uid: token, email_verified: true })
    });

    const authHeader = { Authorization: 'Bearer batch-user' };
    await request(app).post('/api/profile/onboard').set(authHeader).send(sampleProfile).expect(201);

    const batchRes = await request(app)
      .post('/api/logs')
      .set(authHeader)
      .send({ text: 'Pagi roti gandum, siang soto ayam' })
      .expect(201);

    expect(batchRes.body.id).toBeTruthy();
    expect(Array.isArray(batchRes.body.batchLogs)).toBe(true);
    expect(batchRes.body.batchLogs).toHaveLength(2);
    expect(batchRes.body.batchLogs[0].mealType).toBe('breakfast');
    expect(batchRes.body.batchLogs[1].mealType).toBe('lunch');

    const singleRes = await request(app)
      .post('/api/logs')
      .set(authHeader)
      .send({ text: '150 g nasi putih' })
      .expect(201);

    expect(singleRes.body.id).toBeTruthy();
    expect(singleRes.body.batchLogs).toBeUndefined();

    const dashRes = await request(app).get('/api/dashboard').set(authHeader).expect(200);
    expect(dashRes.body.todayLogs).toHaveLength(3);
  });

  it('configures Android PWA share_target in manifest and service worker', () => {
    const webappRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'webapp');
    const manifestRaw = fs.readFileSync(path.join(webappRoot, 'public', 'manifest.webmanifest'), 'utf8');
    const manifest = JSON.parse(manifestRaw) as {
      share_target?: {
        action: string;
        method: string;
        enctype: string;
        params?: { files?: Array<{ name: string; accept: string[] }> };
      };
    };
    expect(manifest.share_target).toMatchObject({
      action: '/app?share=1',
      method: 'POST',
      enctype: 'multipart/form-data'
    });
    expect(manifest.share_target?.params?.files?.[0]?.accept).toContain('image/*');

    const sw = fs.readFileSync(path.join(webappRoot, 'service-worker.js'), 'utf8');
    expect(sw).toContain("url.searchParams.get('share') === '1'");
    expect(sw).toContain('/__kalre_shared_payload__');
    expect(sw).toContain("Response.redirect('/app?shared=1', 303)");
  });
});
