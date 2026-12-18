import type { Language } from '../types/domain.js';

export const apiFeedback = {
  MEAL_CHECK_FAILED: { id: 'Makanan belum bisa diperiksa. Coba lagi.', en: 'Could not check the meal. Try again.' },
  MEAL_CHECK_SAVE_FAILED: { id: 'Makanan belum tercatat. Coba lagi.', en: 'Could not log the meal. Try again.' },
  MEAL_COMPARISON_FAILED: { id: 'Makanan belum bisa dibandingkan. Coba lagi.', en: 'Could not compare the meals. Try again.' },
  MEAL_COMPARISON_INVALID: { id: 'Periksa pilihan makanan, harga, dan jumlah porsi.', en: 'Check the meal choices, prices, and serving counts.' },
  MEAL_OPERATION_FAILED: { id: 'Perubahan catatan belum selesai. Coba lagi.', en: 'Could not complete the diary action. Try again.' },
  FOOD_LOG_FAILED: { id: 'Makanan belum tercatat. Coba lagi.', en: 'Could not log the meal. Please try again.' },
  ACTIVITY_LOG_FAILED: { id: 'Aktivitas belum tercatat. Coba lagi.', en: 'Could not log activity. Please try again.' },
  ACTIVITY_PLAN_FAILED: { id: 'Rencana aktivitas belum berhasil dibuat. Coba lagi.', en: 'Could not generate activity plan. Please try again.' },
  PLAN_DAY_FAILED: { id: 'Belum bisa membuat ulang hari ini. Coba lagi.', en: 'Could not regenerate this day. Please try again.' },
  PHOTO_ANALYSIS_FAILED: { id: 'Foto belum bisa dibaca. Coba lagi.', en: 'Could not read the photo. Try again.' },
  MEAL_SUGGESTION_FAILED: { id: 'Saran makan belum bisa dimuat. Coba lagi.', en: 'Could not suggest a meal. Try again.' },
  DAILY_INSIGHT_FAILED: { id: 'Ringkasan hari ini belum bisa dimuat. Coba lagi.', en: 'Could not generate today’s summary. Try again.' },
  MEAL_PLAN_FAILED: { id: 'Rencana makan belum berhasil dibuat. Coba lagi.', en: 'Could not generate meal plan. Please try again.' },
  WEEKLY_REVIEW_FAILED: { id: 'Ulasan mingguan belum berhasil dibuat. Coba lagi.', en: 'Could not generate the weekly review. Try again.' },
  AUTH_REQUIRED: { id: 'Masuk ke Kalre terlebih dahulu.', en: 'Sign in to Kalre first.' },
  INVALID_TELEGRAM_INIT_DATA: {
    id: 'Sesi Telegram Mini App tidak valid. Buka ulang Kalre dari bot Telegram.',
    en: 'Invalid Telegram initData. Reopen Kalre from the Telegram bot.'
  },
  INVALID_BROWSER_SESSION: {
    id: 'Sesi browser tidak valid atau kedaluwarsa. Silakan masuk ulang.',
    en: 'Invalid browser session. Please sign in again.'
  },
  TELEGRAM_SESSION_EXPIRED: {
    id: 'Sesi masuk Telegram kamu sudah berakhir. Silakan masuk ulang.',
    en: 'Your Telegram sign-in has expired.'
  },
  TELEGRAM_ORIGIN_REQUIRED: {
    id: 'Buka situs Kalre untuk menyimpan perubahan.',
    en: 'Open the Kalre website to make changes.'
  },
  TELEGRAM_SESSION_UNAVAILABLE: {
    id: 'Tidak dapat memeriksa sesi Telegram saat ini. Coba lagi.',
    en: 'Could not check your Telegram session.'
  },
  EMAIL_VERIFICATION_REQUIRED: {
    id: 'Verifikasi emailmu terlebih dahulu.',
    en: 'Verify your email first.'
  },
  DASHBOARD_LOAD_FAILED: {
    id: 'Dasbor belum termuat. Coba lagi.',
    en: 'Could not load dashboard.'
  }
} as const satisfies Record<string, Record<Language, string>>;

export type ApiFeedbackCode = keyof typeof apiFeedback;

export function apiFeedbackBody(code: ApiFeedbackCode, lang: Language) {
  return { code, error: apiFeedback[code][lang] };
}
