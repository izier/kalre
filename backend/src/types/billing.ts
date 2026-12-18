import type { WebPlan } from './webCheckout.js';

export type IapStore = 'google_play' | 'apple_store';
export type IapReceiptStatus = 'active' | 'grace' | 'canceled' | 'refunded' | 'expired';
export type PppTier = 'id' | 'emerging' | 'tier1';

export interface PppPlanItem {
  plan: WebPlan;
  productId: string;
  days: number;
  currency: string;
  amountMinor: number;
  priceDisplay: string;
}

export interface PppCatalog {
  countryCode: string;
  tier: PppTier;
  currency: string;
  plans: PppPlanItem[];
}

export interface IapReceiptRecord {
  id: string;
  accountId: string;
  store: IapStore;
  productId: string;
  plan: WebPlan;
  transactionId: string;
  originalTransactionId?: string;
  purchaseToken?: string;
  countryCode?: string;
  currency: string;
  amountMinor: number;
  status: IapReceiptStatus;
  expiresAt: string;
  verifiedAt: string;
  updatedAt: string;
}

export interface VerifiedPurchasePayload {
  store: IapStore;
  productId: string;
  plan: WebPlan;
  transactionId: string;
  originalTransactionId?: string;
  purchaseToken?: string;
  countryCode?: string;
  currency: string;
  amountMinor: number;
  status: IapReceiptStatus;
  expiresAt: string;
}

export interface IapNotificationEvent {
  store: IapStore;
  transactionId: string;
  status: IapReceiptStatus;
  expiresAt?: string;
  productId?: string;
}

export interface IapVerifier {
  verifyPurchase(input: {
    store: IapStore;
    productId: string;
    transactionId: string;
    purchaseToken?: string;
    countryCode?: string;
  }): Promise<VerifiedPurchasePayload | null>;
  parseNotification?(
    body: unknown,
    headers: Record<string, string | string[] | undefined>
  ): Promise<IapNotificationEvent | null>;
}
