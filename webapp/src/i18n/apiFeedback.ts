import { apiFeedback, type ApiFeedbackCode } from '../../../backend/src/i18n/apiFeedback';
import { ApiError } from '../api/client';
import type { Language } from './translations';

const KNOWN_ERROR_MESSAGE_CODES: Record<string, ApiFeedbackCode> = {
  'Invalid Telegram initData': 'INVALID_TELEGRAM_INIT_DATA',
  'Invalid browser session': 'INVALID_BROWSER_SESSION',
  'Open the Kalre website to make changes.': 'TELEGRAM_ORIGIN_REQUIRED',
  'Your Telegram sign-in has expired.': 'TELEGRAM_SESSION_EXPIRED',
  'Could not check your Telegram session.': 'TELEGRAM_SESSION_UNAVAILABLE',
  'Sign in to Kalre first.': 'AUTH_REQUIRED',
  'Verify your email first.': 'EMAIL_VERIFICATION_REQUIRED'
};

export function apiErrorMessage(error: unknown, lang: Language, fallback: ApiFeedbackCode): string {
  if (error instanceof ApiError) {
    if (error.code && Object.hasOwn(apiFeedback, error.code)) return apiFeedback[error.code as ApiFeedbackCode][lang];
    const inferredCode = KNOWN_ERROR_MESSAGE_CODES[error.message];
    if (inferredCode) return apiFeedback[inferredCode][lang];
    // Keep quota, validation, and evidence details supplied by the localized API.
    if (error.status && error.status < 500 && error.message !== `Request failed (${error.status})`) return error.message;
  }
  return apiFeedback[fallback][lang];
}
