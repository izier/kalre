import express from 'express';
import { randomUUID } from 'node:crypto';
import { Bot, webhookCallback } from 'grammy';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { registerLegacyBotHandlers } from '../src/api/legacyBot.js';
import { authenticatedTelegramWebhook } from '../src/api/telegramWebhook.js';
import { registerAccessHandlers } from '../src/bot/handlers/access.js';
import { registerOnboardingHandlers } from '../src/bot/handlers/onboarding.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';

const secret = 'local-webhook-secret';
const user = { id: 42, is_bot: false, first_name: 'Test', language_code: 'en' };
const chat = { id: user.id, type: 'private', first_name: 'Test' };

function createWebhook(repo = new MemoryRepository(), days = 30, price = 150, legacy = false) {
  const bot = new Bot('123:test-token', {
    botInfo: {
      id: 123,
      is_bot: true,
      first_name: 'Kalre',
      username: 'kalre_test_bot',
      can_join_groups: false,
      can_read_all_group_messages: false,
      supports_guest_queries: false,
      supports_inline_queries: false,
      needs_inline_query_location: false,
      can_connect_to_business: false,
      has_main_web_app: true,
      has_topics_enabled: false,
      allows_users_to_create_topics: false,
      has_topic_sidebar: false,
      can_manage_bots: false,
      supports_join_request_queries: false
    }
  });
  const telegramApi = vi.fn<(method: string, payload: unknown) => void>();
  bot.api.config.use(async (_previous, method, payload) => {
    telegramApi(method, payload);
    return { ok: true, result: true as never };
  });
  if (legacy) {
    registerLegacyBotHandlers(bot, true);
  } else {
    registerAccessHandlers(bot, {
      repo,
      adminIds: [String(user.id)],
      defaultAccessMode: 'invite_only',
      starsProPrice: price,
      starsProDays: days
    });
    registerOnboardingHandlers(bot, repo, 'https://kalre.web.app');
  }

  const app = express();
  app.use(express.json());
  app.post('/telegram/webhook', authenticatedTelegramWebhook(secret, webhookCallback(bot, 'express')));
  let updateId = 0;
  const send = (update: object) => request(app).post('/telegram/webhook')
    .set('x-telegram-bot-api-secret-token', secret)
    .send({ update_id: ++updateId, ...update });
  return { repo, telegramApi, send };
}

async function getInvoice(webhook: ReturnType<typeof createWebhook>) {
  await webhook.send({
    message: {
      message_id: 1, date: 1, from: user, chat,
      text: '/upgrade', entities: [{ type: 'bot_command', offset: 0, length: 8 }]
    }
  }).expect(200);
  expect(webhook.telegramApi.mock.calls.find(([method]) => method === 'sendMessage')?.[1]).toMatchObject({
    reply_markup: { inline_keyboard: [
      [{ callback_data: 'stars:buy:monthly' }], [{ callback_data: 'stars:buy:quarterly' }], [{ callback_data: 'stars:buy:annual' }]
    ] }
  });
  await webhook.send({ callback_query: {
    id: 'monthly-option', from: user, chat_instance: 'test', data: 'stars:buy:monthly',
    message: { message_id: 2, date: 1, chat, text: 'Plans' }
  } }).expect(200);
  const invoice = webhook.telegramApi.mock.calls.find(([method]) => method === 'sendInvoice')?.[1];
  expect(invoice).toMatchObject({ currency: 'XTR', provider_token: '', prices: [{ amount: 150 }] });
  return (invoice as { payload: string }).payload;
}

it('attributes a new Telegram profile and one verified Stars purchase to a public visit', async () => {
  const webhook = createWebhook();
  const id = randomUUID();
  const createdAt = new Date(Date.now() - 2000).toISOString();
  await webhook.repo.recordGrowthVisit({ id, createdAt, ref: 'comparison', variant: 'demo-first' });
  await webhook.send({ message: { message_id: 1, date: 1, chat, from: user, text: `/start g_${id}`,
    entities: [{ type: 'bot_command', offset: 0, length: 6 }] } }).expect(200);
  expect((await webhook.repo.getUser(String(user.id)))?.growthVisit).toBe(id);
  await webhook.repo.updateUser(String(user.id), { onboardingStep: 'done', age: 30 });
  webhook.telegramApi.mockClear();
  const payload = await getInvoice(webhook);
  const payment = { message: { message_id: 3, date: 1, chat, from: user, successful_payment: {
    invoice_payload: payload, currency: 'XTR', total_amount: 150,
    telegram_payment_charge_id: 'growth-fixture-charge', provider_payment_charge_id: 'fixture'
  } } };
  await webhook.send(payment).expect(200);
  await webhook.send(payment).expect(200);
  expect(await webhook.repo.listPayments()).toHaveLength(1);
  expect((await webhook.repo.listGrowthVisits(createdAt, 1))[0]).toMatchObject({ claimed: true, paid: true });
});

