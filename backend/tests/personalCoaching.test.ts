import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { formatWeeklyReviewHtml } from '../src/bot/handlers/weeklyReview.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { GeminiService } from '../src/services/gemini.js';
import { coachingOverview, decideCoachingAction, saveCoachingLunch } from '../src/services/personalCoaching.js';
import { generateAndSaveWeeklyReview } from '../src/services/weeklyReview.js';
import { defaultPersonalCoaching } from '../src/types/personalCoaching.js';
import type { FoodLog } from '../src/types/domain.js';

const totals = { calories: 480, proteinG: 24, carbsG: 54, fatG: 18, fiberG: 4 };
const beforeMonday = new Date('2026-12-13T16:45:00Z');
const afterMonday = new Date('2026-12-13T17:05:00Z');

async function setup() {
  const repo = new MemoryRepository();
  const gemini = new GeminiService({});
  const apiFor = (devUserId: string) => request(createApiApp({ repo, gemini, botToken: '123:fixture', devUserId, nodeEnv: 'test' }));
  const api = apiFor('42');
  await api.get('/api/dashboard').expect(200);
  const user = (await repo.getUser('42'))!;
  const food = (dateKey: string, patch: Partial<FoodLog> = {}) => repo.createFoodLog('42', {
    telegramId: '42', dateKey, loggedAt: `${dateKey}T06:00:00Z`, source: 'text', status: 'confirmed',
    mealType: 'lunch', multiplier: 1, rawInput: '', items: [{ name: 'Soup <example>', portion: '1 bowl', ...totals }], totals, ...patch
  });
  return { api, apiFor, repo, gemini, user, food };
}

