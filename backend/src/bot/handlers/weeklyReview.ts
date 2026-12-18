import { InlineKeyboard, type Bot } from 'grammy';
import type { KalreRepository } from '../../db/repository.js';
import { escapeHtml, t } from '../../i18n/index.js';
import type { UserProfile, WeeklyReview } from '../../types/domain.js';
import type { CoachingOverview } from '../../types/personalCoaching.js';
import { coachingOverview } from '../../services/personalCoaching.js';
import type { GeminiService } from '../../services/gemini.js';
import { AiQuotaExceededError } from '../../services/aiQuota.js';
import { EvidenceInputError } from '../../services/evidence.js';
import { generateAndSaveWeeklyReview } from '../../services/weeklyReview.js';
import { KALRE_WEBAPP_URL } from '../../config/brand.js';
import { sendSplitHtml } from '../index.js';
import { formatWeightTrend } from './coaching.js';

export function formatWeeklyReviewHtml(review: WeeklyReview, user: UserProfile, overview: CoachingOverview): string {
  const id = user.language === 'id';
  const coverage = review.coverage;
  const lines = [
    `${t(user.language, 'weeklyReviewHeader')} (${review.weekStart} → ${review.weekEnd})`,
    escapeHtml(review.summary)
  ];
  if (coverage) {
    lines.push(id
      ? `Catatan makan pada ${review.stats.daysLogged}/7 hari · ${coverage.complete}/7 hari ditandai lengkap.`
      : `Food logged on ${review.stats.daysLogged}/7 days · ${coverage.complete}/7 days marked complete.`);
  }
  if (review.highlights.length > 0) {
    lines.push(review.highlights.map((item) => `• ${escapeHtml(item)}`).join('\n'));
  }
  if (review.improvements.length > 0) {
    lines.push(review.improvements.map((item) => `• ${escapeHtml(item)}`).join('\n'));
  }
  if (review.nextWeekFocus) {
    lines.push(`<i>${escapeHtml(review.nextWeekFocus)}</i>`);
  }
  if (review.stats.weightTrend?.averageKg != null) {
    lines.push(formatWeightTrend(user.language, review.stats.weightTrend));
  }
  if (review.stats.workoutSessions > 0) {
    lines.push(id ? `Sesi olahraga tercatat · ${review.stats.workoutSessions}`
      : `Workout sessions recorded · ${review.stats.workoutSessions}`);
  }
  const { decision, action, repeatLunch } = overview.currentWeek;
  if (!decision && repeatLunch) lines.push(id
    ? `${escapeHtml(repeatLunch.label)} tercatat untuk makan siang pada ${repeatLunch.days} hari.`
    : `${escapeHtml(repeatLunch.label)} was recorded for lunch on ${repeatLunch.days} days.`);
  if (!decision) lines.push(action.kind === 'save-lunch'
    ? (id ? 'Opsional. Simpan makan siang ini agar mudah dicatat lagi.' : 'Optional. Save this lunch to make it easier to log again.')
    : (id ? 'Opsional. Coba catat satu kali makan lagi saat sempat.' : 'Optional. Log one more meal when it suits you.'));
  if (overview.followUp) {
    const followUp = overview.followUp;
    lines.push(followUp.kind === 'save-lunch'
      ? id ? (followUp.recorded ? 'Tindak lanjut. Makan siang tersimpan.' : 'Tindak lanjut. Makan siang belum terlihat di favorit.')
        : (followUp.recorded ? 'Follow-up. Your lunch is saved.' : 'Follow-up. This lunch is not in your favorites yet.')
      : id ? (followUp.recorded ? 'Tindak lanjut. Ada catatan makan baru sejak kamu memilih langkah itu.' : 'Tindak lanjut. Belum terlihat catatan makan baru.')
        : (followUp.recorded ? 'Follow-up. There is a new meal log since you chose that action.' : 'Follow-up. There is no new meal log yet.'));
  }
  return lines.join('\n\n');
}

export function weeklyReviewKeyboard(user: UserProfile) {
  const keyboard = new InlineKeyboard().webApp(
    user.language === 'id' ? 'Buka ulasan & pengingat' : 'Open reviews and reminders',
    `${KALRE_WEBAPP_URL}/miniapp?tab=reviews`
  );
  if (user.goal === 'gain' || user.goal === 'lose') keyboard.row().text(t(user.language, 'reviewTarget'), 'coach:review');
  return keyboard;
}

export function registerWeeklyReviewHandlers(bot: Bot, repo: KalreRepository, gemini?: GeminiService): void {
  bot.command('weekly', async (ctx) => {
    if (!ctx.from) return;
    const user = await repo.getUser(await repo.resolveAccountId('telegram', String(ctx.from.id)));
    if (!user || user.onboardingStep !== 'done') {
      await ctx.reply(t(user?.language ?? 'id', 'needOnboarding'));
      return;
    }
    const now = new Date();
    try {
      const [{ review }, overview] = await Promise.all([
        generateAndSaveWeeklyReview(repo, user, now, false, gemini), coachingOverview(repo, user, now)
      ]);
      await sendSplitHtml(ctx, formatWeeklyReviewHtml(review, user, overview), weeklyReviewKeyboard(user));
    } catch (error) {
      console.error('[Kalre] Weekly review failed:', error instanceof Error ? error.name : 'Unknown');
      await ctx.reply(
        error instanceof AiQuotaExceededError || error instanceof EvidenceInputError
          ? error.message
          : t(user.language, 'errorGeneric')
      );
    }
  });
}
