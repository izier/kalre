import type { Update } from 'grammy/types';
import { describe, expect, it, vi } from 'vitest';
import { createKalreBot } from '../src/bot/index.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { enDict } from '../src/i18n/en.js';
import { idDict } from '../src/i18n/id.js';
import { createAccountLinkChallenge } from '../src/services/accountLink.js';
import { AiQuotaExceededError } from '../src/services/aiQuota.js';
import { EvidenceInputError } from '../src/services/evidence.js';
import { GeminiService } from '../src/services/gemini.js';
import { goalTargetMessage } from '../src/services/goalTarget.js';
import { calculateDailyTargets, DEFAULT_TIMEZONE, getLocalDateKey, shiftDateKey } from '../src/services/nutrition.js';
import type { Language, UserProfile } from '../src/types/domain.js';

const BOT_TOKEN = '123456:M2-TEST-TOKEN';

function setupBot(options?: { gemini?: GeminiService }) {
  const repo = new MemoryRepository();
  const gemini = options?.gemini ?? new GeminiService({});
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
    return { ok: true, result: { message_id: calls.length } as never };
  });

  let seq = 0;
  const fromUser = (id: number, languageCode?: string) => ({
    id,
    is_bot: false,
    first_name: 'Test',
    ...(languageCode !== undefined ? { language_code: languageCode } : {})
  });
  const privateChat = (id: number) => ({ type: 'private' as const, id, first_name: 'Test' });

  const sendText = async (userId: number, text: string, languageCode?: string) => {
    const firstWord = text.split(' ')[0] ?? '';
    const isCommand = text.startsWith('/');
    const update: Update = {
      update_id: ++seq,
      message: {
        message_id: seq,
        date: 1,
        from: fromUser(userId, languageCode),
        chat: privateChat(userId),
        text,
        ...(isCommand ? { entities: [{ type: 'bot_command', offset: 0, length: firstWord.length }] } : {})
      }
    };
    await bot.handleUpdate(update);
  };

  const tapCallback = async (userId: number, data: string, languageCode?: string) => {
    const update: Update = {
      update_id: ++seq,
      callback_query: {
        id: `cb-${seq}`,
        from: fromUser(userId, languageCode),
        chat_instance: 'priv',
        message: { message_id: seq, date: 1, chat: privateChat(userId), text: 'Prompt' },
        data
      }
    };
    await bot.handleUpdate(update);
  };

  return { repo, bot, gemini, calls, sendText, tapCallback };
}

async function seedCompletedUser(
  repo: MemoryRepository,
  telegramId: string,
  language: Language = 'id'
): Promise<UserProfile> {
  const now = new Date().toISOString();
  const measurements = {
    age: 28,
    gender: 'male' as const,
    heightCm: 175,
    weightKg: 72,
    activityLevel: 'moderate' as const,
    goal: 'maintain' as const
  };
  const profile: UserProfile = {
    telegramId,
    firstName: 'Budi',
    language,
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
  };
  return repo.upsertUser(profile);
}

