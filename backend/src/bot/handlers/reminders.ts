import { InlineKeyboard, type Bot } from 'grammy';
import type { KalreRepository } from '../../db/repository.js';
import { t } from '../../i18n/index.js';
import type { UserProfile } from '../../types/domain.js';
import { weeklyReviewKeyboard } from './weeklyReview.js';

function formatRemindersMessage(user: UserProfile): string {
  const r = user.reminders;
  const status = r.enabled
    ? t(user.language, 'remindersEnabledLabel')
    : t(user.language, 'remindersDisabledLabel');
  const id = user.language === 'id';
  const day = new Intl.DateTimeFormat(id ? 'id-ID' : 'en', { weekday: 'short', timeZone: 'UTC' })
    .format(new Date(Date.UTC(2026, 0, 4 + r.weeklyReviewDay)));
  const weekly = (r.weeklyEnabled ?? r.enabled) ? `${day} ${r.weeklyReviewTime}` : (id ? 'Nonaktif' : 'Off');

  return (
    `${t(user.language, 'remindersHeader')}\n${status}\n\n` +
    `${id ? 'Sarapan' : 'Breakfast'}: <code>${r.breakfast}</code>\n` +
    `${id ? 'Makan siang' : 'Lunch'}: <code>${r.lunch}</code>\n` +
    `${id ? 'Makan malam' : 'Dinner'}: <code>${r.dinner}</code>\n` +
    `${id ? 'Cek malam' : 'Evening check-in'}: <code>${r.eveningCheckin}</code>\n` +
    `${id ? 'Ulasan mingguan' : 'Weekly review'}: <code>${weekly}</code>\n` +
    `${id ? 'Zona waktu' : 'Timezone'}: <code>${user.timezone}</code>\n\n` +
    `<i>${id ? 'Contoh ubah' : 'Tip'}: /settime breakfast 07:30</i>`
  );
}

function reminderKeyboard(user: UserProfile) {
  const keyboard = weeklyReviewKeyboard(user);
  return new InlineKeyboard().text(t(user.language, 'btnToggleMaster'), 'rem:toggle').row(...keyboard.inline_keyboard[0]);
}

export function registerReminderHandlers(bot: Bot, repo: KalreRepository): void {
  bot.command('reminders', async (ctx) => {
    if (!ctx.from) return;
    const user = await repo.getUser(await repo.resolveAccountId('telegram', String(ctx.from.id)));
    if (!user || user.onboardingStep !== 'done') {
      await ctx.reply(t(user?.language ?? 'id', 'needOnboarding'));
      return;
    }

    await ctx.reply(formatRemindersMessage(user), {
      parse_mode: 'HTML',
      reply_markup: reminderKeyboard(user)
    });
  });

  bot.callbackQuery('rem:toggle', async (ctx) => {
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    if (!user) {
      await ctx.answerCallbackQuery();
      return;
    }

    const updated = await repo.updateCoaching(userId, (current) => ({
      reminders: {
        ...current.reminders,
        enabled: !current.reminders.enabled
      }
    }));

    await ctx.answerCallbackQuery();
    if (!updated) return;
    await ctx.editMessageText(formatRemindersMessage(updated), {
      parse_mode: 'HTML',
      reply_markup: reminderKeyboard(updated)
    });
  });

  bot.command('settime', async (ctx) => {
    if (!ctx.from) return;
    const userId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(userId);
    if (!user || user.onboardingStep !== 'done') {
      await ctx.reply(t(user?.language ?? 'id', 'needOnboarding'));
      return;
    }

    const parts = (ctx.match ?? '').trim().split(/\s+/);
    const slot = parts[0]?.toLowerCase();
    const time = parts[1];
    const timeValid = /^([01]\d|2[0-3]):([0-5]\d)$/.test(time ?? '');

    const slotMap: Record<string, keyof typeof user.reminders> = {
      breakfast: 'breakfast',
      lunch: 'lunch',
      dinner: 'dinner',
      evening: 'eveningCheckin',
      weekly: 'weeklyReviewTime'
    };

    const key = slot ? slotMap[slot] : undefined;
    if (!key || !timeValid) {
      await ctx.reply(t(user.language, 'reminderTimeInvalid'), { parse_mode: 'HTML' });
      return;
    }

    await repo.updateCoaching(userId, (current) => ({
      reminders: {
        ...current.reminders,
        [key]: time
      }
    }));

    const slotLabels: Record<'breakfast' | 'lunch' | 'dinner' | 'evening' | 'weekly', string> =
      user.language === 'id'
        ? {
            breakfast: 'Sarapan',
            lunch: 'Makan siang',
            dinner: 'Makan malam',
            evening: 'Cek malam',
            weekly: 'Ulasan mingguan'
          }
        : {
            breakfast: 'Breakfast',
            lunch: 'Lunch',
            dinner: 'Dinner',
            evening: 'Evening check-in',
            weekly: 'Weekly review'
          };

    await ctx.reply(
      t(user.language, 'reminderTimeUpdated', {
        slot: slotLabels[slot as keyof typeof slotLabels],
        time,
        tz: user.timezone
      }),
      { parse_mode: 'HTML' }
    );
  });
}
