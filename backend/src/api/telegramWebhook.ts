import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { KalreRepository } from '../db/repository.js';
import { isTelegramWebhookSecret } from '../services/telegramAuth.js';

export const CLAIMED_TELEGRAM_UPDATE = Symbol('claimedTelegramUpdate');

export function authenticatedTelegramWebhook(
  secret: string,
  handleWebhook: RequestHandler,
  repo?: KalreRepository
): RequestHandler {
  const expected = isTelegramWebhookSecret(secret) ? Buffer.from(secret) : null;

  return (req, res, next) => {
    if (!expected) {
      res.status(503).json({ error: 'Telegram webhook is not configured' });
      return;
    }

    const incoming = Buffer.from(req.header('x-telegram-bot-api-secret-token') ?? '');
    if (incoming.length !== expected.length || !timingSafeEqual(incoming, expected)) {
      res.status(401).json({ error: 'Invalid webhook secret' });
      return;
    }

    const run = async () => {
      const updateId = (req.body as { update_id?: unknown } | undefined)?.update_id;
      if (repo && typeof updateId === 'number' && Number.isSafeInteger(updateId)) {
        const claimed = await repo.claimTelegramUpdate(updateId);
        if (!claimed) {
          res.status(200).json({ ok: true, duplicate: true });
          return;
        }
        if (req.body && typeof req.body === 'object') {
          Object.defineProperty(req.body, CLAIMED_TELEGRAM_UPDATE, { value: true, enumerable: false });
        }
      }
      await handleWebhook(req, res, next);
    };

    void run().catch(next);
  };
}
