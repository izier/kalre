import { createHash } from 'node:crypto';
import { InlineKeyboard, type Bot } from 'grammy';
import type { KalreRepository } from '../../db/repository.js';
import { mealTypeLabel } from '../../i18n/index.js';
import { DEFAULT_TIMEZONE, getLocalDateKey, shiftDateKey } from '../../services/nutrition.js';
import type { FoodLog, SavedMeal, UserProfile } from '../../types/domain.js';

const TOKEN_TTL_MS = 24 * 3600_000;
const MAX_TOKEN_CACHE = 1000;
const tokenCache = new Map<string, { mealId: string; expiresAt: number }>();

export function repeatCallbackToken(mealId: string): string {
  return createHash('sha256').update(mealId).digest('base64url').slice(0, 12);
}

function rememberMealToken(userId: string, kind: 's' | 'l', mealId: string, now = Date.now()): string {
  const token = repeatCallbackToken(mealId);
  const key = `${userId}:${kind}:${token}`;
  if (tokenCache.size >= MAX_TOKEN_CACHE) {
    for (const [k, entry] of tokenCache) {
      if (entry.expiresAt <= now) tokenCache.delete(k);
    }
    if (tokenCache.size >= MAX_TOKEN_CACHE) {
      const oldest = tokenCache.keys().next().value;
      if (oldest !== undefined) tokenCache.delete(oldest);
    }
  }
  tokenCache.delete(key);
  tokenCache.set(key, { mealId, expiresAt: now + TOKEN_TTL_MS });
  return token;
}

async function resolveMealByRef(
  repo: KalreRepository,
  user: UserProfile,
  kind: 's' | 'l',
  ref: string
): Promise<FoodLog | SavedMeal | null> {
  const key = `${user.telegramId}:${kind}:${ref}`;
  const cached = tokenCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    const meal = kind === 's'
      ? await repo.getSavedMeal(user.telegramId, cached.mealId)
      : await repo.getFoodLog(user.telegramId, cached.mealId);
    if (meal && (!('status' in meal) || meal.status === 'confirmed')) return meal;
  }

  const direct = kind === 's'
    ? await repo.getSavedMeal(user.telegramId, ref)
    : await repo.getFoodLog(user.telegramId, ref);
  if (direct && (!('status' in direct) || direct.status === 'confirmed')) return direct;

  if (kind === 's') {
    const saved = await repo.listSavedMeals(user.telegramId);
    return saved.find((meal) => repeatCallbackToken(meal.id) === ref) ?? null;
  }

  const today = getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE);
  const recent = await repo.listFoodLogsByDateRange(user.telegramId, shiftDateKey(today, -7), today, true);
  return recent.find((meal) => repeatCallbackToken(meal.id) === ref) ?? null;
}

function title(meal: FoodLog | SavedMeal) {
  return 'name' in meal ? meal.name : meal.items.map((item) => item.name).join(', ');
}

