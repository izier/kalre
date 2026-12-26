import { describe, expect, it } from 'vitest';
import {
  adjustActivityDuration,
  calculateDailyTargets,
  computeStreak,
  computeWeeklyStats,
  scaleActivityLog,
  scaleFoodLog,
  sumActivityTotals,
  weighInProfileUpdate
} from '../src/services/nutrition.js';
import { scaleComponent } from '../src/services/foodComponents.js';
import type { ActivityLog, FoodLog, WeightLog } from '../src/types/domain.js';

describe('nutrition service', () => {
  it('calculates BMR, TDEE, and calorie targets with safe floors', () => {
    const loseMale = calculateDailyTargets({
      gender: 'male',
      age: 28,
      heightCm: 175,
      weightKg: 75,
      activityLevel: 'moderate',
      goal: 'lose'
    });
    expect(loseMale.bmr).toBe(1709);
    expect(loseMale.tdee).toBe(2851);
    expect(loseMale.calories).toBe(2351);
    expect(loseMale.proteinG).toBe(90);
    expect(loseMale.method).toBe('eer-2023');

    const maintainMale = calculateDailyTargets({
      gender: 'male',
      age: 28,
      heightCm: 175,
      weightKg: 75,
      activityLevel: 'moderate',
      goal: 'maintain'
    });
    expect(maintainMale.proteinG).toBe(75);

    const floorFemale = calculateDailyTargets({
      gender: 'female',
      age: 80,
      heightCm: 135,
      weightKg: 42,
      activityLevel: 'sedentary',
      goal: 'lose'
    });
    expect(floorFemale.calories).toBe(1200);
  });

  it('scales food items and totals accurately', () => {
    const scaled = scaleFoodLog(
      [
        {
          name: 'Nasi Putih',
          portion: '150g',
          calories: 200,
          proteinG: 4,
          carbsG: 44,
          fatG: 0.4,
          fiberG: 1
        }
      ],
      1.5
    );
    expect(scaled.totals.calories).toBe(300);
    expect(scaled.totals.proteinG).toBe(6);
    expect(scaled.totals.carbsG).toBe(66);
    expect(scaled.totals.fatG).toBe(0.6);
  });

  it('computes logging streak accurately', () => {
    const streak = computeStreak(['2026-12-05', '2026-12-06', '2026-12-07'], '2026-12-07');
    expect(streak).toBe(3);

    const broken = computeStreak(['2026-12-03', '2026-12-07'], '2026-12-07');
    expect(broken).toBe(1);
  });

  it('computes weekly stats and weight delta', () => {
    const targets = calculateDailyTargets({
      gender: 'male',
      age: 30,
      heightCm: 170,
      weightKg: 70,
      activityLevel: 'light',
      goal: 'lose'
    });

    const logs: FoodLog[] = [
      {
        id: '1',
        telegramId: '100',
        dateKey: '2026-12-06',
        loggedAt: '2026-12-06T12:00:00Z',
        source: 'text',
        mealType: 'lunch',
        rawInput: 'ayam bakar',
        items: [],
        totals: { calories: 1600, proteinG: 100, carbsG: 150, fatG: 50, fiberG: 20 },
        multiplier: 1,
        status: 'confirmed'
      },
      {
        id: '2',
        telegramId: '100',
        dateKey: '2026-12-07',
        loggedAt: '2026-12-07T12:00:00Z',
        source: 'text',
        mealType: 'lunch',
        rawInput: 'nasi padang',
        items: [],
        totals: { calories: 1800, proteinG: 120, carbsG: 180, fatG: 60, fiberG: 24 },
        multiplier: 1,
        status: 'confirmed'
      }
    ];

    const weights: WeightLog[] = [
      { dateKey: '2026-12-01', weightKg: 71.2, loggedAt: '2026-12-01T08:00:00Z' },
      { dateKey: '2026-12-07', weightKg: 70.5, loggedAt: '2026-12-07T08:00:00Z' }
    ];

    const stats = computeWeeklyStats(logs, weights, targets, '2026-12-01', '2026-12-07');
    expect(stats.daysLogged).toBe(2);
    expect(stats.avgCalories).toBe(1700);
    expect(stats.weightDeltaKg).toBe(-0.7);
  });

  it('aggregates and scales activity logs', () => {
    const acts: ActivityLog[] = [
      {
        id: 'a1',
        telegramId: '100',
        dateKey: '2026-12-07',
        loggedAt: '2026-12-07T07:00:00Z',
        source: 'text',
        name: 'Morning Run',
        durationMin: 30,
        intensity: 'moderate',
        caloriesBurned: 280,
        multiplier: 1,
        status: 'confirmed'
      }
    ];
    const totals = sumActivityTotals(acts);
    expect(totals.caloriesBurned).toBe(280);
    expect(totals.durationMin).toBe(30);
    expect(totals.sessionsCount).toBe(1);

    const scaled = scaleActivityLog(acts[0], 1.5);
    expect(scaled.durationMin).toBe(45);
    expect(scaled.caloriesBurned).toBe(420);

    const plus15 = adjustActivityDuration(acts[0], 15);
    expect(plus15.durationMin).toBe(45);
    expect(plus15.caloriesBurned).toBe(420);

    const clamped = adjustActivityDuration(acts[0], -40);
    expect(clamped.durationMin).toBe(5);
  });

  it('does not drift or erase gain pace surplus on repeated weigh-ins', () => {
    for (const pace of ['gentle', 'moderate', 'faster'] as const) {
      const startTargets = calculateDailyTargets({
        gender: 'male',
        age: 28,
        heightCm: 175,
        weightKg: 70,
        activityLevel: 'light',
        goal: 'gain',
        goalPace: pace
      });
      const user = {
        telegramId: '1',
        firstName: 'Adi',
        language: 'en' as const,
        timezone: 'Asia/Jakarta',
        gender: 'male' as const,
        age: 28,
        heightCm: 175,
        weightKg: 70,
        activityLevel: 'light' as const,
        goal: 'gain' as const,
        goalPace: pace,
        targets: startTargets,
        reminders: { enabled: false, breakfast: '07:00', lunch: '12:00', dinner: '19:00', eveningCheckin: '21:00', weeklyReviewDay: 0, weeklyReviewTime: '20:00', lastSent: {} },
        onboardingStep: 'done' as const,
        chatMode: 'default' as const,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z'
      };
      const update = weighInProfileUpdate(user, { dateKey: '2026-12-02', loggedAt: '2026-12-02T08:00:00.000Z', weightKg: 70 });
      expect(update.targets?.calories).toBe(startTargets.calories);
    }
  });

  it('preserves ml units when scaling liquid food components', () => {
    const scaled = scaleComponent({
      name: 'Susu UHT',
      portion: '250 ml',
      calories: 160,
      proteinG: 8,
      carbsG: 12,
      fatG: 8.8
    }, 1.5);
    expect(scaled.portion).toBe('375 ml');
    expect(scaled.calories).toBe(240);
  });
});