describe('v1.4 personal coaching', () => {
  it('requires consent, isolates settings, and stops using deleted notes and superseded personalized replies', async () => {
    const { api, apiFor, gemini, repo } = await setup();
    const second = apiFor('99');
    await second.get('/api/dashboard').expect(200);
    const answer = vi.spyOn(gemini, 'answerNutritionQuestion').mockResolvedValue('Fixture reply');
    const note = { kind: 'memory', topic: 'equipment', note: 'One rice cooker' };
    await api.patch('/api/coaching/settings').send(note).expect(409);
    await api.patch('/api/coaching/settings').send({ kind: 'memory-consent', enabled: true }).expect(200);
    await api.patch('/api/coaching/settings').send(note).expect(200);
    await api.patch('/api/coaching/settings').send({ kind: 'memory', topic: 'budget', note: 'Under Rp30,000' }).expect(200);
    await api.patch('/api/coaching/settings').send({ kind: 'mode', mode: 'protein' }).expect(200);
    await api.patch('/api/coaching/settings').send({ kind: 'goal', days: 4 }).expect(200);
    await api.patch('/api/coaching/settings').send({ kind: 'mode', mode: 'unknown' }).expect(422);
    expect((await api.get('/api/dashboard').expect(200)).body.user.personalCoaching).toEqual({
      mode: 'protein', weeklyGoal: 4, challengeStarted: null
    });
    expect((await second.get('/api/coaching/settings').expect(200)).body.coaching)
      .toMatchObject({ memoryEnabled: false, memories: {}, mode: 'macros', weeklyGoal: null });
    await api.post('/api/consult').send({ question: 'Any quick dinner ideas?' }).expect(200);
    expect(answer.mock.calls[0][0].personalNotes).toEqual({ equipment: 'One rice cooker', budget: 'Under Rp30,000' });
    await api.patch('/api/coaching/settings').send({ ...note, note: null }).expect(200);
    await api.post('/api/consult').send({ question: 'What could I try next?' }).expect(200);
    expect(answer.mock.calls[1][0].personalNotes).toEqual({ budget: 'Under Rp30,000' });
    expect(answer.mock.calls[1][0].history.map((message) => message.role)).toEqual(['user']);
    await api.patch('/api/coaching/settings').send({ kind: 'memory-consent', enabled: false }).expect(200);
    expect((await repo.getUser('42'))?.personalCoaching)
      .toMatchObject({ memoryEnabled: false, memoryRevision: null, memories: {}, mode: 'protein', weeklyGoal: 4 });
    await api.post('/api/consult').send({ question: 'Can I add tofu?' }).expect(200);
    expect(answer.mock.calls[2][0].personalNotes).toBeUndefined();
    expect((await api.get('/api/consult').expect(200)).body.messages).toHaveLength(6);
  });

  it('counts a repeated lunch across distinct days and saves exactly one favorite on retry', async () => {
    const { repo, user, food } = await setup();
    await food('2026-12-09');
    await food('2026-12-09');
    await food('2026-12-10');
    await food('2026-12-11', { status: 'pending' });
    await food('2026-12-11', { items: [{ name: 'Soup <example>', portion: '2 bowls', ...totals }] });
    expect((await coachingOverview(repo, user, beforeMonday)).currentWeek.action.kind).toBe('log-meal');
    await food('2026-12-12');
    const view = await coachingOverview(repo, user, beforeMonday);
    expect(view.currentWeek).toMatchObject({ action: { kind: 'save-lunch' }, repeatLunch: { days: 3 } });
    const action = view.currentWeek.action;
    if (action.kind !== 'save-lunch') throw new Error('missing lunch');
    const updated = await decideCoachingAction(repo, user, 'accepted', action.logId, beforeMonday);
    expect(updated).toBeTruthy();
    const [first, retry] = await Promise.all([saveCoachingLunch(repo, user, beforeMonday), saveCoachingLunch(repo, user, beforeMonday)]);
    expect(first?.items[0].portion).toBe('1 bowl');
    expect(first).toEqual(retry);
    expect(await repo.listSavedMeals(user.telegramId)).toHaveLength(1);
    expect((await coachingOverview(repo, updated!, afterMonday)).followUp).toEqual({ kind: 'save-lunch', recorded: true });
  });

  it('persists a skip for the local week and follows through using confirmed entries after acceptance', async () => {
    const { repo, user, food } = await setup();
    const friday = new Date('2026-12-11T01:00:00Z');
    await decideCoachingAction(repo, user, 'skipped', 'log-meal', friday);
    expect(await decideCoachingAction(repo, user, 'accepted', 'log-meal', beforeMonday)).toBeNull();
    const skipped = (await repo.getUser('42'))!;
    expect((await coachingOverview(repo, skipped, beforeMonday)).currentWeek.decision?.state).toBe('skipped');
    const accepted = await decideCoachingAction(repo, user, 'accepted', 'log-meal', afterMonday);
    expect(accepted).toBeTruthy();
    const nextReview = new Date('2026-12-21T07:00:00Z');
    await food('2026-12-14', { loggedAt: '2026-12-13T17:01:00Z' });
    await food('2026-12-15', { status: 'pending' });
    expect((await coachingOverview(repo, accepted!, nextReview)).followUp).toEqual({ kind: 'log-meal', recorded: false });
    await food('2026-12-18');
    expect((await coachingOverview(repo, accepted!, nextReview)).followUp).toEqual({ kind: 'log-meal', recorded: true });
  });

  it('labels a sparse diary, measures monthly milestones without a streak, and escapes Telegram text', async () => {
    const { repo, user, food } = await setup();
    await food('2026-11-03');
    await food('2026-11-28');
    await food('2026-12-04');
    await repo.saveDiaryDay(user.telegramId, { dateKey: '2026-11-03', status: 'partial', skipped: [] });
    await repo.saveDiaryDay(user.telegramId, { dateKey: '2026-12-13', status: 'partial', skipped: [] });
    const profile = { ...user, language: 'en' as const, personalCoaching: {
      ...defaultPersonalCoaching(), challengeStarted: '2026-12-13', weeklyGoal: 3
    } };
    const overview = await coachingOverview(repo, profile, beforeMonday);
    expect(overview).toMatchObject({
      currentWeek: { loggedDays: 0, reviewedDay: true }, returning: true,
      currentMonth: { loggedDays: 1, milestone: 1 },
      lastMonth: { start: '2026-11-01', end: '2026-11-30', loggedDays: 2, reviewedDays: 1 }
    });
    const { review, created } = await generateAndSaveWeeklyReview(repo, profile, beforeMonday);
    expect(created).toBe(true);
    expect(review.stats.daysLogged).toBe(0);
    expect(review.summary).toContain('No meals were logged');
    expect(formatWeeklyReviewHtml(review, profile, overview)).toContain('at least 5 complete days');
    await Promise.all(['2026-12-10', '2026-12-11', '2026-12-12'].map((date) => food(date)));
    expect(formatWeeklyReviewHtml(review, profile, await coachingOverview(repo, profile, beforeMonday))).toContain('Soup &lt;example&gt;');
  });
});
