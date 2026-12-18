import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const TELEGRAM_LOGIN_LIFETIME_MS = 5 * 60_000;
export const TELEGRAM_BROWSER_SESSION_MS = 7 * 86_400_000;
export const TELEGRAM_BROWSER_COOKIE = '__session';
const idPattern = '[A-Za-z0-9_-]{22}';
const expiryPattern = '[a-z0-9]{6,7}';
const signaturePattern = '[A-Za-z0-9_-]{16}';
export const TELEGRAM_LOGIN_PATTERN = `q1_${idPattern}_${expiryPattern}_${signaturePattern}`;
const challengePattern = new RegExp(`^(q1_(${idPattern})_(${expiryPattern}))_(${signaturePattern})$`);
const randomToken = /^[A-Za-z0-9_-]{43}$/;

export type TelegramLoginDecision = { decision: 'approve'; telegramId: string } | { decision: 'deny' };
export type TelegramLoginStatus = 'pending' | 'denied' | 'expired' | 'signed_in';

export interface TelegramLoginChallenge {
  id: string;
  expiresAt: number;
  code: string;
}

export interface TelegramBrowserSession {
  telegramId: string;
  expiresAt: number;
}

function hmac(key: string, scope: string, value: string): Buffer {
  return createHmac('sha256', key).update(`kalre-telegram-browser:${scope}:${value}`).digest();
}

function proofId(proof: string): string {
  return createHash('sha256').update(proof).digest().subarray(0, 16).toString('base64url');
}

function confirmationCode(key: string, payload: string): string {
  return String(hmac(key, 'match', payload).readUInt32BE(0) % 1_000_000).padStart(6, '0');
}

export function createTelegramLogin(key: string, now = Date.now()) {
  const proof = randomBytes(32).toString('base64url');
  const expiresAt = Math.floor((now + TELEGRAM_LOGIN_LIFETIME_MS) / 1000) * 1000;
  const payload = `q1_${proofId(proof)}_${(expiresAt / 1000).toString(36)}`;
  const signature = hmac(key, 'link', payload).subarray(0, 12).toString('base64url');
  return { challenge: `${payload}_${signature}`, proof, expiresAt, code: confirmationCode(key, payload) };
}

export function readTelegramLogin(key: string, token: string): TelegramLoginChallenge | null {
  const match = challengePattern.exec(token);
  if (!match) return null;
  const [, payload, id, expiry, signature] = match;
  const expected = hmac(key, 'link', payload).subarray(0, 12).toString('base64url');
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  return { id, expiresAt: Number.parseInt(expiry, 36) * 1000, code: confirmationCode(key, payload) };
}

export function matchesTelegramLoginProof(challenge: TelegramLoginChallenge, proof: string): boolean {
  return randomToken.test(proof) && timingSafeEqual(Buffer.from(challenge.id), Buffer.from(proofId(proof)));
}

function browserTokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createTelegramBrowserToken() {
  const token = `kt1_${randomBytes(32).toString('base64url')}`;
  return { token, key: browserTokenHash(token) };
}

export function telegramBrowserTokenHash(cookie: string | undefined): string | undefined {
  const token = /(?:^|;\s*)__session=(kt1_[A-Za-z0-9_-]{43})(?=;|$)/.exec(cookie ?? '')?.[1];
  return token ? browserTokenHash(token) : undefined;
}