describe('Milestone M2 bot handler regressions', () => {
  it('honors English language_code on /start while defaulting others to Indonesian', async () => {
    const { repo, calls, sendText } = setupBot();

    await sendText(1001, '/start', 'en-US');
    const enUser = await repo.getUser('1001');
    expect(enUser?.language).toBe('en');
    expect(calls.at(-1)?.payload.text).toContain('Welcome to <b>Kalre</b>');

    await sendText(1002, '/start', 'id');
    const idUser = await repo.getUser('1002');
    expect(idUser?.language).toBe('id');
    expect(calls.at(-1)?.payload.text).toContain('Selamat datang di <b>Kalre</b>');

    await sendText(1003, '/start');
    expect((await repo.getUser('1003'))?.language).toBe('id');
  });

  it('distinguishes activityLight vs activityModerate in both languages and includes ob:act:moderate between them', async () => {
    expect(Object.keys(enDict).sort()).toEqual(Object.keys(idDict).sort());
    expect(enDict.activityLight).not.toBe(enDict.activityModerate);
    expect(idDict.activityLight).not.toBe(idDict.activityModerate);

    const { calls, sendText, tapCallback } = setupBot();
    await sendText(1010, '/start', 'en');
    await tapCallback(1010, 'ob:lang:en', 'en');
    await tapCallback(1010, 'ob:gender:male', 'en');
    await sendText(1010, '27', 'en');
    await sendText(1010, '175', 'en');
    await sendText(1010, '70', 'en');
    await sendText(1010, '65', 'en');

    const activityReply = calls.at(-1);
    expect(activityReply?.method).toBe('sendMessage');
    const keyboard = (activityReply?.payload.reply_markup as { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> }).inline_keyboard;
    const callbackOrder = keyboard.flat().map((btn) => btn.callback_data);
    expect(callbackOrder).toEqual([
      'ob:act:sedentary',
      'ob:act:light',
      'ob:act:moderate',
      'ob:act:active',
      'ob:act:very_active'
    ]);
    const labels = keyboard.flat().map((btn) => btn.text);
    expect(labels[1]).toBe(enDict.activityLight);
    expect(labels[2]).toBe(enDict.activityModerate);
  });

  it('blocks onboarding completion on goalTargetConflict, prompts target re-entry or maintenance, and completes after resolution', async () => {
    const { repo, calls, sendText, tapCallback } = setupBot();

    await sendText(1020, '/start', 'en');
    await tapCallback(1020, 'ob:lang:en', 'en');
    await tapCallback(1020, 'ob:gender:female', 'en');
    await sendText(1020, '26', 'en');
    await sendText(1020, '165', 'en');
    await sendText(1020, '70', 'en');
    await sendText(1020, '80', 'en'); // higher than 70 kg
    await tapCallback(1020, 'ob:act:moderate', 'en');

    // Selecting 'lose' with targetWeightKg 80 > 70 must trigger goalTargetConflict
    await tapCallback(1020, 'ob:goal:lose', 'en');
    let user = await repo.getUser('1020');
    expect(user?.onboardingStep).toBe('target_weight');
    const conflictEdit = calls.at(-1);
    expect(conflictEdit?.method).toBe('editMessageText');
    expect(conflictEdit?.payload.text).toContain(goalTargetMessage('lose', 'en'));
    const maintainButtons = (conflictEdit?.payload.reply_markup as { inline_keyboard: Array<Array<{ callback_data: string }>> }).inline_keyboard.flat();
    expect(maintainButtons.some((btn) => btn.callback_data === 'ob:goal:maintain')).toBe(true);

    // Tapping ob:goal:maintain resolves conflict and moves to preferences -> done
    await tapCallback(1020, 'ob:goal:maintain', 'en');
    expect((await repo.getUser('1020'))?.onboardingStep).toBe('preferences');
    await tapCallback(1020, 'ob:skip_pref', 'en');
    user = await repo.getUser('1020');
    expect(user?.onboardingStep).toBe('done');
    expect(user?.goal).toBe('maintain');

    // Also verify finishOnboarding guard when preferences step is reached with conflicted goal/target
    await repo.updateUser('1020', {
      goal: 'gain',
      weightKg: 70,
      targetWeightKg: 60,
      onboardingStep: 'preferences'
    });
    await tapCallback(1020, 'ob:skip_pref', 'en');
    user = await repo.getUser('1020');
    expect(user?.onboardingStep).toBe('target_weight');
    const finishConflict = calls.at(-1);
    expect(finishConflict?.payload.text).toContain(goalTargetMessage('gain', 'en'));
  });

  it('surfaces AiQuotaExceededError and EvidenceInputError on /weekly and /insight', async () => {
    const gemini = new GeminiService({});
    const quotaError = new AiQuotaExceededError({
      message: 'Trial AI limit reached for /weekly and /insight',
      reason: 'trial_limit',
      remaining: 0,
      limit: 15,
      isTrial: true
    });
    const evidenceError = new EvidenceInputError('Insufficient evidence data for coaching.');

    const weeklySpy = vi.spyOn(gemini, 'generateWeeklyCoachingInsight')
      .mockRejectedValueOnce(quotaError)
      .mockRejectedValueOnce(evidenceError);
    const insightSpy = vi.spyOn(gemini, 'generateDailyInsight')
      .mockRejectedValueOnce(quotaError)
      .mockRejectedValueOnce(evidenceError);

    const { repo, calls, sendText } = setupBot({ gemini });
    await seedCompletedUser(repo, '1030', 'en');

    // Seed 5 complete diary days with meals so /weekly calls generateWeeklyCoachingInsight
    const todayKey = getLocalDateKey(new Date(), DEFAULT_TIMEZONE);
    for (let i = 0; i < 5; i += 1) {
      const dateKey = shiftDateKey(todayKey, -i);
      await repo.saveDiaryDay('1030', { dateKey, status: 'complete', skipped: [] });
      await repo.createFoodLog('1030', {
        telegramId: '1030',
        dateKey,
        loggedAt: `${dateKey}T12:00:00.000Z`,
        source: 'text',
        mealType: 'lunch',
        rawInput: 'chicken rice',
        items: [{ name: 'Chicken rice', portion: '1 plate', calories: 550, proteinG: 30, carbsG: 65, fatG: 15, fiberG: 2 }],
        totals: { calories: 550, proteinG: 30, carbsG: 65, fatG: 15, fiberG: 2 },
        multiplier: 1,
        status: 'confirmed'
      });
    }

    await sendText(1030, '/weekly', 'en');
    expect(weeklySpy).toHaveBeenCalledTimes(1);
    expect(calls.at(-1)?.payload.text).toBe(quotaError.message);

    await sendText(1030, '/weekly', 'en');
    expect(weeklySpy).toHaveBeenCalledTimes(2);
    expect(calls.at(-1)?.payload.text).toBe(evidenceError.message);

    await sendText(1030, '/insight', 'en');
    expect(insightSpy).toHaveBeenCalledTimes(1);
    expect(calls.at(-1)?.method).toBe('editMessageText');
    expect(calls.at(-1)?.payload.text).toBe(quotaError.message);

    await sendText(1030, '/insight', 'en');
    expect(insightSpy).toHaveBeenCalledTimes(2);
    expect(calls.at(-1)?.method).toBe('editMessageText');
    expect(calls.at(-1)?.payload.text).toBe(evidenceError.message);
  });

  it('persists insight language and invalidates /insight cache on language change or historical flag', async () => {
    const gemini = new GeminiService({});
    const insightSpy = vi.spyOn(gemini, 'generateDailyInsight')
      .mockImplementation(async ({ language }) => ({
        headline: language === 'id' ? 'Ringkasan ID' : 'Summary EN',
        feedback: language === 'id' ? 'Umpan balik ID' : 'Feedback EN',
        suggestions: [language === 'id' ? 'Saran ID' : 'Suggestion EN']
      }));

    const { repo, calls, sendText } = setupBot({ gemini });
    await seedCompletedUser(repo, '1040', 'id');
    const todayKey = getLocalDateKey(new Date(), DEFAULT_TIMEZONE);

    // 1. First /insight generates in Indonesian and persists language: 'id'
    await sendText(1040, '/insight', 'id');
    expect(insightSpy).toHaveBeenCalledTimes(1);
    const savedId = await repo.getDailyInsight('1040', todayKey);
    expect(savedId?.language).toBe('id');
    expect(calls.at(-1)?.payload.text).toContain('Ringkasan ID');

    // 2. Second /insight with same language & !historical uses cache
    await sendText(1040, '/insight', 'id');
    expect(insightSpy).toHaveBeenCalledTimes(1);

    // 3. Switch language to 'en' -> invalidates cache and regenerates in English
    await repo.updateUser('1040', { language: 'en' });
    await sendText(1040, '/insight', 'en');
    expect(insightSpy).toHaveBeenCalledTimes(2);
    const savedEn = await repo.getDailyInsight('1040', todayKey);
    expect(savedEn?.language).toBe('en');
    expect(calls.at(-1)?.payload.text).toContain('Summary EN');

    // 4. Historical cached entry is invalidated for today's /insight
    await repo.saveDailyInsight('1040', todayKey, {
      ...savedEn!,
      historical: true
    });
    await sendText(1040, '/insight', 'en');
    expect(insightSpy).toHaveBeenCalledTimes(3);
  });

  it('references Settings > Account & Sign-in (Pengaturan > Akun & Metode Masuk) in lk1_ linking copy', async () => {
    const { repo, calls, sendText } = setupBot();
    const challenge = createAccountLinkChallenge(BOT_TOKEN, 'web_user_1');

    await seedCompletedUser(repo, '1050', 'id');
    await sendText(1050, `/start ${challenge.challenge}`, 'id');
    const idText = String(calls.at(-1)?.payload.text ?? '');
    expect(idText).toContain('Pengaturan > Akun & Metode Masuk');
    expect(idText).not.toContain('Langganan');

    await repo.updateUser('1050', { language: 'en' });
    await sendText(1050, `/start ${challenge.challenge}`, 'en');
    const enText = String(calls.at(-1)?.payload.text ?? '');
    expect(enText).toContain('Settings > Account & Sign-in');
    expect(enText).not.toContain('Membership');
  });

  it('localizes kcal vs kkal in repeatMeal preview and logged confirmations', async () => {
    const { repo, calls, sendText, tapCallback } = setupBot();
    await seedCompletedUser(repo, '1060', 'id');

    const meal = await repo.putSavedMeal('1060', {
      id: 'saved-nasi-goreng',
      name: 'Nasi Goreng',
      vendor: 'Warung',
      mealType: 'lunch',
      items: [{ name: 'Nasi Goreng', portion: '1 piring', calories: 520, proteinG: 18, carbsG: 65, fatG: 20, fiberG: 3 }],
      totals: { calories: 520, proteinG: 18, carbsG: 65, fatG: 20, fiberG: 3 },
      updatedAt: new Date().toISOString()
    });

    await sendText(1060, '/repeat', 'id');
    const repeatMsg = calls.at(-1);
    const firstBtn = (repeatMsg?.payload.reply_markup as { inline_keyboard: Array<Array<{ callback_data: string }>> }).inline_keyboard[0]?.[0];
    expect(firstBtn?.callback_data).toMatch(/^rt:p:s:/);

    await tapCallback(1060, firstBtn!.callback_data, 'id');
    const previewId = calls.at(-1);
    expect(previewId?.payload.text).toContain('520 kkal');
    expect(previewId?.payload.text).not.toContain('520 kcal');
    const confirmBtnId = (previewId?.payload.reply_markup as { inline_keyboard: Array<Array<{ callback_data: string }>> }).inline_keyboard[0]?.[0];

    await tapCallback(1060, confirmBtnId!.callback_data, 'id');
    expect(calls.at(-1)?.payload.text).toContain('520 kkal');
    expect(calls.at(-1)?.payload.text).not.toContain('520 kcal');

    // Switch to English and verify kcal
    await repo.updateUser('1060', { language: 'en' });
    await tapCallback(1060, firstBtn!.callback_data, 'en');
    const previewEn = calls.at(-1);
    expect(previewEn?.payload.text).toContain('520 kcal');
    const confirmBtnEn = (previewEn?.payload.reply_markup as { inline_keyboard: Array<Array<{ callback_data: string }>> }).inline_keyboard[0]?.[0];

    await tapCallback(1060, confirmBtnEn!.callback_data, 'en');
    expect(calls.at(-1)?.payload.text).toContain('520 kcal');
    expect(meal?.id).toBeTruthy();
  });

  it('localizes reminder slot labels in /settime confirmation messages', async () => {
    const { repo, calls, sendText } = setupBot();
    await seedCompletedUser(repo, '1070', 'id');

    const idSlots: Array<[string, string]> = [
      ['breakfast', 'Sarapan'],
      ['lunch', 'Makan siang'],
      ['dinner', 'Makan malam'],
      ['evening', 'Cek malam'],
      ['weekly', 'Ulasan mingguan']
    ];
    for (const [slot, expected] of idSlots) {
      await sendText(1070, `/settime ${slot} 08:15`, 'id');
      const replyText = String(calls.at(-1)?.payload.text ?? '');
      expect(replyText).toContain(`<b>${expected}</b>`);
      expect(replyText).not.toContain(`<b>${slot}</b>`);
    }

    await repo.updateUser('1070', { language: 'en' });
    const enSlots: Array<[string, string]> = [
      ['breakfast', 'Breakfast'],
      ['lunch', 'Lunch'],
      ['dinner', 'Dinner'],
      ['evening', 'Evening check-in'],
      ['weekly', 'Weekly review']
    ];
    for (const [slot, expected] of enSlots) {
      await sendText(1070, `/settime ${slot} 09:30`, 'en');
      const replyText = String(calls.at(-1)?.payload.text ?? '');
      expect(replyText).toContain(`<b>${expected}</b>`);
    }
  });
});