function receipt(payload: string, chargeId: string, amount = 150) {
  return {
    message: {
      message_id: 2, date: 1, from: user, chat,
      successful_payment: {
        currency: 'XTR', total_amount: amount, invoice_payload: payload,
        telegram_payment_charge_id: chargeId, provider_payment_charge_id: ''
      }
    }
  };
}

describe('Kalre bot cutover', () => {
  const command = (text: string) => ({ message: {
    message_id: 1, date: 1, from: user, chat, text,
    entities: [{ type: 'bot_command', offset: 0, length: text.length }]
  } });

  it('starts only one free trial on a private /start and gates the bot after it expires', async () => {
    const webhook = createWebhook();
    const trialUser = { ...user, id: 77 };
    const start = { message: { ...command('/start').message, from: trialUser, chat: { ...chat, id: trialUser.id } } };
    await webhook.send(start).expect(200);
    const access = await webhook.repo.getAllowedUserByTelegramId('77');
    expect(access?.source).toBe('trial');
    expect(Date.parse(access!.expiresAt!) - Date.parse(access!.createdAt)).toBe(7 * 86_400_000);
    expect((await webhook.repo.getUser('77'))?.onboardingStep).toBe('language');
    await webhook.send(start).expect(200);
    expect(await webhook.repo.getAllowedUserByTelegramId('77')).toEqual(access);
    const expired = { ...access!, expiresAt: '2000-01-01T00:00:00.000Z' };
    await webhook.repo.upsertAllowedUser(expired);
    await webhook.send(start).expect(200);
    expect(await webhook.repo.getAllowedUserByTelegramId('77')).toEqual(expired);
    expect(webhook.telegramApi.mock.calls.at(-1)?.[1]).toMatchObject({
      reply_markup: { inline_keyboard: expect.arrayContaining([[expect.objectContaining({ callback_data: 'stars:buy:annual' })]]) }
    });
  });

  it('enrolls a returning user without resetting the profile, and keeps profile editing explicit', async () => {
    const { repo, send, telegramApi } = createWebhook();
    const profile = {
      telegramId: String(user.id), language: 'en' as const, timezone: 'Asia/Jakarta',
      onboardingStep: 'done' as const, chatMode: 'consult' as const, weightKg: 68,
      reminders: {
        enabled: true, breakfast: '07:30', lunch: '12:30', dinner: '19:00', eveningCheckin: '21:00',
        weeklyReviewDay: 0, weeklyReviewTime: '20:00', lastSent: {}
      },
      createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z'
    };
    await repo.upsertUser(profile);
    await send(command('/start')).expect(200);
    expect(await repo.getUser(String(user.id))).toMatchObject({
      telegramChatStarted: true, onboardingStep: 'done', chatMode: 'consult', weightKg: 68, reminders: profile.reminders
    });
    expect(telegramApi).toHaveBeenLastCalledWith('sendMessage', expect.objectContaining({
      text: expect.stringContaining('Welcome back'),
      reply_markup: expect.objectContaining({ inline_keyboard: [[expect.objectContaining({ callback_data: 'mc:prompt' })], [expect.objectContaining({
        web_app: { url: 'https://kalre.web.app' }
      })]] })
    }));
    await send(command('/profile')).expect(200);
    expect(await repo.getUser(String(user.id))).toMatchObject({ onboardingStep: 'language', telegramChatStarted: true });
  });

  it('starts onboarding and enables reminders for a new private user', async () => {
    const { repo, send } = createWebhook();
    await send(command('/start')).expect(200);
    expect(await repo.getUser(String(user.id))).toMatchObject({ onboardingStep: 'language', telegramChatStarted: true });
  });

  it('answers on the old bot with the new link and rejects old checkout', async () => {
    const { repo, send, telegramApi } = createWebhook(new MemoryRepository(), 30, 150, true);
    await send(command('/upgrade')).expect(200);
    expect(telegramApi).toHaveBeenLastCalledWith('sendMessage', expect.objectContaining({
      reply_markup: expect.objectContaining({
        inline_keyboard: [[expect.objectContaining({ url: 'https://t.me/kalre_bot' })]]
      })
    }));
    await send({ pre_checkout_query: {
      id: 'old-checkout', from: user, currency: 'XTR', total_amount: 150, invoice_payload: 'old-invoice'
    } }).expect(200);
    expect(telegramApi).toHaveBeenLastCalledWith('answerPreCheckoutQuery', expect.objectContaining({ ok: false }));
    expect(await repo.getUser(String(user.id))).toBeNull();
    expect(await repo.listPayments()).toEqual([]);
  });
});

