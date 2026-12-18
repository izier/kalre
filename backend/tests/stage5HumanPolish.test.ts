import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { formatWeeklyReviewHtml } from '../src/bot/handlers/weeklyReview.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { buildSignedInitData } from './telegramAuth.test.js';
import { DEFAULT_DAILY_TARGETS } from '../src/services/nutrition.js';
import { GeminiService, type GeminiClientLike } from '../src/services/gemini.js';
import { mealPlanForProfile } from '../src/services/mealPreferences.js';
import { coachingOverview } from '../src/services/personalCoaching.js';
import { generateAndSaveWeeklyReview } from '../src/services/weeklyReview.js';
import type { MealPlan, UserProfile } from '../src/types/domain.js';

function makeUser(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    telegramId: '501',
    language: 'id',
    timezone: 'Asia/Jakarta',
    age: 29,
    gender: 'male',
    heightCm: 175,
    weightKg: 74,
    activityLevel: 'moderate',
    goal: 'lose',
    targets: { ...DEFAULT_DAILY_TARGETS, calories: 1900, proteinG: 130, method: 'eer-2023' },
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
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides
  };
}

describe('Human AI coaching, language invalidation, and plan localization', () => {
  it('generates warm AI weekly reviews for five completed diary days and falls back gracefully', async () => {
    const repo = new MemoryRepository();
    const user = makeUser({ language: 'id' });
    await repo.upsertUser(user);
    for (const dateKey of ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']) {
      await repo.createFoodLog(user.telegramId, {
        telegramId: user.telegramId,
        dateKey,
        loggedAt: `${dateKey}T12:00:00Z`,
        mealType: 'lunch',
        source: 'text',
        rawInput: 'Nasi ayam panggang',
        multiplier: 1,
        items: [{ name: 'Nasi ayam panggang', portion: '1 porsi', calories: 520, proteinG: 36, carbsG: 54, fatG: 15, fiberG: 3 }],
        totals: { calories: 520, proteinG: 36, carbsG: 54, fatG: 15, fiberG: 3 },
        status: 'confirmed'
      });
      await repo.saveDiaryDay(user.telegramId, { dateKey, status: 'complete', skipped: [] });
    }

    const mockClient: GeminiClientLike = {
      models: {
        async generateContent() {
          return {
            text: JSON.stringify({
              summary: 'Minggu ini konsisten dengan 5 hari mencatat nasi ayam panggang dan asupan tetap terkendali.',
              highlights: ['Berhasil mencatat 5 dari 7 hari tanpa terputus lama.'],
              improvements: ['Tambahkan sayuran hijau di makan siang agar serat lebih tinggi.'],
              nextWeekFocus: 'Pertahankan 5 hari mencatat mulai dari makan siang.'
            })
          };
        }
      }
    };
    const gemini = new GeminiService({ client: mockClient });
    const now = new Date('2026-12-13T10:00:00Z');
    const { review, created } = await generateAndSaveWeeklyReview(repo, user, now, false, gemini);
    expect(created).toBe(true);
    expect(review.summaryMethod).toBe('ai-coaching-v3');
    expect(review.completeMealDays).toBe(5);
    expect(review.language).toBe('id');
    expect(review.highlights).toHaveLength(1);
    expect(review.nextWeekFocus).toContain('Pertahankan');

    const overview = await coachingOverview(repo, user, now);
    const html = formatWeeklyReviewHtml(review, user, overview);
    expect(html).not.toContain('Belum pasti');
    expect(html).not.toContain('Unsure');

    const offlineGemini = new GeminiService({});
    const fallbackRes = await generateAndSaveWeeklyReview(repo, { ...user, language: 'en' }, now, false, offlineGemini);
    expect(fallbackRes.created).toBe(true);
    expect(fallbackRes.review.language).toBe('en');
    expect(fallbackRes.review.highlights.length).toBeGreaterThan(0);
    expect(fallbackRes.review.nextWeekFocus.length).toBeGreaterThan(0);
    const enHtml = formatWeeklyReviewHtml(fallbackRes.review, { ...user, language: 'en' }, overview);
    expect(enHtml).not.toContain('too few complete days');
  });

  it('invalidates cached daily insight when profile language changes and falls back warmly without quota errors', async () => {
    const repo = new MemoryRepository();
    const user = makeUser({ language: 'id' });
    await repo.upsertUser(user);
    await repo.upsertAllowedUser({
      id: 'id_501',
      telegramId: '501',
      status: 'active',
      source: 'manual',
      expiresAt: null,
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z'
    });
    const todayKey = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    await repo.createFoodLog(user.telegramId, {
      telegramId: user.telegramId,
      dateKey: todayKey,
      loggedAt: `${todayKey}T05:00:00Z`,
      mealType: 'lunch',
      source: 'text',
      rawInput: 'roti coklat 40g 150kkal',
      multiplier: 1,
      items: [{ name: 'Roti coklat', portion: '40 g', calories: 150, proteinG: 4, carbsG: 24, fatG: 4, fiberG: 1 }],
      totals: { calories: 150, proteinG: 4, carbsG: 24, fatG: 4, fiberG: 1 },
      status: 'confirmed'
    });

    const gemini = new GeminiService({
      client: {
        models: {
          async generateContent({ contents }) {
            const prompt = String(contents);
            const isEn = prompt.includes('natural English');
            return {
              text: JSON.stringify(
                isEn
                  ? { headline: 'Light start with Roti coklat', feedback: 'You logged Roti coklat today.', suggestions: ['Add a protein-rich lunch later.'] }
                  : { headline: 'Awal ringan dengan Roti coklat', feedback: 'Kamu sudah mencatat Roti coklat hari ini.', suggestions: ['Tambahkan lauk berprotein di makan siang nanti.'] }
              )
            };
          }
        }
      }
    });

    const botToken = '123456:TEST-TOKEN';
    const app = createApiApp({
      repo,
      gemini,
      botToken,
      defaultAccessMode: 'open'
    });
    const initData = buildSignedInitData(botToken, { id: 501, first_name: 'Budi', language_code: 'id' });

    const idRes = await request(app).get('/api/insight').set('X-Telegram-Init-Data', initData).expect(200);
    expect(idRes.body.language).toBe('id');
    expect(idRes.body.headline).toContain('Roti coklat');

    await request(app).patch('/api/profile/language').set('X-Telegram-Init-Data', initData).send({ language: 'en' }).expect(200);
    const dashAfterSwitch = await request(app).get('/api/dashboard').set('X-Telegram-Init-Data', initData).expect(200);
    expect(dashAfterSwitch.body.selectedDateInsight).toBeNull();

    const enRes = await request(app).get('/api/insight').set('X-Telegram-Init-Data', initData).expect(200);
    expect(enRes.body.language).toBe('en');
    expect(enRes.body.headline).toContain('Roti coklat');

    const generatedRev = await request(app).post('/api/reviews/generate?force=true').set('X-Telegram-Init-Data', initData).expect(201);
    expect(generatedRev.body.isStale).toBe(false);
    const dashWithRev = await request(app).get('/api/dashboard').set('X-Telegram-Init-Data', initData).expect(200);
    expect(dashWithRev.body.reviews[0].isStale).toBe(false);
  });

  it('re-localizes saved gemini-checked catalog meal plans when profile language changes', () => {
    const enPlan: MealPlan = {
      id: 'plan-1',
      checked: true,
      period: 'daily',
      startDateKey: '2026-12-13',
      createdAt: '2026-12-13T00:00:00Z',
      summaryNote: 'Built from reference foods.',
      dietaryPreferencesSnapshot: 'indonesian food',
      mealRegionSnapshot: 'ID',
      planningMethod: 'gemini-checked',
      targetCaloriesSnapshot: 1900,
      goalSnapshot: 'lose',
      days: [{
        dayLabel: 'Day 1',
        totalCalories: 400,
        meals: [{
          mealType: 'lunch',
          title: 'Cooked white rice and hard-boiled egg',
          description: '150 g cooked white rice, 100 g hard-boiled egg',
          calories: 350,
          proteinG: 16,
          carbsG: 43,
          fatG: 11,
          fiberG: 1,
          ingredients: [
            { name: 'cooked white rice', portion: '150 g', calories: 195, proteinG: 4, carbsG: 42, fatG: 0, fiberG: 1, referenceId: 169757 },
            { name: 'hard-boiled egg', portion: '100 g', calories: 155, proteinG: 12, carbsG: 1, fatG: 11, fiberG: 0, referenceId: 173424 }
          ]
        }]
      }]
    };

    const localized = mealPlanForProfile(enPlan, makeUser({ language: 'id', dietaryPreferences: 'indonesian food', mealRegion: 'ID' }));
    expect(localized?.days[0].dayLabel).toBe('Hari 1');
    expect(localized?.days[0].meals[0].title.toLowerCase()).toContain('nasi putih');
    expect(localized?.days[0].meals[0].title.toLowerCase()).toContain('telur rebus');
  });
});
