import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { webPlans, type SandboxOrder, type WebPlan } from '../types/webCheckout.js';

const host = 'https://app.sandbox.midtrans.com';
const statusHost = 'https://api.sandbox.midtrans.com';
const money = z.string().regex(/^\d{1,12}(?:\.00)?$/).transform(Number);
const statusInput = z.object({
  order_id: z.string(), gross_amount: money, status_code: z.string(),
  transaction_status: z.string(), fraud_status: z.string().optional()
});

export function reconcileSandboxOrder(order: SandboxOrder, raw: unknown, now = new Date()): SandboxOrder {
  const result = statusInput.safeParse(raw);
  if (!result.success || result.data.order_id !== order.id || result.data.gross_amount !== order.amountIdr) {
    throw new Error('Midtrans status does not match the order');
  }
  const { status_code, transaction_status, fraud_status } = result.data;
  if (order.state === 'refunded') return order;
  switch (transaction_status) {
    case 'refund':
      return { ...order, state: 'refunded' };
    case 'partial_refund':
      return { ...order, paidAt: order.paidAt ?? now.toISOString(), state: 'partial_refund' };
  }
  if (order.state === 'paid' || order.state === 'partial_refund') return order;
  if (status_code === '200' && ((transaction_status === 'settlement' && (!fraud_status || fraud_status === 'accept')) ||
    (transaction_status === 'capture' && fraud_status === 'accept'))) {
    return { ...order, paidAt: order.paidAt ?? now.toISOString(), state: 'paid' };
  }
  if (['expired', 'canceled', 'failed'].includes(order.state)) return order;
  const unpaidStates = { pending: 'pending', authorize: 'pending', expire: 'expired', cancel: 'canceled', deny: 'failed', failure: 'failed' } as const;
  const state = unpaidStates[transaction_status as keyof typeof unpaidStates];
  return state ? { ...order, state } : order;
}

export function sandboxAccessUntil(orders: SandboxOrder[]): string | null {
  const eligible = orders.filter((order) => order.paidAt && ['paid', 'partial_refund'].includes(order.state))
    .sort((a, b) => a.paidAt!.localeCompare(b.paidAt!));
  const expiry = eligible.reduce((until, order) => Math.max(until, Date.parse(order.paidAt!)) + order.days * 86_400_000, 0);
  return expiry ? new Date(expiry).toISOString() : null;
}

const notificationFields = z.object({
  order_id: z.string().regex(/^kalre-sb-[a-f0-9]{32}$/),
  gross_amount: z.string().regex(/^\d{1,12}(?:\.00)?$/), status_code: z.string().regex(/^\d{3}$/),
  signature_key: z.string().regex(/^[a-fA-F0-9]{128}$/)
});

export class MidtransSandbox {
  private readonly authorization: string;
  constructor(private readonly key: string, private readonly send = fetch) {
    if (!key.startsWith('SB-Mid-server-')) throw new Error('A Midtrans sandbox server key is required');
    this.authorization = 'Basic ' + Buffer.from(key + ':').toString('base64');
  }

  newOrder(owner: string, plan: WebPlan, requestId: string): SandboxOrder {
    const id = 'kalre-sb-' + createHmac('sha256', this.key).update(JSON.stringify([owner, requestId])).digest('hex').slice(0, 32);
    return { id, owner, plan, ...webPlans[plan], state: 'created', createdAt: new Date().toISOString() };
  }

  async start(order: SandboxOrder): Promise<string> {
    const result = await this.send(host + '/snap/v1/transactions', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: { Authorization: this.authorization, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ transaction_details: { order_id: order.id, gross_amount: order.amountIdr },
        item_details: [{ id: order.plan, price: order.amountIdr, quantity: 1, name: 'Kalre ' + order.plan }] })
    });
    if (!result.ok) throw new Error('Snap could not create a sandbox checkout');
    const input = z.object({ redirect_url: z.string().url() }).parse(await result.json());
    const redirect = new URL(input.redirect_url);
    if (redirect.origin !== host || !redirect.pathname.startsWith('/snap/') || redirect.username || redirect.password) {
      throw new Error('Unexpected sandbox checkout URL');
    }
    return redirect.href;
  }

  async status(id: string): Promise<unknown | null> {
    const result = await this.send(statusHost + '/v2/' + encodeURIComponent(id) + '/status', {
      redirect: 'error', signal: AbortSignal.timeout(8_000), headers: { Authorization: this.authorization, Accept: 'application/json' }
    });
    const body: unknown = await result.json();
    if (result.status === 404 || (result.ok && typeof body === 'object' && body && 'status_code' in body && body.status_code === '404')) return null;
    if (!result.ok) throw new Error('Could not verify sandbox payment status');
    return body;
  }

  authenticNotification(body: unknown): string | null {
    const result = notificationFields.safeParse(body);
    if (!result.success) return null;
    const { order_id, gross_amount, status_code, signature_key } = result.data;
    const expected = createHash('sha512').update(order_id + status_code + gross_amount + this.key).digest();
    return timingSafeEqual(expected, Buffer.from(signature_key, 'hex')) ? order_id : null;
  }
}
