import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { apiErrorMessage } from '../i18n/apiFeedback';

describe('apiErrorMessage localization', () => {
  it('localizes auth and Telegram error codes into Indonesian and English', () => {
    const cases = [
      'INVALID_TELEGRAM_INIT_DATA',
      'AUTH_REQUIRED',
      'TELEGRAM_SESSION_EXPIRED',
      'INVALID_BROWSER_SESSION',
      'TELEGRAM_ORIGIN_REQUIRED',
      'TELEGRAM_SESSION_UNAVAILABLE',
      'EMAIL_VERIFICATION_REQUIRED',
      'DASHBOARD_LOAD_FAILED'
    ] as const;

    for (const code of cases) {
      const err = new ApiError('English raw error', code, undefined, 401);
      const idMsg = apiErrorMessage(err, 'id', 'DASHBOARD_LOAD_FAILED');
      const enMsg = apiErrorMessage(err, 'en', 'DASHBOARD_LOAD_FAILED');

      expect(idMsg.length).toBeGreaterThan(5);
      expect(enMsg.length).toBeGreaterThan(5);
      expect(idMsg).not.toBe(enMsg);
      expect(idMsg).not.toBe('English raw error');
    }
  });

  it('localizes uncoded auth fallback strings when lang is id', () => {
    const tgErr = new ApiError('Invalid Telegram initData', undefined, undefined, 401);
    expect(apiErrorMessage(tgErr, 'id', 'DASHBOARD_LOAD_FAILED')).toContain('Telegram Mini App');

    const authErr = new ApiError('Sign in to Kalre first.', undefined, undefined, 401);
    expect(apiErrorMessage(authErr, 'id', 'DASHBOARD_LOAD_FAILED')).toContain('Masuk ke Kalre');
  });

  it('falls back to localized fallback code for 5xx or non-ApiError errors', () => {
    const serverErr = new ApiError('Internal server error.', undefined, undefined, 500);
    expect(apiErrorMessage(serverErr, 'id', 'DASHBOARD_LOAD_FAILED')).toBe('Dasbor belum termuat. Coba lagi.');
    expect(apiErrorMessage(serverErr, 'en', 'DASHBOARD_LOAD_FAILED')).toBe('Could not load dashboard.');

    expect(apiErrorMessage(new Error('Network down'), 'id', 'DASHBOARD_LOAD_FAILED')).toBe('Dasbor belum termuat. Coba lagi.');
    expect(apiErrorMessage(new Error('Network down'), 'en', 'DASHBOARD_LOAD_FAILED')).toBe('Could not load dashboard.');
  });

  it('preserves localized 4xx details when no feedback code matches', () => {
    const validationErr = new ApiError('Harga tidak boleh negatif.', undefined, undefined, 422);
    expect(apiErrorMessage(validationErr, 'id', 'MEAL_CHECK_FAILED')).toBe('Harga tidak boleh negatif.');
  });
});
