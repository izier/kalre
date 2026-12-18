import { describe, expect, it } from 'vitest';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { processDueReminders, processDueWeeklyReviews, scheduledAccess } from '../src/scheduler/jobs.js';
import type { UserProfile } from '../src/types/domain.js';

function makeUser(): UserProfile {
  return {
    telegramId: '777',
    telegramChatStarted: true,
    language: 'id',
    timezone: 'Asia/Jakarta',
    age: 30, gender: 'male', heightCm: 172, weightKg: 70, activityLevel: 'light', goal: 'lose',
    targets: {
      method: 'eer-2023',
      bmr: 1600,
      tdee: 2200,
      calories: 1800,
      proteinG: 120,
      carbsG: 190,
      fatG: 55,
      fiberG: 25
    },
    reminders: {
      enabled: true,
      breakfast: '07:30',
      lunch: '12:30',
      dinner: '19:00',
      eveningCheckin: '21:00',
      weeklyReviewDay: 0, // Sunday
      weeklyReviewTime: '20:00',
      lastSent: {}
    },
    onboardingStep: 'done',
    chatMode: 'default',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z'
  };
}

describe('scheduler jobs', () => {
  it('skips migrated profiles until they start the Kalre bot', async () => {
    const repo = new MemoryRepository();
    const profile = makeUser();
    delete profile.telegramChatStarted;
    await repo.upsertUser(profile);
    const send = async () => { throw new Error('Unenrolled profile received a message'); };
    expect(await processDueReminders(repo, send, new Date('2026-12-07T00:32:00Z'))).toBe(0);
    expect(await processDueWeeklyReviews(repo, send, new Date('2026-12-06T13:02:00Z'))).toBe(0);
    expect((await repo.getUser('777'))?.reminders).toEqual(profile.reminders);
  });
  it('sends due meal reminder once and deduplicates repeat runs', async () => {
    const repo = new MemoryRepository();
    await repo.upsertUser(makeUser());

    const sent: Array<{ id: string; html: string }> = [];
    // 07:32 Asia/Jakarta = 00:32 UTC
    const now = new Date('2026-12-07T00:32:00Z');

    const first = await processDueReminders(
      repo,
      async (id, html) => {
        sent.push({ id, html });
      },
      now
    );
    expect(first).toBe(1);
    expect(sent).toHaveLength(1);

    const second = await processDueReminders(
      repo,
      async (id, html) => {
        sent.push({ id, html });
      },
      now
    );
    expect(second).toBe(0);
    expect(sent).toHaveLength(1);
  });

  it('includes a logged calorie and protein balance in a missed lunch reminder and stops after expiry', async () => {
    const repo = new MemoryRepository();
    const user = makeUser();
    await repo.upsertUser(user);
    const record = { id: 'id_777', telegramId: '777', source: 'trial', status: 'active', expiresAt: '2090-01-01T00:00:00Z',
      createdAt: user.createdAt, updatedAt: user.updatedAt } as const;
    await repo.upsertAllowedUser(record);
    await repo.createFoodLog('777', {
      telegramId: '777', dateKey: '2026-12-07', loggedAt: '2026-12-07T00:10:00Z', source: 'text', mealType: 'breakfast', rawInput: 'roti',
      items: [], totals: { calories: 250, proteinG: 8, carbsG: 40, fatG: 6, fiberG: 2 }, multiplier: 1, status: 'confirmed'
    });
    const messages: string[] = [];
    const send = async (_id: string, html: string) => { messages.push(html); };
    const eligible = scheduledAccess(repo, [], 'invite_only');
    expect(await processDueReminders(repo, send, new Date('2026-12-07T05:32:00Z'), eligible)).toBe(1);
    expect(messages[0]).toContain('1550 kkal');
    expect(messages[0]).toContain('112 g protein');
    expect(messages[0]).toContain('/canieat');
    await repo.upsertAllowedUser({ ...record, expiresAt: '2000-01-01T00:00:00Z' });
    expect(await processDueReminders(repo, send, new Date('2026-12-07T12:02:00Z'), eligible)).toBe(0);
  });

  it('skips meal reminder if user already logged that meal', async () => {
    const repo = new MemoryRepository();
    await repo.upsertUser(makeUser());
    await repo.createFoodLog('777', {
      telegramId: '777',
      dateKey: '2026-12-07',
      loggedAt: '2026-12-07T00:10:00Z',
      source: 'text',
      mealType: 'breakfast',
      rawInput: 'roti',
      items: [],
      totals: { calories: 250, proteinG: 8, carbsG: 40, fatG: 6, fiberG: 2 },
      multiplier: 1,
      status: 'confirmed'
    });

    const sent: string[] = [];
    const count = await processDueReminders(
      repo,
      async (_id, html) => {
        sent.push(html);
      },
      new Date('2026-12-07T00:32:00Z')
    );
    expect(count).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it('sends weekly review on Sunday at 20:00 Asia/Jakarta once', async () => {
    const repo = new MemoryRepository();
    await repo.upsertUser(makeUser());
    const sent: string[] = [];
    // 2026-12-06 is Sunday; 20:02 Asia/Jakarta = 13:02 UTC
    const sundayEvening = new Date('2026-12-06T13:02:00Z');

    const first = await processDueWeeklyReviews(
      repo,
      async (_id, html) => {
        sent.push(html);
      },
      sundayEvening
    );
    expect(first).toBe(1);

    const second = await processDueWeeklyReviews(
      repo,
      async (_id, html) => {
        sent.push(html);
      },
      sundayEvening
    );
    expect(second).toBe(0);
  });

  it('runs weekly reminders independently and prevents concurrent delivery of the same review', async () => {
    const repo = new MemoryRepository();
    const user = makeUser();
    await repo.upsertUser({ ...user, reminders: { ...user.reminders, enabled: false, weeklyEnabled: true } });
    const at = new Date('2026-12-06T13:02:00Z');
    const sent: string[] = [];
    const send = async (_id: string, html: string) => { sent.push(html); };
    const counts = await Promise.all([processDueWeeklyReviews(repo, send, at), processDueWeeklyReviews(repo, send, at)]);
    expect(counts.sort()).toEqual([0, 1]);
    expect(sent).toHaveLength(1);
    expect(await processDueReminders(repo, send, at)).toBe(0);
    await repo.updateCoaching(user.telegramId, (current) => ({
      reminders: { ...current.reminders, enabled: true, weeklyEnabled: false }
    }));
    expect(await processDueWeeklyReviews(repo, send, new Date('2026-12-13T13:02:00Z'))).toBe(0);
  });

  it('retries a failed weekly delivery and leaves daily settings intact', async () => {
    const repo = new MemoryRepository();
    const user = makeUser();
    await repo.upsertUser(user);
    const first = new Date('2026-12-06T13:00:00Z');
    const retry = new Date('2026-12-06T13:05:00Z');
    expect(await processDueWeeklyReviews(repo, async () => false, first)).toBe(0);
    expect(await processDueWeeklyReviews(repo, async () => true, retry)).toBe(1);
    expect((await repo.getUser(user.telegramId))?.reminders).toMatchObject({
      enabled: user.reminders.enabled, weeklyClaim: null,
      breakfast: user.reminders.breakfast, lastSent: { weeklyReview: '2026-12-06' }
    });
    const monday = new Date('2026-12-07T13:00:00Z');
    const tuesday = new Date('2026-12-08T13:00:00Z');
    await repo.updateCoaching(user.telegramId, (current) => ({ reminders: { ...current.reminders, weeklyReviewDay: 1 } }));
    expect(await processDueWeeklyReviews(repo, async () => true, monday)).toBe(1);
    await repo.updateCoaching(user.telegramId, (current) => ({ reminders: { ...current.reminders, weeklyReviewDay: 2 } }));
    expect(await processDueWeeklyReviews(repo, async () => true, tuesday)).toBe(0);
  });
});