export function registerRepeatMealHandlers(bot: Bot, repo: KalreRepository) {
  bot.command('repeat', async (ctx) => {
    if (ctx.chat.type !== 'private' || !ctx.from) return;
    const user = await repo.getUser(await repo.resolveAccountId('telegram', String(ctx.from.id)));
    if (user?.onboardingStep !== 'done') return;
    const id = user.language === 'id';
    const today = getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE);
    const yesterday = shiftDateKey(today, -1);
    const [saved, recent] = await Promise.all([
      repo.listSavedMeals(user.telegramId), repo.listFoodLogsByDateRange(user.telegramId, yesterday, yesterday, true)
    ]);
    const keyboard = new InlineKeyboard();
    for (const [kind, meals] of [['s', saved.slice(0, 3)], ['l', recent.slice(-8).reverse()]] as const) {
      for (const meal of meals) {
        const token = rememberMealToken(user.telegramId, kind, meal.id);
        const callback = `rt:p:${kind}:${token}`;
        if (Buffer.byteLength(callback, 'utf8') <= 64) {
          const prefix = kind === 's' ? (id ? 'Favorit' : 'Saved') : (id ? 'Kemarin' : 'Yesterday');
          keyboard.text(`${prefix} · ${title(meal)}`.slice(0, 70), callback).row();
        }
      }
    }
    if (keyboard.inline_keyboard.every((row) => !row.length)) {
      await ctx.reply(id ? 'Simpan favorit di dasbor atau catat makanan untuk mengulangnya besok.'
        : 'Save a favorite in the dashboard or log a meal to repeat tomorrow.');
      return;
    }
    await ctx.reply(id ? 'Pilih makanan untuk dicatat lagi.' : 'Choose a meal to log again.', { reply_markup: keyboard });
  });

  bot.callbackQuery(/^rt:p:([sl]):([\w-]{1,44})$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    if (ctx.chat?.type !== 'private') return;
    const user = await repo.getUser(await repo.resolveAccountId('telegram', String(ctx.from.id)));
    if (user?.onboardingStep !== 'done') return;
    const id = user.language === 'id';
    const [, kind, ref] = ctx.match as [string, 's' | 'l', string];
    const meal = await resolveMealByRef(repo, user, kind, ref);
    if (!meal) {
      await ctx.reply(id ? 'Makanan tidak ditemukan.' : 'Meal unavailable.');
      return;
    }
    const today = getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE);
    const token = rememberMealToken(user.telegramId, kind, meal.id);
    const keyboard = new InlineKeyboard().text(id ? 'Catat' : 'Log', `rt:c:${today}:${kind}:${token}`);
    await ctx.editMessageText([
      title(meal).slice(0, 200), `${today} · ${mealTypeLabel(user.language, meal.mealType)}`,
      id ? 'Porsi dari catatan pribadimu.' : 'Serving from your own records.',
      ...meal.items.slice(0, 12).map((item) => `• ${item.name.slice(0, 80)} · ${item.portion.slice(0, 60)}`),
      `${meal.totals.calories} ${id ? 'kkal' : 'kcal'} · ${meal.totals.proteinG} g protein`
    ].join('\n'), { reply_markup: keyboard });
  });

  bot.callbackQuery(/^rt:c:(\d{4}-\d{2}-\d{2}):([sl]):([\w-]{1,44})$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const message = ctx.callbackQuery.message;
    if (message?.chat.type !== 'private') return;
    const user = await repo.getUser(await repo.resolveAccountId('telegram', String(ctx.from.id)));
    if (user?.onboardingStep !== 'done') return;
    const [, dateKey, kind, ref] = ctx.match as [string, string, 's' | 'l', string];
    const meal = await resolveMealByRef(repo, user, kind, ref);
    const id = user.language === 'id';
    if (!meal) { await ctx.reply(id ? 'Makanan tidak tersedia.' : 'Meal unavailable.'); return; }
    const requestId = `tg-${message.message_id}`;
    const log = await repo.repeatMeal(user.telegramId,
      { dateKey, source: { kind: kind === 's' ? 'saved' : 'log', id: meal.id }, requestId });
    if (!log) { await ctx.reply(id ? 'Makanan tidak tersedia.' : 'Meal unavailable.'); return; }
    const keyboard = new InlineKeyboard().text(id ? 'Urungkan' : 'Undo', `rt:u:${requestId}`);
    await ctx.editMessageText(`${id ? 'Tercatat' : 'Logged'} · ${log.dateKey} · ${log.totals.calories} ${id ? 'kkal' : 'kcal'}`,
      { reply_markup: keyboard });
  });

  bot.callbackQuery(/^rt:u:(tg-\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    if (ctx.chat?.type !== 'private') return;
    const user = await repo.getUser(await repo.resolveAccountId('telegram', String(ctx.from.id)));
    if (user?.onboardingStep !== 'done') return;
    await repo.deleteFoodLog(user.telegramId, `repeat-${ctx.match[1]}`);
    await ctx.editMessageText(user.language === 'id' ? 'Catatan baru diurungkan.' : 'New entry undone.');
  });
}
