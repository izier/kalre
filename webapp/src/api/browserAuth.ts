import { initializeApp, type FirebaseError } from 'firebase/app';
import { getToken as getAppCheckToken, initializeAppCheck, ReCaptchaV3Provider, type AppCheck } from 'firebase/app-check';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  EmailAuthProvider,
  getRedirectResult,
  GoogleAuthProvider,
  initializeAuth,
  linkWithCredential,
  linkWithPopup,
  OAuthProvider,
  signInAnonymously,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  type AuthProvider,
  type UserCredential
} from 'firebase/auth';
import type { Language } from '../i18n/translations';

const firebase = initializeApp({
  projectId: 'kalreapp',
  appId: '1:1087983963020:web:4f77ef36c80d8cf27824a9',
  apiKey: 'AIzaSyD9_Ap1XSg3JxGWrKnkkYQg3nn2r5VY5Ps',
  authDomain: 'kalreapp.firebaseapp.com'
});

const recaptchaSiteKey = (import.meta.env.VITE_RECAPTCHA_SITE_KEY ?? '').trim();
let appCheckInstance: AppCheck | null = null;
if (recaptchaSiteKey && typeof window !== 'undefined') {
  try {
    appCheckInstance = initializeAppCheck(firebase, {
      provider: new ReCaptchaV3Provider(recaptchaSiteKey),
      isTokenAutoRefreshEnabled: true
    });
  } catch { /* non-blocking when unavailable */ }
}

export async function readAppCheckToken(): Promise<string> {
  if (!appCheckInstance) return '';
  try {
    const result = await getAppCheckToken(appCheckInstance, false);
    return result.token || '';
  } catch {
    return '';
  }
}

export const webAuth = initializeAuth(firebase, {
  persistence: browserLocalPersistence,
  popupRedirectResolver: browserPopupRedirectResolver
});
export const googleProvider = new GoogleAuthProvider();
export const appleProvider = new OAuthProvider('apple.com');
appleProvider.addScope('email');
appleProvider.addScope('name');

export async function ensureGuestSession(): Promise<UserCredential> {
  if (webAuth.currentUser) {
    return { user: webAuth.currentUser } as UserCredential;
  }
  return signInAnonymously(webAuth);
}

export async function linkGoogleAccount(): Promise<UserCredential> {
  const current = webAuth.currentUser;
  if (!current) throw new Error('No active session');
  return linkWithPopup(current, googleProvider);
}

export async function linkEmailAccount(email: string, password: string): Promise<UserCredential> {
  const current = webAuth.currentUser;
  if (!current) throw new Error('No active session');
  const credential = EmailAuthProvider.credential(email.trim(), password);
  return linkWithCredential(current, credential);
}

export async function signInWithExistingGoogleCredential(error: unknown): Promise<UserCredential | null> {
  const cred = GoogleAuthProvider.credentialFromError(error as FirebaseError);
  if (cred) return signInWithCredential(webAuth, cred);
  return signInWithProvider(googleProvider);
}

export async function signInWithExistingEmail(email: string, password: string): Promise<UserCredential> {
  return signInWithEmailAndPassword(webAuth, email.trim(), password);
}

export function isInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const w = window as unknown as { Telegram?: { WebApp?: unknown }; TelegramWebviewProxy?: unknown };
  if (w.Telegram?.WebApp || w.TelegramWebviewProxy) return true;
  const ua = navigator.userAgent || '';
  return /\b(Telegram|FBAN|FBAV|Instagram|Line\/|BytedanceWebview|Musical_ly|Twitter)\b|;\s*wv\)/i.test(ua);
}

let pendingRedirectResult: Promise<UserCredential | null> | null = null;

export function completeRedirectSignIn(): Promise<UserCredential | null> {
  if (!pendingRedirectResult) {
    pendingRedirectResult = getRedirectResult(webAuth);
  }
  return pendingRedirectResult;
}

export async function signInWithProvider(provider: AuthProvider): Promise<UserCredential | null> {
  if (isInAppBrowser()) {
    await signInWithRedirect(webAuth, provider);
    return null;
  }
  try {
    return await signInWithPopup(webAuth, provider);
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(webAuth, provider);
      return null;
    }
    throw err;
  }
}

export function friendlyAuthError(err: unknown, lang: Language): string {
  const id = lang === 'id';
  const code = (err as { code?: string } | null)?.code ?? '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return id ? 'Jendela masuk ditutup sebelum selesai. Coba lagi.' : 'Sign-in window was closed. Please try again.';
  }
  if (code === 'auth/popup-blocked') {
    return id
      ? 'Pop-up diblokir oleh browser. Izinkan pop-up atau buka Kalre di Chrome/Safari.'
      : 'Pop-up was blocked by the browser. Allow pop-ups or open Kalre in Chrome/Safari.';
  }
  if (code === 'auth/operation-not-supported-in-this-environment') {
    return id
      ? 'Browser dalam aplikasi tidak mendukung pop-up. Buka Kalre di Chrome atau Safari.'
      : 'This in-app browser does not support pop-up sign-in. Open Kalre in Chrome or Safari.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return id
      ? 'Email ini sudah terdaftar dengan metode masuk lain. Gunakan metode masuk sebelumnya.'
      : 'This email is already registered with another sign-in method.';
  }
  if (code === 'auth/network-request-failed') {
    return id ? 'Koneksi terganggu. Periksa internetmu lalu coba lagi.' : 'Network error. Check your connection and try again.';
  }
  if (code === 'auth/operation-not-allowed' || code === 'auth/unauthorized-domain') {
    return id ? 'Metode masuk ini belum tersedia di domain ini. Coba metode lain.' : 'This sign-in method is not enabled for this domain.';
  }
  if (err instanceof Error && !err.message.startsWith('Firebase:')) {
    return err.message;
  }
  return id ? 'Gagal masuk dengan akun ini. Coba lagi atau buka di browser utama.' : 'Could not sign in with this account. Please try again.';
}
