import { describe, expect, it } from 'vitest';
import { GeminiService, type GeminiClientLike } from '../src/services/gemini.js';
import type { UserProfile } from '../src/types/domain.js';

const mockUser: UserProfile = {
  telegramId: '101',
  language: 'id',
  timezone: 'Asia/Jakarta',
  age: 30,
  weightKg: 70,
  goal: 'lose',
  targets: {
    bmr: 1650,
    tdee: 2400,
    calories: 1900,
    proteinG: 130,
    carbsG: 200,
    fatG: 55,
    fiberG: 27
  },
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
  updatedAt: '2026-12-01T00:00:00Z'
};

describe('GeminiService', () => {
  it('parses food estimation from photo and text', async () => {
    const mockClient: GeminiClientLike = {
      models: {
        async generateContent({ model, contents }) {
          expect(model).toBe('gemini-3.5-flash-lite');
          const food = {
              mealTypeSuggestion: 'lunch',
              items: [
                {
                  name: 'Nasi Padang Rendang',
                  portion: '1 porsi',
                  calories: 650,
                  proteinG: 28,
                  carbsG: 72,
                  fatG: 26,
                  fiberG: 4
                }
              ],
              totals: { calories: 650, proteinG: 28, carbsG: 72, fatG: 26, fiberG: 4 },
              confidence: 'high',
              aiNote: 'Tambahkan sayur rebus untuk serat ekstra.'
          };
          return {
            text: JSON.stringify(Array.isArray(contents) ? { kind: 'food', food } : food)
          };
        }
      }
    };

    const gemini = new GeminiService({ client: mockClient });
    const photoRes = await gemini.readLogPhoto({
      imageBase64: 'ZmFrZQ==',
      mimeType: 'image/jpeg',
      language: 'id'
    });
    expect(photoRes).toMatchObject({ kind: 'food', estimate: { totals: { calories: 626 }, items: [{ name: 'Nasi Padang Rendang' }] } });

    const textRes = await gemini.estimateFoodFromText({
      text: 'nasi padang rendang',
      language: 'id'
    });
    expect(textRes.mealTypeSuggestion).toBe('lunch');
  });

  it('uses the configured photo model for menu scans', async () => {
    const gemini = new GeminiService({ photoModel: 'alternate-photo-model', client: {
      models: { async generateContent({ model }) {
        expect(model).toBe('alternate-photo-model');
        return { text: JSON.stringify({ kind: 'menu', legibility: 'readable', visibleLines: ['Soto ayam', 'Nasi goreng'] }) };
      } }
    } });
    await expect(gemini.readMealCheckPhoto({ imageBase64: 'ZmFrZQ==', mimeType: 'image/jpeg', language: 'id' }))
      .resolves.toEqual({ kind: 'menu', options: ['Soto ayam', 'Nasi goreng'] });
  });

  it('parses meal plan, consultation answer, and weekly review', async () => {
    const mockClient: GeminiClientLike = {
      models: {
        async generateContent({ model, contents }) {
          const prompt = typeof contents === 'string' ? contents : '';
          if (prompt.includes('meal plan')) {
            expect(model).toBe('gemini-3.5-flash-lite');
            return {
              text: JSON.stringify({
                days: [
                  {
                    dayLabel: 'Hari 1',
                    totalCalories: 1900,
                    meals: ['breakfast', 'lunch', 'dinner', 'snack'].map((mealType) => ({
                      mealType, title: 'Oatmeal Telur', description: 'Oat dan telur', proteinG: 32, carbsG: 50, fatG: 13
                    }))
                  }
                ],
                summaryNote: 'Minum 2L air per hari.'
              })
            };
          }
          expect(model).toBe('gemini-3.5-flash-lite');
          return { text: JSON.stringify({ status: 'answer', answer: 'Kamu bisa mengganti nasi putih dengan nasi merah atau kentang.', references: ['nutrients'] }) };
        }
      }
    };

    const gemini = new GeminiService({ client: mockClient });
    const plan = await gemini.generateMealPlan({ user: mockUser, period: 'daily', language: 'id' });
    expect(plan.days).toHaveLength(1);
    expect(plan.days[0].meals[0].title).toBe('Oatmeal Telur');

    const answer = await gemini.answerNutritionQuestion({
      user: mockUser,
      recentLogs: [],
      history: [],
      question: 'Pengganti nasi putih?',
      language: 'id'
    });
    expect(answer).toContain('nasi merah');

    const review = await gemini.generateWeeklyReview({
      user: mockUser,
      stats: {
        weekStart: '2026-12-01',
        weekEnd: '2026-12-07',
        daysLogged: 5,
        consistencyPct: 71,
        avgCalories: 1850,
        targetCalories: 1900,
        avgProteinG: 120,
        avgCarbsG: 190,
        avgFatG: 52,
        totalMealsLogged: 15,
        totalCaloriesBurned: 0,
        totalActiveMinutes: 0,
        workoutSessions: 0
      },
      language: 'id'
    });
    expect(review.summary).toContain('1850 kkal per hari tercatat');
  });

  it('estimates activity from text and generates 7-day activity plan', async () => {
    const mockClient: GeminiClientLike = {
      models: {
        async generateContent({ contents }) {
          const prompt = typeof contents === 'string' ? contents : '';
          if (prompt.includes('7-day workout')) {
            return {
              text: JSON.stringify({
                days: [
                  {
                    dayLabel: 'Hari 1',
                    isRestDay: false,
                    activities: [
                      {
                        title: 'Jogging Ringan',
                        category: 'Cardio',
                        durationMin: 30,
                        activityKey: 'jog',
                        estimatedCalories: 260,
                        description: 'Jogging santai 30 menit'
                      }
                    ],
                    totalDurationMin: 30,
                    totalCalories: 260
                  },
                  ...Array.from({ length: 6 }, () => ({ isRestDay: true, activities: [] }))
                ],
                summaryNote: 'Konsisten 30 menit per hari.'
              })
            };
          }
          return {
            text: JSON.stringify({
              name: 'Lari Pagi',
              activityKey: 'jog',
              durationMin: 30,
              intensity: 'moderate',
              caloriesBurned: 280,
              aiNote: 'Jangan lupa minum air.'
            })
          };
        }
      }
    };

    const gemini = new GeminiService({ client: mockClient });
    const est = await gemini.estimateActivityFromText({
      text: 'lari pagi 30 menit',
      weightKg: 70,
      age: 30,
      language: 'id'
    });
    expect(est.caloriesBurned).toBe(276);
    expect(est.durationMin).toBe(30);

    const plan = await gemini.generateActivityPlan({ user: mockUser, language: 'id' });
    expect(plan.days).toHaveLength(7);
    expect(plan.days[0].activities[0].title).toBe('Jogging Ringan');
  });

  it('refines food and activity estimates from user correction text', async () => {
    const mockClient: GeminiClientLike = {
      models: {
        async generateContent({ contents }) {
          const prompt = typeof contents === 'string' ? contents : '';
          if (prompt.includes('Classify the one described activity')) {
            return {
              text: JSON.stringify({
                name: 'Lari Cepat',
                activityKey: 'run',
                durationMin: 45,
                intensity: 'high',
                caloriesBurned: 460,
                aiNote: 'Minum elektrolit setelahnya.'
              })
            };
          }
          return {
            text: JSON.stringify({
              mealTypeSuggestion: 'lunch',
              items: [
                {
                  name: 'Nasi Putih (Setengah)',
                  portion: '0.5 porsi',
                  calories: 100,
                  proteinG: 2,
                  carbsG: 22,
                  fatG: 0.2,
                  fiberG: 0.5
                },
                {
                  name: 'Telur Rebus',
                  portion: '1 butir',
                  calories: 75,
                  proteinG: 6.5,
                  carbsG: 0.5,
                  fatG: 5,
                  fiberG: 0
                }
              ],
              totals: { calories: 175, proteinG: 8.5, carbsG: 22.5, fatG: 5.2, fiberG: 0.5 },
              confidence: 'high',
              aiNote: 'Porsi diperbarui.'
            })
          };
        }
      }
    };

    const gemini = new GeminiService({ client: mockClient });
    const refinedFood = await gemini.refineFoodEstimate({
      existing: {
        mealType: 'lunch',
        rawInput: 'nasi putih',
        items: [
          { name: 'Nasi Putih', portion: '1 porsi', calories: 200, proteinG: 4, carbsG: 44, fatG: 0.4, fiberG: 1 }
        ],
        totals: { calories: 200, proteinG: 4, carbsG: 44, fatG: 0.4, fiberG: 1 }
      },
      correction: 'nasi setengah porsi tambah 1 telur rebus',
      language: 'id'
    });
    expect(refinedFood.totals.calories).toBe(170);
    expect(refinedFood.items).toHaveLength(2);

    const refinedAct = await gemini.refineActivityEstimate({
      existing: { name: 'Lari Pagi', durationMin: 30, intensity: 'moderate', caloriesBurned: 280 },
      correction: 'ganti jadi 45 menit intensitas tinggi',
      weightKg: 70,
      age: 30,
      language: 'id'
    });
    expect(refinedAct.durationMin).toBe(45);
    expect(refinedAct.caloriesBurned).toBe(606);
    expect(refinedAct.intensity).toBe('high');
  });

  it('routes clear weight, greeting, question, and activity texts without extra AI calls', async () => {
    let calls = 0;
    const mockClient: GeminiClientLike = {
      models: {
        async generateContent() {
          calls += 1;
          return { text: JSON.stringify({ intent: 'food_log' }) };
        }
      }
    };

    const gemini = new GeminiService({ client: mockClient });
    expect(await gemini.classifyTextIntent({ text: '72.5 kg', language: 'id' })).toEqual({
      intent: 'weight_log',
      weightKg: 72.5
    });
    expect(await gemini.classifyTextIntent({ text: 'Halo', language: 'id' })).toEqual({
      intent: 'other'
    });
    expect(
      await gemini.classifyTextIntent({ text: 'Berapa kebutuhan protein saya?', language: 'id' })
    ).toEqual({ intent: 'question' });
    expect(
      await gemini.classifyTextIntent({ text: 'lari pagi 30 menit', language: 'id' })
    ).toEqual({ intent: 'activity_log' });
    expect(calls).toBe(0);

    // Ambiguous food description invokes Gemini classifier once
    expect(
      await gemini.classifyTextIntent({ text: 'nasi padang rendang', language: 'id' })
    ).toEqual({ intent: 'food_log' });
    expect(calls).toBe(1);
  });
});
