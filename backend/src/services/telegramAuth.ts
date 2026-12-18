import crypto from 'node:crypto';

export interface VerifiedTelegramUser {
  id: string;
  firstName?: string;
  username?: string;
  languageCode?: string;
}

export function isTelegramWebhookSecret(secret: string): boolean {
  return secret.length >= 1 && secret.length <= 256 && !/[^A-Za-z0-9_-]/.test(secret);
}

export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds = 86400
): { user: VerifiedTelegramUser; authDate: number } | null {
  if (!initData || !botToken) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;

  const authDateRaw = params.get('auth_date');
  const authDate = authDateRaw ? Number.parseInt(authDateRaw, 10) : NaN;
  if (!Number.isFinite(authDate)) return null;

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (nowSeconds - authDate > maxAgeSeconds) {
    return null;
  }

  const pairs: string[] = [];
  for (const [key, value] of params.entries()) {
    if (key !== 'hash') {
      pairs.push(`${key}=${value}`);
    }
  }
  pairs.sort((a, b) => a.localeCompare(b));
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  const hashBuf = Buffer.from(hash, 'hex');
  const computedBuf = Buffer.from(computedHash, 'hex');
  if (hashBuf.length !== computedBuf.length || !crypto.timingSafeEqual(hashBuf, computedBuf)) {
    return null;
  }

  const userJson = params.get('user');
  if (!userJson) return null;

  try {
    const parsed = JSON.parse(userJson) as {
      id?: number | string;
      first_name?: string;
      username?: string;
      language_code?: string;
    };
    if (!parsed.id) return null;

    return {
      user: {
        id: String(parsed.id),
        firstName: parsed.first_name,
        username: parsed.username,
        languageCode: parsed.language_code
      },
      authDate
    };
  } catch {
    return null;
  }
}
