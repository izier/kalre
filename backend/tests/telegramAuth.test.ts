import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyTelegramInitData } from '../src/services/telegramAuth.js';

export function buildSignedInitData(
  botToken: string,
  user: { id: number; first_name?: string; username?: string },
  authDate = Math.floor(Date.now() / 1000)
): string {
  const params = new URLSearchParams({
    auth_date: String(authDate),
    query_id: 'AAHdF6IQAAAAAN0XohDhrOrc',
    user: JSON.stringify(user)
  });

  const pairs: string[] = [];
  for (const [k, v] of params.entries()) {
    pairs.push(`${k}=${v}`);
  }
  pairs.sort((a, b) => a.localeCompare(b));

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(pairs.join('\n')).digest('hex');
  params.set('hash', hash);
  return params.toString();
}

describe('telegramAuth', () => {
  const botToken = '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11';

  it('verifies valid initData', () => {
    const initData = buildSignedInitData(botToken, { id: 999888, first_name: 'Budi' });
    const verified = verifyTelegramInitData(initData, botToken);
    expect(verified).not.toBeNull();
    expect(verified?.user.id).toBe('999888');
    expect(verified?.user.firstName).toBe('Budi');
  });

  it('rejects tampered initData', () => {
    const initData = buildSignedInitData(botToken, { id: 999888, first_name: 'Budi' });
    const tampered = initData.replace('Budi', 'Mallory');
    expect(verifyTelegramInitData(tampered, botToken)).toBeNull();
  });

  it('rejects expired initData', () => {
    const oldDate = Math.floor(Date.now() / 1000) - 90000;
    const initData = buildSignedInitData(botToken, { id: 999888 }, oldDate);
    expect(verifyTelegramInitData(initData, botToken, 86400)).toBeNull();
  });
});
