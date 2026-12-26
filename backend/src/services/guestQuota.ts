import { createHash } from 'node:crypto';
import { getAppCheck } from 'firebase-admin/app-check';
import { getRemoteConfig } from 'firebase-admin/remote-config';
import type { Language, UserProfile } from '../types/domain.js';

export const GUEST_AI_LIMIT = 1;
export const GUEST_INACTIVITY_DAYS = (() => {
  const parsed = Number.parseInt(process.env.GUEST_INACTIVITY_DAYS ?? '', 10);
  return Number.isFinite(parsed) && parsed >= 1 && parsed <= 730 ? parsed : 180;
})();
export const GUEST_DEVICE_QUOTA_TTL_DAYS = 180;
const GUEST_RC_CACHE_TTL_MS = 5 * 60 * 1000;

let cachedGuestAiEnabled: boolean | null = null;
let cachedGuestAiEnabledAtMs = 0;

export class GuestAiLimitError extends Error {
  readonly code = 'GUEST_AI_LIMIT_REACHED';
  readonly status = 403;
  readonly limit = GUEST_AI_LIMIT;
  readonly remaining = 0;

  constructor(lang: Language = 'id', reason: 'account_limit' | 'device_limit' = 'account_limit') {
    super(
      lang === 'id'
        ? reason === 'device_limit'
          ? 'Pratinjau AI gratis untuk perangkat ini sudah digunakan. Daftar gratis untuk menyimpan data dan melanjutkan.'
          : 'Pratinjau AI tamu gratis (1 kali) sudah digunakan. Daftar gratis untuk menyimpan seluruh catatanmu dan lanjut memakai Kalre.'
        : reason === 'device_limit'
          ? 'The free AI preview for this device has already been used. Sign up for free to keep your data and continue.'
          : 'You have used your 1 free guest AI preview. Sign up for free to keep all your saved data and continue using Kalre.'
    );
    this.name = 'GuestAiLimitError';
  }
}

export class GuestAiDisabledError extends Error {
  readonly code = 'GUEST_AI_DISABLED';
  readonly status = 503;

  constructor(lang: Language = 'id') {
    super(
      lang === 'id'
        ? 'Fitur pratinjau AI tamu sedang dinonaktifkan sementara. Daftar akun gratis untuk melanjutkan.'
        : 'Guest AI preview is temporarily unavailable. Create a free account to continue.'
    );
    this.name = 'GuestAiDisabledError';
  }
}

export function isAnonymousGuestIdentity(
  firebaseProvider: string | undefined,
  profile?: UserProfile | null
): boolean {
  if (firebaseProvider === 'anonymous') return true;
  if (profile?.isGuest === true && profile?.tier !== 'free' && profile?.tier !== 'paid') return true;
  return false;
}

export function extractIpPrefix(rawIp: string | undefined): string {
  const first = (rawIp ?? '').split(',')[0]?.trim() ?? '';
  if (!first) return 'unknown';
  const mapped = first.startsWith('::ffff:') ? first.slice(7) : first;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(mapped)) {
    const parts = mapped.split('.');
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  if (mapped.includes(':')) {
    const groups = mapped.split(':').filter(Boolean);
    return `${groups.slice(0, 3).join(':')}::/48`;
  }
  return 'unknown';
}

export function hashGuestDeviceKey(
  kind: 'token' | 'fp',
  value: string,
  salt = process.env.GUEST_DEVICE_SALT || 'kalre-guest-ledger-v1'
): string {
  const normalized = value.trim().slice(0, 512);
  const digest = createHash('sha256')
    .update(`${salt}:${kind}:${normalized}`, 'utf8')
    .digest('hex')
    .slice(0, 40);
  return `${kind}_${digest}`;
}

export function buildGuestDeviceKeys(params: {
  deviceToken?: string;
  fingerprint?: string;
  ip?: string;
  salt?: string;
}): string[] {
  const keys = new Set<string>();
  const token = (params.deviceToken ?? '').trim();
  const fp = (params.fingerprint ?? '').trim();
  const ipPrefix = extractIpPrefix(params.ip);

  if (token.length >= 12 && token.length <= 200) {
    keys.add(hashGuestDeviceKey('token', token, params.salt));
  }
  if (fp.length >= 8 && fp.length <= 256) {
    keys.add(hashGuestDeviceKey('fp', `${fp}|${ipPrefix}`, params.salt));
  }
  return [...keys];
}

export function resetGuestRemoteConfigCacheForTests(): void {
  cachedGuestAiEnabled = null;
  cachedGuestAiEnabledAtMs = 0;
}

export async function isGuestAiEnabled(): Promise<boolean> {
  if (process.env.GUEST_AI_ENABLED?.trim().toLowerCase() === 'false') {
    return false;
  }
  const now = Date.now();
  if (cachedGuestAiEnabled !== null && now - cachedGuestAiEnabledAtMs < GUEST_RC_CACHE_TTL_MS) {
    return cachedGuestAiEnabled;
  }
  if (process.env.FUNCTIONS_EMULATOR === 'true' || process.env.NODE_ENV === 'test') {
    return true;
  }
  try {
    const rc = getRemoteConfig();
    const template = await rc.getServerTemplate({
      defaultConfig: { guest_ai_enabled: true }
    });
    const enabled = template.evaluate().getBoolean('guest_ai_enabled');
    cachedGuestAiEnabled = enabled;
    cachedGuestAiEnabledAtMs = now;
    return enabled;
  } catch {
    return true;
  }
}

export async function verifyGuestAppCheckIfRequired(appCheckHeader: string | undefined): Promise<boolean> {
  const enforced =
    process.env.ENFORCE_APP_CHECK === 'true' ||
    process.env.APP_CHECK_ENFORCE_GUEST === 'true';
  if (!enforced || process.env.FUNCTIONS_EMULATOR === 'true' || process.env.NODE_ENV === 'test') {
    return true;
  }
  if (!appCheckHeader?.trim()) return false;
  try {
    await getAppCheck().verifyToken(appCheckHeader.trim());
    return true;
  } catch {
    return false;
  }
}
