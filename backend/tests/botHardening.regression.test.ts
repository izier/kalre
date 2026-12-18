import type { Update } from 'grammy/types';
import { describe, expect, it, vi } from 'vitest';
import { createKalreBot } from '../src/bot/index.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { GeminiService } from '../src/services/gemini.js';
import { calculateDailyTargets, DEFAULT_TIMEZONE, getLocalDateKey } from '../src/services/nutrition.js';
import type { UserProfile } from '../src/types/domain.js';

const BOT_TOKEN = '123456:BOT-HARDEN-TEST';

function setupBot(options?: { failEditMessageText?: boolean }) {
  const repo = new MemoryRepository();
  const gemini = new GeminiService({});
  const bot = createKalreBot({
    botToken: BOT_TOKEN,
    repo,
    gemini,
    webappUrl: 'https://kalre.web.app',
    adminIds: [],
    defaultAccessMode: 'open',
    starsProPrice: 150,
    starsProDays: 30
  });
  bot.botInfo = {
    id: 999,
    is_bot: true,
    first_name: 'Kalre',
    username: 'kalre_test_bot',
    can_join_groups: false,
    can_read_all_group_messages: false,
    supports_guest_queries: false,
    supports_inline_queries: false,
    needs_inline_query_location: false,
    can_connect_to_business: false,
    has_main_web_app: true,
    has_topics_enabled: false,
    has_topic_sidebar: false,
    allows_users_to_create_topics: false,
    can_manage_bots: false,
    supports_join_request_queries: false
  };

  const calls: Array<{ method: string; payload: Record<string, unknown> }> = [];
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    if (options?.failEditMessageText && method === 'editMessageText') {
      throw new Error('Bad Request: message to edit not found');
    }
    return { ok: true, result: { message_id: calls.length } as never };
  });

  const now = new Date().toISOString();
  const measurements = {
    age: 28,
    gender: 'male' as const,
    heightCm: 175,
    weightKg: 72,
    activityLevel: 'moderate' as const,
    goal: 'maintain' as const
  };
  const seedUser = async (telegramId = '1001'): Promise<UserProfile> => repo.upsertUser({
    telegramId,
    firstName: 'Budi',
    language: 'en',
    timezone: DEFAULT_TIMEZONE,
    ...measurements,
    targets: calculateDailyTargets(measurements),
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
    createdAt: now,
    updatedAt: now
  });

  return { repo, bot, gemini, calls, seedUser };
}

describe('Cycle 4 Telegram bot hardening', () => {
  it('skips 7-day range queries when replying to an explicit non-bot message', async () => {
    const { repo, bot, gemini, seedUser } = setupBot();
    await seedUser('1001');
    const foodSpy = vi.spyOn(repo, 'listFoodLogsByDateRange');
    const actSpy = vi.spyOn(repo, 'listActivityLogsByDateRange');
    vi.spyOn(gemini, 'classifyTextIntent').mockResolvedValue({
      intent: 'question',
      confidence: 0.9
    } as never);
    vi.spyOn(gemini, 'answerNutritionQuestion').mockResolvedValue('Aim for balanced protein and fiber.');

    const update: Update = {
      update_id: 1,
      message: {
        message_id: 10,
        date: 1,
        from: { id: 1001, is_bot: false, first_name: 'Budi' },
        chat: { type: 'private', id: 1001, first_name: 'Budi' },
        text: 'What should I eat next?',
        reply_to_message: {
          message_id: 5,
          date: 1,
          from: { id: 1001, is_bot: false, first_name: 'Budi' },
          chat: { type: 'private', id: 1001, first_name: 'Budi' },
          text: 'Earlier note'
        }
      }
    };

    await bot.handleUpdate(update);
    const pendingFoodRangeCalls = foodSpy.mock.calls.filter((args) => args[3] === false);
    expect(pendingFoodRangeCalls).toHaveLength(0);
    expect(actSpy).not.toHaveBeenCalled();
  });

  it('still triggers food revision lookup when replying to a bot card', async () => {
    const { repo, bot, gemini, seedUser } = setupBot();
    await seedUser('1001');
    const todayKey = getLocalDateKey(new Date(), DEFAULT_TIMEZONE);
    await repo.createFoodLog('1001', {
      telegramId: '1001',
      dateKey: todayKey,
      mealType: 'lunch',
      sourceType: 'text',
      rawInput: 'grilled chicken',
      items: [{
        name: 'grilled chicken',
        portion: '1 portion',
        grams: 150,
        calories: 250,
        proteinG: 30,
        carbsG: 0,
        fatG: 14,
        fiberG: 0,
        sugarG: 0
      }],
      totals: { calories: 250, proteinG: 30, carbsG: 0, fatG: 14, fiberG: 0, sugarG: 0 },
      multiplier: 1,
      status: 'pending',
      confidence: 'medium',
      loggedAt: new Date().toISOString(),
      messageId: 77
    });

    const foodSpy = vi.spyOn(repo, 'listFoodLogsByDateRange');
    const refineSpy = vi.spyOn(gemini, 'refineFoodEstimate').mockResolvedValue({
      mealTypeSuggestion: 'lunch',
      items: [{
        name: 'grilled chicken',
        portion: '2 portions',
        grams: 300,
        calories: 500,
        proteinG: 60,
        carbsG: 0,
        fatG: 28,
        fiberG: 0,
        sugarG: 0
      }],
      totals: { calories: 500, proteinG: 60, carbsG: 0, fatG: 28, fiberG: 0, sugarG: 0 },
      confidence: 'medium',
      aiNote: 'Updated to 2 portions'
    } as never);

    const update: Update = {
      update_id: 2,
      message: {
        message_id: 78,
        date: 2,
        from: { id: 1001, is_bot: false, first_name: 'Budi' },
        chat: { type: 'private', id: 1001, first_name: 'Budi' },
        text: 'make it 2 portions',
        reply_to_message: {
          message_id: 77,
          date: 1,
          from: { id: 999, is_bot: true, first_name: 'Kalre' },
          chat: { type: 'private', id: 1001, first_name: 'Budi' },
          text: 'Estimate card'
        }
      }
    };

    await bot.handleUpdate(update);
    expect(foodSpy).toHaveBeenCalledTimes(1);
    expect(refineSpy).toHaveBeenCalledTimes(1);
  });

  it('falls back to ctx.reply on mealCheck error when editing the status message fails', async () => {
    const { bot, calls, seedUser } = setupBot({ failEditMessageText: true });
    await seedUser('1001');

    const overlong = 'x'.repeat(510);
    const update: Update = {
      update_id: 3,
      message: {
        message_id: 90,
        date: 3,
        from: { id: 1001, is_bot: false, first_name: 'Budi' },
        chat: { type: 'private', id: 1001, first_name: 'Budi' },
        text: `/canieat ${overlong}`,
        entities: [{ type: 'bot_command', offset: 0, length: 8 }]
      }
    };

    await bot.handleUpdate(update);
    const sendMessages = calls.filter((c) => c.method === 'sendMessage');
    expect(sendMessages.length).toBeGreaterThanOrEqual(2);
    expect(String(sendMessages.at(-1)?.payload.text)).toContain('Send a dish and serving size');
  });
});
