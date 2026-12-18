export const webPlans = {
  monthly: { amountIdr: 49_000, days: 30 },
  quarterly: { amountIdr: 119_000, days: 90 },
  annual: { amountIdr: 399_000, days: 365 }
} as const;

export type WebPlan = keyof typeof webPlans;
export type CheckoutState = 'created' | 'pending' | 'paid' | 'expired' | 'canceled' | 'failed' | 'partial_refund' | 'refunded';

export interface SandboxOrder {
  id: string;
  owner: string;
  plan: WebPlan;
  amountIdr: number;
  days: number;
  state: CheckoutState;
  createdAt: string;
  paidAt?: string;
  checkoutUrl?: string;
}