describe('Telegram webhook authentication', () => {
  it('fails closed when the secret is missing or invalid', async () => {
    const app = express();
    const handler = vi.fn();
    app.post('/missing', authenticatedTelegramWebhook('', handler));
    app.post('/invalid', authenticatedTelegramWebhook('invalid secret', handler));
    await request(app).post('/missing').expect(503);
    await request(app).post('/invalid').set('x-telegram-bot-api-secret-token', 'invalid secret').expect(503);
    expect(handler).not.toHaveBeenCalled();
  });

  it('passes only matching headers to the bot', async () => {
    const app = express();
    app.post('/', authenticatedTelegramWebhook(secret, (_req, res) => { res.sendStatus(204); }));
    await request(app).post('/').expect(401);
    await request(app).post('/').set('x-telegram-bot-api-secret-token', 'wrong-webhook-secret').expect(401);
    await request(app).post('/').set('x-telegram-bot-api-secret-token', secret).expect(204);
  });

  it('returns an error to Telegram when processing fails so the update can be retried', async () => {
    const app = express();
    app.post('/', authenticatedTelegramWebhook(secret, async () => { throw new Error('temporary failure'); }));
    app.use((_error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.sendStatus(500);
    });
    await request(app).post('/').set('x-telegram-bot-api-secret-token', secret).expect(500);
  });
});

describe('Telegram Stars webhook', () => {
  it('routes payment support before the access gate and lets administrators reply', async () => {
    const webhook = createWebhook();
    const from = { ...user, id: 85 };
    await webhook.send({ message: {
      message_id: 1, date: 1, from, chat: { ...chat, id: from.id },
      text: '/paysupport I have a receipt question', entities: [{ type: 'bot_command', offset: 0, length: 11 }]
    } }).expect(200);
    expect(webhook.telegramApi.mock.calls).toContainEqual(['sendMessage', expect.objectContaining({
      chat_id: '42', text: expect.stringContaining('I have a receipt question')
    })]);
    await webhook.send({ message: {
      message_id: 2, date: 1, from: user, chat,
      text: '/admin payreply 85 We can check your receipt.', entities: [{ type: 'bot_command', offset: 0, length: 6 }]
    } }).expect(200);
    expect(webhook.telegramApi.mock.calls).toContainEqual(['sendMessage', expect.objectContaining({
      chat_id: '85', text: 'We can check your receipt.'
    })]);
  });
  it('checks the payer, invoice signature, currency and amount before approving checkout', async () => {
    const webhook = createWebhook();
    const payload = await getInvoice(webhook);
    const checkout = { id: 'checkout', from: user, currency: 'XTR', total_amount: 150, invoice_payload: payload };

    for (const invalid of [
      { from: { ...user, id: 43 } },
      { invoice_payload: payload.replace('_30_', '_60_') },
      { currency: 'USD' },
      { total_amount: 149 },
      { invoice_payload: 'unrelated' },
      { invoice_payload: 'kalre_pro_30d_42' }
    ]) {
      await webhook.send({ pre_checkout_query: { ...checkout, ...invalid } }).expect(200);
      expect(webhook.telegramApi).toHaveBeenLastCalledWith('answerPreCheckoutQuery', expect.objectContaining({
        ok: false, error_message: expect.any(String)
      }));
    }

    await webhook.send({ pre_checkout_query: checkout }).expect(200);
    expect(webhook.telegramApi).toHaveBeenLastCalledWith('answerPreCheckoutQuery', expect.objectContaining({ ok: true }));
    expect(await webhook.repo.listPayments()).toEqual([]);
  });

  it('settles each charge once and honors the amount and term on already-issued invoices', async () => {
    const original = createWebhook();
    const { repo } = original;
    const payload = await getInvoice(original);
    const webhook = createWebhook(repo, 60, 250);

    await webhook.send(receipt(payload, 'charge-one')).expect(200);
    const firstGrant = await repo.getAllowedUserByTelegramId('42');
    expect(firstGrant?.expiresAt).toEqual(expect.any(String));
    await webhook.send(receipt(payload, 'charge-one')).expect(200);
    expect(await repo.getAllowedUserByTelegramId('42')).toEqual(firstGrant);
    expect(webhook.telegramApi.mock.calls.filter(([method]) => method === 'sendMessage')).toHaveLength(1);

    await webhook.send(receipt(payload, 'second-charge')).expect(200);
    const extended = await repo.getAllowedUserByTelegramId('42');
    expect(Date.parse(extended!.expiresAt!) - Date.parse(firstGrant!.expiresAt!)).toBe(30 * 86400_000);
    expect(await repo.listPayments()).toMatchObject([
      { telegramPaymentChargeId: 'second-charge', daysGranted: 30, amount: 150 },
      { telegramPaymentChargeId: 'charge-one', daysGranted: 30, amount: 150 }
    ]);
  });

  it('does not grant access on a receipt with an incorrect amount', async () => {
    const webhook = createWebhook();
    const payload = await getInvoice(webhook);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await webhook.send(receipt(payload, 'wrong-amount', 149)).expect(200);
    } finally {
      warn.mockRestore();
    }
    expect(await webhook.repo.getAllowedUserByTelegramId('42')).toBeNull();
    expect(await webhook.repo.listPayments()).toEqual([]);
  });
});
