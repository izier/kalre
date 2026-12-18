import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { AllowedUserRecord, PaymentRecord } from '../types/domain.js';

function signInvoice(terms: string, botToken: string): string {
  return createHmac('sha256', botToken).update(terms).digest('base64url');
}

export function createStarsInvoicePayload(payer: number, days: number, price: number, botToken: string): string {
  const terms = `kalre_pro_v1_${payer}_${days}_${price}`;
  return `${terms}.${signInvoice(terms, botToken)}`;
}

export function getStarsInvoiceDays(
  payment: { invoice_payload: string; currency: string; total_amount: number },
  payer: number,
  botToken: string
): number | null {
  if (payment.currency !== 'XTR' || !Number.isSafeInteger(payment.total_amount) || payment.total_amount <= 0) {
    return null;
  }

  const signed = /^(kalre_pro_v1_([1-9]\d*)_([1-9]\d*)_([1-9]\d*))\.([A-Za-z0-9_-]{43})$/.exec(payment.invoice_payload);
  if (!signed) return null;
  const [, terms, buyer, term, price, signature] = signed;
  const days = Number(term);
  if (buyer !== String(payer) || Number(price) !== payment.total_amount || !Number.isSafeInteger(days)) {
    return null;
  }
  const expected = signInvoice(terms, botToken);
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected)) ? days : null;
}

export function starsPaymentId(chargeId: string): string {
  return `stars_${createHash('sha256').update(chargeId).digest('hex')}`;
}

export function createStarsAccessGrant(
  payment: Omit<PaymentRecord, 'id'>,
  displayName: string,
  existing?: AllowedUserRecord
): AllowedUserRecord | null {
  if (existing?.status === 'revoked') return null;
  const paidAt = Date.parse(payment.createdAt);
  const currentExpiry = existing?.expiresAt ? Date.parse(existing.expiresAt) : 0;
  const lifetime = existing?.status === 'active' && existing.expiresAt === null;
  const expiresAt = lifetime
    ? null
    : new Date(Math.max(paidAt, currentExpiry || 0) + payment.daysGranted * 86400_000).toISOString();
  const username = payment.username ?? existing?.username;
  const note = lifetime ? existing.note : `Stars (${payment.amount} XTR)`;

  return {
    id: `id_${payment.telegramId}`,
    telegramId: payment.telegramId,
    ...(username ? { username } : {}),
    displayName,
    status: 'active',
    source: lifetime ? existing.source : 'stars',
    expiresAt,
    ...(note === undefined ? {} : { note }),
    createdAt: existing?.createdAt ?? payment.createdAt,
    updatedAt: payment.createdAt
  };
}
