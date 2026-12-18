import type { Express, Request, RequestHandler } from 'express';
import { z } from 'zod';
import type { KalreRepository } from '../db/repository.js';
import { MidtransSandbox, reconcileSandboxOrder, sandboxAccessUntil } from '../services/midtransSandbox.js';
import type { SandboxOrder } from '../types/webCheckout.js';

const orderId = z.string().regex(/^kalre-sb-[a-f0-9]{32}$/);
const createInput = z.object({ plan: z.enum(['monthly', 'quarterly', 'annual']), requestId: z.string().uuid() }).strict();

function receipt(order: SandboxOrder) {
  const { id, plan, amountIdr, days, state, createdAt, paidAt, checkoutUrl } = order;
  return { id, plan, amountIdr, days, state, createdAt, paidAt,
    ...(['created', 'pending'].includes(state) && { checkoutUrl }) };
}

export function registerSandboxCheckout(
  app: Express, repo: KalreRepository, gateway: MidtransSandbox, requireAuth: RequestHandler, accountId: (req: Request) => string
) {
  const activeCheckouts = new Map<string, Promise<string>>();
  const refresh = async (order: SandboxOrder) => {
    const raw = await gateway.status(order.id);
    if (!raw) return order;
    return await repo.changeSandboxOrder(order.id, (current) => current && reconcileSandboxOrder(current, raw)) ?? order;
  };
  const requireOwner: RequestHandler = async (req, res, next) => {
    try {
      const owner = accountId(req);
      const user = await repo.getUser(owner);
      if (!user || user.onboardingStep !== 'done' || (!owner.startsWith('web_') && !user.linkedProviders?.firebaseUid)) {
        res.sendStatus(403);
        return;
      }
      next();
    } catch { res.sendStatus(500); }
  };

  app.get('/api/billing/sandbox', requireAuth, requireOwner, async (req, res) => {
    try {
      const orders = await repo.listSandboxOrders(accountId(req));
      res.json({ sandbox: true, simulatedAccessUntil: sandboxAccessUntil(orders), orders: orders.map(receipt) });
    } catch { res.sendStatus(500); }
  });
  app.post('/api/billing/sandbox', requireAuth, requireOwner, async (req, res) => {
    const input = createInput.safeParse(req.body);
    if (!input.success) { res.sendStatus(422); return; }
    const candidate = gateway.newOrder(accountId(req), input.data.plan, input.data.requestId);
    try {
      const order = await repo.changeSandboxOrder(candidate.id, (current) => current ?? candidate);
      if (!order || order.owner !== candidate.owner || order.plan !== candidate.plan) { res.sendStatus(409); return; }
      if (order.checkoutUrl || order.state !== 'created') { res.json(receipt(order)); return; }
      let pending = activeCheckouts.get(order.id);
      if (!pending) {
        pending = (async () => {
          const url = await gateway.start(order);
          await repo.changeSandboxOrder(order.id, (current) => current && { ...current, checkoutUrl: url });
          return url;
        })().finally(() => { activeCheckouts.delete(order.id); });
        activeCheckouts.set(order.id, pending);
      }
      await pending;
      const updated = await repo.getSandboxOrder(order.id);
      if (!updated) { res.sendStatus(404); return; }
      res.status(201).json(receipt(updated));
    } catch { res.status(502).json({ error: 'Sandbox checkout could not start.' }); }
  });
  app.post('/api/billing/sandbox/:id/status', requireAuth, requireOwner, async (req, res) => {
    const input = orderId.safeParse(req.params.id);
    if (!input.success) { res.sendStatus(404); return; }
    try {
      const order = await repo.getSandboxOrder(input.data);
      if (!order || order.owner !== accountId(req)) { res.sendStatus(404); return; }
      res.json(receipt(await refresh(order)));
    } catch { res.sendStatus(502); }
  });
  app.post('/api/billing/midtrans/sandbox/notification', async (req, res) => {
    const id = gateway.authenticNotification(req.body);
    if (!id) { res.sendStatus(401); return; }
    try {
      const order = await repo.getSandboxOrder(id);
      if (order) await refresh(order);
      res.sendStatus(200);
    } catch { res.sendStatus(502); }
  });
}
