import { describe, expect, it } from 'vitest';
import { scoreMealForGoal } from '../src/services/mealScore.js';
import { calculateDailyTargets, DEFAULT_DAILY_TARGETS, projectGoalTimeline } from '../src/services/nutrition.js';

describe('Smart Meal Score', () => {
  it('rewards high-protein, fiber-rich balanced meals for fat-loss goals', () => {
    const result = scoreMealForGoal({
      totals: { calories: 520, proteinG: 42, carbsG: 54, fatG: 14, fiberG: 8 },
      targets: { ...DEFAULT_DAILY_TARGETS, calories: 1850, proteinG: 130 },
      goal: 'lose',
      lang: 'id'
    });
    expect(result.score).toBeGreaterThanOrEqual(85);
    expect(result.tone).toBe('good');
    expect(result.reasons.length).toBeGreaterThan(0);
    expect(result.reasons[0].tone).toBe('good');
  });

  it('flags calorie-dense, high-fat, low-protein meals for fat-loss goals', () => {
    const result = scoreMealForGoal({
      totals: { calories: 980, proteinG: 8, carbsG: 90, fatG: 62, fiberG: 1 },
      targets: { ...DEFAULT_DAILY_TARGETS, calories: 1800, proteinG: 120 },
      goal: 'lose',
      lang: 'en'
    });
    expect(result.score).toBeLessThan(55);
    expect(result.tone).toBe('caution');
    expect(result.reasons.some((r) => r.tone === 'bad' || r.tone === 'warn')).toBe(true);
  });

  it('handles zero/minimal calorie drinks gracefully', () => {
    const result = scoreMealForGoal({
      totals: { calories: 5, proteinG: 0, carbsG: 1, fatG: 0, fiberG: 0 },
      goal: 'maintain',
      lang: 'id'
    });
    expect(result.score).toBeGreaterThanOrEqual(90);
    expect(result.tone).toBe('good');
  });
});

describe('Goal Timeline Projection', () => {
  it('projects realistic weeks, target date, and range for a weight-loss deficit', () => {
    const projection = projectGoalTimeline({
      currentKg: 76,
      targetWeightKg: 70,
      targets: { calories: 1800, tdee: 2350 },
      goal: 'lose',
      todayKey: '2026-12-14',
      lang: 'id'
    });
    expect(projection).not.toBeNull();
    expect(projection!.deltaKg).toBe(-6);
    expect(projection!.weeklyPaceKg).toBeCloseTo(-0.5, 1);
    expect(projection!.estimatedWeeks).toBe(12);
    expect(projection!.rangeWeeks[0]).toBeLessThanOrEqual(12);
    expect(projection!.rangeWeeks[1]).toBeGreaterThanOrEqual(12);
    expect(projection!.milestones).toHaveLength(3);
  });

  it('returns null for maintain goals or misaligned calorie targets', () => {
    expect(projectGoalTimeline({
      currentKg: 70,
      targetWeightKg: 65,
      targets: { calories: 2200, tdee: 2200 },
      goal: 'maintain',
      todayKey: '2026-12-14',
      lang: 'en'
    })).toBeNull();

    expect(projectGoalTimeline({
      currentKg: 70,
      targetWeightKg: 65,
      targets: { calories: 2500, tdee: 2100 },
      goal: 'lose',
      todayKey: '2026-12-14',
      lang: 'en'
    })).toBeNull();
  });

  it('scales calorie targets safely for gentle, moderate, and faster goal paces', () => {
    const base = {
      age: 30,
      gender: 'male' as const,
      heightCm: 175,
      weightKg: 82,
      activityLevel: 'moderate' as const,
      goal: 'lose' as const
    };
    const gentle = calculateDailyTargets({ ...base, goalPace: 'gentle' });
    const moderate = calculateDailyTargets({ ...base, goalPace: 'moderate' });
    const faster = calculateDailyTargets({ ...base, goalPace: 'faster' });
    expect(gentle.calories).toBeGreaterThan(moderate.calories);
    expect(moderate.calories).toBeGreaterThan(faster.calories);
    expect(faster.calories).toBeGreaterThanOrEqual(1500);

    const femaleFloor = calculateDailyTargets({
      age: 28,
      gender: 'female',
      heightCm: 155,
      weightKg: 52,
      activityLevel: 'sedentary',
      goal: 'lose',
      goalPace: 'faster'
    });
    expect(femaleFloor.calories).toBeGreaterThanOrEqual(1200);
  });
});
