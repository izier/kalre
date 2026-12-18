import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { GeminiService } from '../src/services/gemini.js';
import { getLocalDateKey, shiftDateKey } from '../src/services/nutrition.js';
import { parseReportedWorkout } from '../src/services/reportedActivity.js';
import type { ActivityPreferences, MealPlanDay } from '../src/types/domain.js';

const totals = { calories: 420, proteinG: 25, carbsG: 53, fatG: 12, fiberG: 2 };
const prefs: ActivityPreferences = {
  preferred: ['swimming'], approved: ['swimming'], restrictions: 'Asthma, follow my clinician’s limits', noEquipment: true,
  poolAccess: true, lowImpact: true, maxMinutes: 15, maxIntensity: 'moderate'
};

function createApp(gemini = new GeminiService({})) {
  const repo = new MemoryRepository();
  const app = request(createApiApp({ repo, gemini, botToken: '', devUserId: '42', nodeEnv: 'test' }));
  return { app, repo, gemini };
}

describe('Dashboard logging and plan personalization', () => {
  it('uses one photo endpoint for both types and keeps workouts pending until confirmation', async () => {
    const { app, gemini } = createApp();
    const read = vi.spyOn(gemini, 'readLogPhoto').mockResolvedValueOnce({ kind: 'activity', reading: parseReportedWorkout('Swimming', '21:37', '120 kcal') })
      .mockResolvedValueOnce({ kind: 'food', estimate: { items: [{ name: 'Rice and tofu', portion: '1 plate', ...totals }], totals } });
    const imageBase64 = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(20)]).toString('base64');
    const workout = (await app.post('/api/logs/photo/auto').send({ imageBase64 }).expect(201)).body;
    expect(workout).toMatchObject({ kind: 'activity', draft: { status: 'pending', reportedDurationSeconds: 1297, caloriesBurned: 120 } });
    expect((await app.get('/api/dashboard').expect(200)).body.todayActivityTotals.caloriesBurned).toBe(0);
    await app.post(`/api/activities/${workout.draft.id}/confirm-photo`).expect(200);
    await app.post(`/api/activities/${workout.draft.id}/confirm-photo`).expect(200);
    expect((await app.get('/api/dashboard').expect(200)).body.todayActivityTotals).toMatchObject({ sessionsCount: 1, caloriesBurned: 120 });
    const food = (await app.post('/api/logs/photo/auto').send({ imageBase64 }).expect(201)).body;
    expect(food).toMatchObject({ kind: 'food', draft: { status: 'pending', totals } });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('uses saved activity limits and latest exercise duration, rejecting ineligible keys and excessive durations', async () => {
    const day = (activityKey: string, durationMin: number) => ({ text: JSON.stringify({ days: [{ isRestDay: false, activities: [
      { activityKey, title: 'Draft title', description: 'Use dumbbells', category: 'Strength', durationMin }
    ] }], summaryNote: 'AI note' }) });
    const generate = vi.fn().mockResolvedValueOnce(day('strength', 10)).mockResolvedValueOnce(day('swim_laps', 12))
      .mockResolvedValue(day('swim_laps', 16));
    const { app, repo, gemini } = createApp(new GeminiService({ client: { models: { generateContent: generate } } }));
    await app.get('/api/dashboard').expect(200);
    await app.patch('/api/profile/activity-preferences').send(prefs).expect(200);
    const saved = (await repo.getUser('42'))!;
    expect(saved.activityPreferences).toEqual(prefs);
    const dayKey = getLocalDateKey(new Date(), saved.timezone);
    await repo.createActivityLog('42', { telegramId: '42', dateKey: dayKey, loggedAt: new Date().toISOString(), source: 'webapp',
      name: 'Swim', intensity: 'moderate', durationMin: 11, caloriesBurned: 50, multiplier: 1, status: 'confirmed' });
    const progressSpy = vi.spyOn(gemini, 'generateActivityPlan');
    const { recentPlanningProgress } = await import('../src/services/planningProgress.js');
    const progress = await recentPlanningProgress(repo, saved);
    const result = await gemini.generateActivityPlan({ user: saved, language: 'id', daysCount: 1, restDayIndexes: [], progress });
    expect(result.days[0]).toMatchObject({ totalDurationMin: 12, activities: [{ title: 'Renang gaya bebas santai', intensity: 'moderate', description: '' }] });
    expect(result.summaryNote).toBe('');
    expect(generate.mock.calls[0][0].contents).toContain('Favor these eligible activities: swim_laps');
    expect(generate.mock.calls[0][0].contents).toContain('at or below 13 minutes');
    expect(generate.mock.calls[0][0].contents).not.toContain(prefs.restrictions);
    await expect(gemini.generateActivityPlan({ user: saved, language: 'id', daysCount: 1, restDayIndexes: [], progress })).rejects.toThrow();
    await expect(gemini.generateActivityPlan({ user: { ...saved, activityPreferences: { ...prefs, approved: [] } }, language: 'id' })).rejects.toThrow(/disetujui tenaga kesehatan/);
    expect(progressSpy).toHaveBeenCalledTimes(3);
    expect(generate).toHaveBeenCalledTimes(4);
  });

  it('passes confirmed progress to meal planning and finds logged plan entries saved on a different date', async () => {
    const { app, repo, gemini } = createApp();
    await app.get('/api/dashboard').expect(200);
    await app.patch('/api/profile/dietary-preferences').send({ dietaryPreferences: '', mealRegion: 'auto' }).expect(200);
    const profile = (await repo.getUser('42'))!;
    const today = getLocalDateKey(new Date(), profile.timezone);
    const yesterday = shiftDateKey(today, -1);
    const now = new Date().toISOString();
    await repo.createFoodLog('42', { telegramId: '42', dateKey: today, loggedAt: now, source: 'text', rawInput: 'Lunch',
      mealType: 'lunch', items: [], totals, multiplier: 1, status: 'confirmed' });
    const day: MealPlanDay = { dayLabel: 'Day 1', totalCalories: 420,
      meals: [{ mealType: 'lunch', title: 'Rice and tofu', description: '1 plate', ...totals }] };
    const generate = vi.spyOn(gemini, 'generateMealPlan').mockResolvedValue({ days: [day], summaryNote: '' });
    const { body: plan } = await app.post('/api/meal-plan').send({ period: 'daily' }).expect(201);
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({ user: expect.objectContaining({ targets: profile.targets, goal: profile.goal }),
      progress: expect.objectContaining({ todayFoodCalories: 420, todayFoodCount: 1 }) }));
    const planned = { planId: plan.id, dayIndex: 0, revision: 0, itemIndex: 0 };
    await app.post('/api/logs').send({ planned, dateKey: yesterday }).expect(201);
    const { body: dashboard } = await app.get('/api/dashboard').expect(200);
    expect(dashboard.selectedDateLogs).toHaveLength(1);
    expect(dashboard.loggedPlanEntries.meal).toEqual([planned]);
    await repo.appendChatMessage('42', { role: 'assistant', text: 'Saved chat reply', createdAt: now });
    expect((await app.get('/api/consult').expect(200)).body.messages).toMatchObject([{ role: 'assistant', text: 'Saved chat reply' }]);
  });
});
