import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { createKalreBot } from '../src/bot/index.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { accountLinkDocId, defaultAccountId } from '../src/services/accountLink.js';
import { GeminiService } from '../src/services/gemini.js';
import { buildComparisonCopy, comparisonMealChoice, rankChoices } from '../src/services/mealDecisions.js';
import { calculateDailyTargets, DEFAULT_TIMEZONE, getLocalDateKey } from '../src/services/nutrition.js';
import type { UserProfile } from '../src/types/domain.js';
import {
  clearDemoHandoff,
  readDemoHandoff,
  saveDemoHandoff
} from '../../webapp/src/utils/demoHandoff.js';
import {
  hasSavedLocalThemeOverride,
  initTelegramMiniApp,
  syncTelegramBackButton,
  triggerTelegramHaptic,
  type TelegramWebApp
} from '../../webapp/src/utils/telegram.js';

const BOT_TOKEN = '123456:CHALLENGER-TEST-TOKEN';

function makeBot(repo: MemoryRepository, adminIds: string[] = [], defaultAccessMode: 'invite_only' | 'open' = 'invite_only') {
  const gemini = new GeminiService({});
  const bot = createKalreBot({
    botToken: BOT_TOKEN,
    repo,
    gemini,
    webappUrl: 'https://kalre.web.app',
    adminIds,
    defaultAccessMode,
    starsProPrice: 49,
    starsProDays: 30
  });
  bot.botInfo = {
    id: 777,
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
  const apiCalls: Array<{ method: string; payload: Record<string, unknown> }> = [];
  bot.api.config.use(async (_prev, method, payload) => {
    apiCalls.push({ method, payload: payload as Record<string, unknown> });
    return { ok: true, result: { message_id: apiCalls.length } as never };
  });
  return { bot, gemini, apiCalls };
}

async function seedLinkedUser(
  repo: MemoryRepository,
  params: { firebaseUid: string; telegramId: string; email?: string; username?: string; language?: 'id' | 'en' }
): Promise<UserProfile> {
  const canonicalId = defaultAccountId('firebase', params.firebaseUid);
  const now = '2026-12-10T00:00:00.000Z';
  const profile: UserProfile = {
    telegramId: canonicalId,
    firstName: 'Linked',
    username: params.username,
    language: params.language ?? 'en',
    timezone: DEFAULT_TIMEZONE,
    gender: 'male',
    age: 30,
    heightCm: 175,
    weightKg: 72,
    targetWeightKg: 68,
    activityLevel: 'moderate',
    goal: 'lose',
    targets: calculateDailyTargets({
      gender: 'male',
      age: 30,
      heightCm: 175,
      weightKg: 72,
      activityLevel: 'moderate',
      goal: 'lose'
    }),
    reminders: {
      enabled: false,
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
    linkedProviders: {
      firebaseUid: params.firebaseUid,
      email: params.email ?? 'linked@example.com',
      firebaseProvider: 'google.com',
      telegramId: params.telegramId,
      ...(params.username ? { telegramUsername: params.username } : {})
    },
    createdAt: now,
    updatedAt: now
  };
  await repo.mergeAccounts({
    canonicalAccountId: canonicalId,
    absorbedAccountId: params.telegramId,
    linkedProviders: profile.linkedProviders!,
    links: [
      {
        id: accountLinkDocId('firebase', params.firebaseUid),
        provider: 'firebase',
        providerId: params.firebaseUid,
        accountId: canonicalId,
        email: params.email ?? 'linked@example.com',
        signInProvider: 'google.com',
        linkedAt: now
      },
      {
        id: accountLinkDocId('telegram', params.telegramId),
        provider: 'telegram',
        providerId: params.telegramId,
        accountId: canonicalId,
        username: params.username,
        linkedAt: now
      }
    ],
    mergedAccess: null,
    mergedQuota: {
      userId: canonicalId,
      trialUsed: 0,
      dayKey: '2026-12-10',
      dayUsed: 0,
      dayFeatures: {},
      monthKey: '2026-12',
      monthUsed: 0,
      monthFeatures: {},
      burstWindowStartMs: 0,
      burstCount: 0,
      updatedAt: now
    },
    trialClaimIds: []
  });
  await repo.upsertUser(profile);
  return profile;
}

describe('Gate 2 Challenger Empirical Probes (M1-M4)', () => {
  const originalCorsEnv = process.env.CORS_ALLOWED_ORIGINS;

  afterEach(() => {
    if (originalCorsEnv === undefined) delete process.env.CORS_ALLOWED_ORIGINS;
    else process.env.CORS_ALLOWED_ORIGINS = originalCorsEnv;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('M1 CORS: normalizes mixed-case/trailing-slash config, rejects port mismatch & disallowed preflight, allows webhook without Origin', async () => {
    process.env.CORS_ALLOWED_ORIGINS = ' HTTPS://Staging.Kalre.Example/ , https://Partner.Kalre.Example:8443/ ';
    const app = createApiApp({
      repo: new MemoryRepository(),
      gemini: new GeminiService({}),
      botToken: BOT_TOKEN,
      nodeEnv: 'production'
    });

    for (const allowed of ['https://staging.kalre.example', 'https://partner.kalre.example:8443']) {
      const res = await request(app).get('/api/health').set('Origin', allowed).expect(200);
      expect(res.headers['access-control-allow-origin']).toBe(allowed);
    }

    // Port mismatch or trailing slash in Origin header is rejected without 500
    for (const rejected of [
      'https://kalre.web.app:8443',
      'https://kalre.web.app/',
      'https://partner.kalre.example',
      'https://evil.example'
    ]) {
      const preflight = await request(app)
        .options('/api/health')
        .set('Origin', rejected)
        .set('Access-Control-Request-Method', 'POST');
      expect(preflight.status).toBeLessThan(500);
      expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
    }

    // Server-to-server request without Origin passes cleanly
    await request(app).get('/api/health').expect(200);
  });

  it('M1 Admin Regression: adm:ap and adm:rj callbacks handle real 28-char Firebase UID linked accounts (42-char web_<uid>)', async () => {
    // Standard Firebase Auth UIDs are 28 characters; base64url encodes 28 bytes to 38 chars -> "web_" + 38 = 42 chars.
    const firebaseUid28 = 'K9xP2mQ8rT5vW1zA4bC7dE0fG3hJ';
    expect(firebaseUid28).toHaveLength(28);
    const canonicalId = defaultAccountId('firebase', firebaseUid28);
    expect(canonicalId).toHaveLength(42);
    expect(Buffer.byteLength(`adm:ap:30:${canonicalId}`, 'utf8')).toBeLessThanOrEqual(64);

    const adminTgId = '999100';
    const memberTgId = '444100';
    const repo = new MemoryRepository();
    const { bot, apiCalls } = makeBot(repo, [adminTgId], 'invite_only');

    await seedLinkedUser(repo, {
      firebaseUid: firebaseUid28,
      telegramId: memberTgId,
      username: 'real_fb_user',
      language: 'en'
    });

    const memberFrom = { id: Number(memberTgId), is_bot: false, first_name: 'Member', username: 'real_fb_user', language_code: 'en' };
    const memberChat = { type: 'private' as const, id: Number(memberTgId), first_name: 'Member' };
    const adminFrom = { id: Number(adminTgId), is_bot: false, first_name: 'Admin', username: 'adm', language_code: 'en' };
    const adminChat = { type: 'private' as const, id: Number(adminTgId), first_name: 'Admin' };

    // User taps Request Access -> bot sends inline keyboard with adm:ap:30:<42-char canonicalId>
    await bot.handleUpdate({
      update_id: 1,
      callback_query: {
        id: 'req-28',
        from: memberFrom,
        chat_instance: 'priv',
        message: { message_id: 1, date: 1, chat: memberChat, text: 'Invite only' },
        data: 'req:access'
      }
    });

    const adminPrompt = apiCalls.find((c) => c.method === 'sendMessage' && String(c.payload.chat_id) === adminTgId);
    expect(adminPrompt).toBeDefined();
    const keyboard = (adminPrompt!.payload.reply_markup as { inline_keyboard: Array<Array<{ callback_data: string }>> }).inline_keyboard.flat();
    const approve30Data = keyboard.find((b) => b.callback_data.startsWith('adm:ap:30:'))?.callback_data;
    const rejectData = keyboard.find((b) => b.callback_data.startsWith('adm:rj:'))?.callback_data;
    expect(approve30Data).toBe(`adm:ap:30:${canonicalId}`);
    expect(rejectData).toBe(`adm:rj:${canonicalId}`);

    // Admin taps Approve 30d -> must match callback handler, grant access, answer callback, and notify user
    apiCalls.length = 0;
    await bot.handleUpdate({
      update_id: 2,
      callback_query: {
        id: 'ap-28',
        from: adminFrom,
        chat_instance: 'priv',
        message: { message_id: 2, date: 2, chat: adminChat, text: 'Request' },
        data: approve30Data!
      }
    });

    expect(apiCalls.some((c) => c.method === 'answerCallbackQuery')).toBe(true);
    expect((await repo.getAllowedUserByTelegramId(canonicalId))?.status).toBe('active');
    expect((await repo.getAccessRequest(canonicalId))?.status).toBe('approved');
    expect(apiCalls.some((c) => c.method === 'sendMessage' && String(c.payload.chat_id) === memberTgId)).toBe(true);

    // Admin taps Reject -> must also match 42-char canonicalId
    apiCalls.length = 0;
    await bot.handleUpdate({
      update_id: 3,
      callback_query: {
        id: 'rj-28',
        from: adminFrom,
        chat_instance: 'priv',
        message: { message_id: 3, date: 3, chat: adminChat, text: 'Request' },
        data: rejectData!
      }
    });
    expect(apiCalls.some((c) => c.method === 'answerCallbackQuery')).toBe(true);
    expect((await repo.getAccessRequest(canonicalId))?.status).toBe('rejected');
  });

  it('M2 Onboarding & /insight: handles gain/lose/equal weight conflicts, target re-entry recovery, and /insight language switches', async () => {
    const repo = new MemoryRepository();
    const { bot, gemini, apiCalls } = makeBot(repo, [], 'open');
    const insightSpy = vi.spyOn(gemini, 'generateDailyInsight').mockImplementation(async ({ language }) => ({
      headline: `H-${language}`,
      feedback: `F-${language}`,
      suggestions: [`S-${language}`]
    }));

    let seq = 0;
    const user = (id: number) => ({ id, is_bot: false, first_name: 'Tester', language_code: 'en' });
    const chat = (id: number) => ({ type: 'private' as const, id, first_name: 'Tester' });
    const send = (id: number, text: string) => bot.handleUpdate({
      update_id: ++seq,
      message: {
        message_id: seq,
        date: seq,
        from: user(id),
        chat: chat(id),
        text,
        ...(text.startsWith('/') ? { entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0]!.length }] } : {})
      }
    });
    const tap = (id: number, data: string) => bot.handleUpdate({
      update_id: ++seq,
      callback_query: {
        id: `cb-${seq}`,
        from: user(id),
        chat_instance: 'priv',
        message: { message_id: seq, date: seq, chat: chat(id), text: 'Prompt' },
        data
      }
    });

    // Equal weight (70 -> 70) conflicts on both gain and lose, recovers via entering new target weight (76)
    await send(2001, '/start');
    await tap(2001, 'ob:lang:en');
    await tap(2001, 'ob:gender:male');
    await send(2001, '30');
    await send(2001, '175');
    await send(2001, '70');
    await send(2001, '70'); // equal weight
    await tap(2001, 'ob:act:moderate');

    await tap(2001, 'ob:goal:gain');
    expect((await repo.getUser('2001'))?.onboardingStep).toBe('target_weight');

    // Recover by entering valid higher target weight 76 -> activity -> goal -> skip_pref -> done
    await send(2001, '76');
    expect((await repo.getUser('2001'))?.onboardingStep).toBe('activity');
    expect((await repo.getUser('2001'))?.targetWeightKg).toBe(76);
    await tap(2001, 'ob:act:moderate');
    await tap(2001, 'ob:goal:gain');
    expect((await repo.getUser('2001'))?.onboardingStep).toBe('preferences');
    await tap(2001, 'ob:skip_pref');
    expect((await repo.getUser('2001'))?.onboardingStep).toBe('done');

    // /insight language switch cache hit/miss cycle: en -> en (hit) -> id (miss) -> en (miss)
    const todayKey = getLocalDateKey(new Date(), DEFAULT_TIMEZONE);
    await send(2001, '/insight');
    expect(insightSpy).toHaveBeenCalledTimes(1);
    expect((await repo.getDailyInsight('2001', todayKey))?.language).toBe('en');

    await send(2001, '/insight');
    expect(insightSpy).toHaveBeenCalledTimes(1); // cache hit

    await repo.updateUser('2001', { language: 'id' });
    await send(2001, '/insight');
    expect(insightSpy).toHaveBeenCalledTimes(2); // invalidated on switch to id
    expect(apiCalls.at(-1)?.payload.text).toContain('H-id');

    await repo.updateUser('2001', { language: 'en' });
    await send(2001, '/insight');
    expect(insightSpy).toHaveBeenCalledTimes(3); // invalidated on switch back to en
  });

  it('M3 DemoHandoff + rankChoices: handles 0 limits vs null, unknown sugar/fat, and sold-out items', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); }
      }
    });

    // Zero limits must be preserved (never coerced to null)
    expect(saveDemoHandoff({
      budgetIdr: 0,
      minProteinG: 0,
      maxSugarG: 0,
      maxFatG: 0,
      maxCalories: 0,
      priority: 'low_sugar'
    })).toBe(true);
    const handoff = readDemoHandoff();
    expect(handoff).toMatchObject({
      budgetIdr: 0,
      minProteinG: 0,
      maxSugarG: 0,
      maxFatG: 0,
      maxCalories: 0,
      priority: 'low_sugar'
    });
    clearDemoHandoff();

    const choices = [
      comparisonMealChoice(
        { label: 'Zero Sugar Free Water', priceIdr: 0, available: true },
        {
          calories: 0,
          proteinG: 0,
          carbsG: 0,
          fiberG: 0,
          items: [{ name: 'Water', portion: '1 cup', calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, sugarG: 0 }]
        }
      ),
      comparisonMealChoice(
        { label: 'Trace Sugar Tea', priceIdr: 0, available: true },
        {
          calories: 5,
          proteinG: 0,
          carbsG: 1,
          fiberG: 0,
          items: [{ name: 'Tea', portion: '1 cup', calories: 5, proteinG: 0, carbsG: 1, fatG: 0, fiberG: 0, sugarG: 0.2 }]
        }
      ),
      comparisonMealChoice(
        { label: 'Missing Sugar Soup', priceIdr: 0, available: true },
        {
          calories: 0,
          proteinG: 10,
          carbsG: 5,
          fiberG: 1,
          items: [{ name: 'Soup', portion: '1 bowl', calories: 0, proteinG: 10, carbsG: 5, fatG: 0, fiberG: 1 }]
        }
      ),
      comparisonMealChoice(
        { label: 'Sold Out Salad', priceIdr: 0, available: false },
        null
      )
    ];

    const ranked = rankChoices(choices, 'low_sugar', 0, null, '', null, 0, {
      minProteinG: 0,
      maxSugarG: 0,
      maxFatG: 0,
      maxCalories: 0,
      lang: 'en'
    });

    expect(ranked.rows.map((r) => r.eligibility)).toEqual([
      'eligible',
      'above-sugar',
      'sugar-unknown',
      'sold-out'
    ]);
    expect(ranked.recommended).toBe(0);

    const copy = buildComparisonCopy({
      result: ranked,
      priority: 'low_sugar',
      lang: 'en',
      ceiling: 0,
      minProteinG: 0,
      maxSugarG: 0,
      maxFatG: 0,
      maxCalories: 0
    });
    expect(copy.summary).toContain('Zero Sugar Free Water');
    expect(copy.summary).toContain('missing sugar data');
  });

  it('M3 telegram.ts: cleans up BackButton handlers without duplicates and honors kalre_theme override', () => {
    const listeners = new Map<string, Set<() => void>>();
    const backHandlers = new Set<() => void>();
    const storage = new Map<string, string>([['kalre_theme', 'kalre']]);

    const webApp: TelegramWebApp = {
      colorScheme: 'dark',
      themeParams: { bg_color: '#000000' },
      ready: vi.fn(),
      expand: vi.fn(),
      onEvent: vi.fn((ev, cb) => {
        if (!listeners.has(ev)) listeners.set(ev, new Set());
        listeners.get(ev)!.add(cb);
      }),
      offEvent: vi.fn((ev, cb) => {
        listeners.get(ev)?.delete(cb);
      }),
      BackButton: {
        show: vi.fn(),
        hide: vi.fn(),
        onClick: vi.fn((cb) => { backHandlers.add(cb); }),
        offClick: vi.fn((cb) => { backHandlers.delete(cb); })
      },
      HapticFeedback: {}
    };

    vi.stubGlobal('window', {
      localStorage: { getItem: (k: string) => storage.get(k) ?? null },
      Telegram: { WebApp: webApp }
    });

    expect(hasSavedLocalThemeOverride()).toBe(true);
    const onThemeFallback = vi.fn();
    const disposeInit = initTelegramMiniApp({ onThemeFallback });
    expect(onThemeFallback).not.toHaveBeenCalled();

    for (const cb of [...(listeners.get('themeChanged') ?? [])]) cb();
    expect(onThemeFallback).not.toHaveBeenCalled();

    // Repeated tab switches attach and detach BackButton cleanly with at most 1 active listener
    const fn1 = vi.fn();
    const fn2 = vi.fn();
    const detach1 = syncTelegramBackButton(true, fn1);
    expect(backHandlers.size).toBe(1);
    detach1();
    expect(backHandlers.size).toBe(0);

    const detach2 = syncTelegramBackButton(true, fn2);
    expect(backHandlers.size).toBe(1);
    for (const cb of [...backHandlers]) cb();
    expect(fn1).not.toHaveBeenCalled();
    expect(fn2).toHaveBeenCalledTimes(1);
    detach2();
    expect(backHandlers.size).toBe(0);

    // Missing HapticFeedback methods never throw
    expect(() => triggerTelegramHaptic('success')).not.toThrow();
    disposeInit();
  });
});
