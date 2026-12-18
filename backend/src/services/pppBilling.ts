import { createHash } from 'node:crypto';
import type { IapReceiptRecord, IapStore, PppCatalog, PppPlanItem } from '../types/billing.js';
import type { AllowedUserRecord } from '../types/domain.js';
import { webPlans, type WebPlan } from '../types/webCheckout.js';

export const IAP_PRODUCT_IDS: Record<WebPlan, string> = {
  monthly: 'kalre_pro_monthly',
  quarterly: 'kalre_pro_quarterly',
  annual: 'kalre_pro_annual'
};

export function planFromProductId(productId: string): WebPlan | null {
  for (const [plan, id] of Object.entries(IAP_PRODUCT_IDS) as Array<[WebPlan, string]>) {
    if (id === productId) return plan;
  }
  return null;
}

const emergingCountries = new Set([
  'MY', 'TH', 'PH', 'VN', 'IN', 'BR', 'MX', 'CO', 'PE', 'AR', 'TR', 'PK', 'BD', 'NG', 'EG', 'KE', 'ZA', 'LK'
]);

const indonesiaTimezones = new Set([
  'Asia/Jakarta', 'Asia/Pontianak', 'Asia/Makassar', 'Asia/Jayapura'
]);

export function resolveCountryCode(explicit?: string, timezone?: string): string {
  const clean = explicit?.trim().toUpperCase();
  if (clean && /^[A-Z]{2}$/.test(clean) && clean !== 'XX' && clean !== 'T1') return clean;
  if (timezone && indonesiaTimezones.has(timezone)) return 'ID';
  return 'US';
}

export function resolvePppCatalog(countryCode?: string, timezone?: string): PppCatalog {
  const country = resolveCountryCode(countryCode, timezone);
  if (country === 'ID') {
    const plans: PppPlanItem[] = [
      { plan: 'monthly', productId: IAP_PRODUCT_IDS.monthly, days: webPlans.monthly.days, currency: 'IDR', amountMinor: 49_000, priceDisplay: 'Rp49.000' },
      { plan: 'quarterly', productId: IAP_PRODUCT_IDS.quarterly, days: webPlans.quarterly.days, currency: 'IDR', amountMinor: 119_000, priceDisplay: 'Rp119.000' },
      { plan: 'annual', productId: IAP_PRODUCT_IDS.annual, days: webPlans.annual.days, currency: 'IDR', amountMinor: 399_000, priceDisplay: 'Rp399.000' }
    ];
    return { countryCode: country, tier: 'id', currency: 'IDR', plans };
  }
  if (emergingCountries.has(country)) {
    const plans: PppPlanItem[] = [
      { plan: 'monthly', productId: IAP_PRODUCT_IDS.monthly, days: webPlans.monthly.days, currency: 'USD', amountMinor: 249, priceDisplay: '$2.49' },
      { plan: 'quarterly', productId: IAP_PRODUCT_IDS.quarterly, days: webPlans.quarterly.days, currency: 'USD', amountMinor: 649, priceDisplay: '$6.49' },
      { plan: 'annual', productId: IAP_PRODUCT_IDS.annual, days: webPlans.annual.days, currency: 'USD', amountMinor: 1999, priceDisplay: '$19.99' }
    ];
    return { countryCode: country, tier: 'emerging', currency: 'USD', plans };
  }
  const plans: PppPlanItem[] = [
    { plan: 'monthly', productId: IAP_PRODUCT_IDS.monthly, days: webPlans.monthly.days, currency: 'USD', amountMinor: 499, priceDisplay: '$4.99' },
    { plan: 'quarterly', productId: IAP_PRODUCT_IDS.quarterly, days: webPlans.quarterly.days, currency: 'USD', amountMinor: 1299, priceDisplay: '$12.99' },
    { plan: 'annual', productId: IAP_PRODUCT_IDS.annual, days: webPlans.annual.days, currency: 'USD', amountMinor: 3999, priceDisplay: '$39.99' }
  ];
  return { countryCode: country, tier: 'tier1', currency: 'USD', plans };
}

export function iapReceiptId(store: IapStore, transactionId: string): string {
  const hash = createHash('sha256').update(transactionId).digest('hex');
  return `${store}_${hash}`;
}

export function passiveSyncReceiptId(kind: 'activity' | 'weight', source: string, externalId: string): string {
  const hash = createHash('sha256').update(`${kind}:${source}:${externalId}`).digest('hex').slice(0, 32);
  return `ps_${kind}_${hash}`;
}

export function reconcileIapAccess(
  accountId: string,
  displayName: string | undefined,
  existing: AllowedUserRecord | null,
  receipts: IapReceiptRecord[],
  now = new Date()
): AllowedUserRecord | null {
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  if (existing?.status === 'revoked') return existing;
  if (existing?.status === 'active' && existing.expiresAt === null) return existing;

  let latestIapMs = 0;
  let latestIapIso: string | null = null;
  for (const r of receipts) {
    if (r.status !== 'active' && r.status !== 'grace' && r.status !== 'canceled') continue;
    const ms = Date.parse(r.expiresAt);
    if (Number.isFinite(ms) && ms > nowMs && ms > latestIapMs) {
      latestIapMs = ms;
      latestIapIso = r.expiresAt;
    }
  }

  const existingMs = existing?.expiresAt ? Date.parse(existing.expiresAt) : 0;

  if (latestIapIso) {
    // Only overwrite expiresAt if no existing non-IAP grant exceeds the active IAP period.
    const preserveExistingExpiry = existing && existing.source !== 'iap' && existing.status === 'active' && existingMs > latestIapMs;
    const finalExpiry = preserveExistingExpiry ? existing.expiresAt! : latestIapIso;
    const finalSource = preserveExistingExpiry ? existing.source : 'iap';
    return {
      id: existing?.id ?? `id_${accountId}`,
      telegramId: existing?.telegramId ?? accountId,
      ...(existing?.username ? { username: existing.username } : {}),
      displayName: displayName || existing?.displayName,
      status: 'active',
      source: finalSource,
      expiresAt: finalExpiry,
      note: finalSource === 'iap' ? 'Mobile Store Subscription' : existing?.note,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso
    };
  }

  // If no active IAP receipt remains and access came from IAP, expire access right away.
  if (existing?.source === 'iap' && existing.status === 'active') {
    const expiredAt = new Date(nowMs - 1000).toISOString();
    return {
      ...existing,
      expiresAt: existingMs < nowMs ? existing.expiresAt : expiredAt,
      updatedAt: nowIso
    };
  }

  return existing;
}
