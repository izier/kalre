import { randomUUID } from 'node:crypto';
import { InlineKeyboard, type Bot, type Context } from 'grammy';
import type { KalreRepository } from '../../db/repository.js';
import { KALRE_WEBAPP_URL } from '../../config/brand.js';
import { escapeHtml, t } from '../../i18n/index.js';
import {
  checkUserAccess,
  getEffectiveAccessMode,
  grantUserAccess,
  isAdminUser,
  normalizeUsername,
  revokeUserAccess,
  startFreeTrial,
  type AccessCheckResult
} from '../../services/access.js';
import { finishAiCheck, reserveAiCheck } from '../../services/aiQuota.js';
import { getAiContext, runWithAiContext } from '../../services/aiUsage.js';
import { createStarsInvoicePayload, getStarsInvoiceDays } from '../../services/stars.js';
import { isBelowCoachingAge } from '../../services/nutrition.js';
import type { AccessMode, AiFeature, UserProfile } from '../../types/domain.js';

export async function runBotAi<T>(
  ctx: Context,
  user: UserProfile | null | undefined,
  access: AccessCheckResult,
  feature: AiFeature,
  fn: () => Promise<T>,
  repo: KalreRepository,
  accountId?: string
): Promise<T> {
  const outer = getAiContext();
  if (outer?.checkQuota) {
    return fn();
  }
  const userId = accountId ?? user?.telegramId ?? String(ctx.from?.id ?? '');
  const key = randomUUID();
  let hold: Promise<void> | undefined;
  let reserved = false;
  let invoked = false;
  let succeeded = false;
  const language = user?.language ?? (ctx.from?.language_code?.startsWith('en') ? 'en' : 'id');
  try {
    const value = await runWithAiContext({
      userId,
      channel: 'telegram',
      entitlement: access.isAdmin ? 'admin' : access.record?.source === 'trial' ? 'trial' : 'paid',
      feature,
      checkedFeatures: new Set<AiFeature>(),
      onModelInvoke: () => { invoked = true; },
      checkQuota: (requestedFeature) => hold ??= repo.consumeAiQuota(userId, (current) =>
        reserveAiCheck(current, {
          userId,
          feature: requestedFeature,
          language,
          isAdmin: access.isAdmin,
          accessRecord: access.record,
          timezone: user?.timezone
        }, key, key, new Date())
      ).then(() => { reserved = true; })
    }, fn);
    succeeded = true;
    return value;
  } finally {
    const usable = invoked || succeeded;
    if (reserved) {
      await repo.consumeAiQuota(userId, (current) =>
        finishAiCheck(current, userId, key, key, new Date(), usable, user?.timezone)
      ).catch((error) => console.warn('[Kalre] Bot AI check finalization failed:', error instanceof Error ? error.name : 'Unknown'));
    }
  }
}

export interface AccessHandlerOptions {
  repo: KalreRepository;
  adminIds: string[];
  defaultAccessMode: AccessMode;
  starsProPrice: number;
  starsProDays: number;
}

function formatExpiry(expiresAt: string | null, lang: 'id' | 'en'): string {
  if (!expiresAt) return lang === 'id' ? 'Selamanya (Lifetime)' : 'Lifetime';
  return expiresAt.slice(0, 10);
}

async function resolveTelegramChatId(
  repo: KalreRepository,
  targetId: string,
  targetUser: UserProfile | null
): Promise<string | null> {
  if (/^\d+$/.test(targetId)) return targetId;
  if (targetUser?.linkedProviders?.telegramId && /^\d+$/.test(targetUser.linkedProviders.telegramId)) {
    return targetUser.linkedProviders.telegramId;
  }
  const links = await repo.listAccountLinksForAccount(targetId);
  const tgLink = links.find((link) => link.provider === 'telegram' && /^\d+$/.test(link.providerId));
  return tgLink?.providerId ?? null;
}

async function sendStarsInvoice(
  ctx: Context,
  lang: 'id' | 'en',
  starsProPrice: number,
  starsProDays: number,
  botToken: string
): Promise<void> {
  if (!ctx.chat || !ctx.from) return;
  const title = t(lang, 'starsInvoiceTitle', { days: starsProDays });
  const description = t(lang, 'starsInvoiceDescription', { days: starsProDays });
  const payload = createStarsInvoicePayload(ctx.from.id, starsProDays, starsProPrice, botToken);

  await ctx.api.sendInvoice(
    ctx.chat.id,
    title,
    description,
    payload,
    'XTR',
    [{ label: title, amount: starsProPrice }],
    { provider_token: '' }
  );
}

export function registerAccessHandlers(bot: Bot, options: AccessHandlerOptions): void {
  const { repo, adminIds, defaultAccessMode, starsProPrice, starsProDays } = options;
  const starPlans = {
    monthly: { days: starsProDays, price: starsProPrice },
    quarterly: { days: 90, price: Math.round(starsProPrice * 119 / 49) },
    annual: { days: 365, price: Math.round(starsProPrice * 399 / 49) }
  };

  const planKeyboard = (lang: 'id' | 'en') => {
    const labels = lang === 'id' ? ['1 bulan', '3 bulan', '1 tahun'] : ['1 month', '3 months', '1 year'];
    return new InlineKeyboard(Object.entries(starPlans).map(([id, plan], index) => [
      { text: `${labels[index]} · ${plan.price} ⭐`, callback_data: `stars:buy:${id}` }
    ]));
  };

  const purchaseTerms = (lang: 'id' | 'en') => lang === 'id'
    ? `Dengan memilih paket, kamu menyetujui <a href="${KALRE_WEBAPP_URL}/terms">ketentuan Kalre</a>. Pembayaran sekali dengan Telegram Stars.`
    : `By choosing a plan, you agree to the <a href="${KALRE_WEBAPP_URL}/terms">Kalre terms</a>. Each plan is a one-time Telegram Stars payment.`;

  bot.command('terms', async (ctx) => {
    await ctx.reply(`${KALRE_WEBAPP_URL}/terms`);
  });

  bot.command('paysupport', async (ctx) => {
    if (!ctx.from) return;
    const rawTelegramId = String(ctx.from.id);
    const requesterId = await repo.resolveAccountId('telegram', rawTelegramId);
    const user = await repo.getUser(requesterId);
    const id = (user?.language ?? ctx.from.language_code?.slice(0, 2)) !== 'en';
    const description = ctx.match.trim().slice(0, 1600);
    if (ctx.chat.type !== 'private' || !description) {
      await ctx.reply(id
        ? 'Untuk masalah pembayaran, buka chat pribadi dengan Kalre dan ketik /paysupport diikuti penjelasan singkat. Tim Kalre menangani pembelian ini.'
        : 'For payment issues, open a private chat with Kalre and type /paysupport followed by a short description. Kalre handles support for these purchases.');
      return;
    }
    const deliveries = await Promise.allSettled(adminIds.map((adminId) => bot.api.sendMessage(adminId,
      `Kalre payment support · ${requesterId}\n\n${description}\n\nReply with /admin payreply ${requesterId} followed by your message.`)));
    const sent = deliveries.some((delivery) => delivery.status === 'fulfilled');
    await ctx.reply(sent
      ? (id ? 'Pesanmu dikirim ke tim Kalre. Balasan akan muncul di chat ini.' : 'Your request was sent to Kalre. The reply will appear in this chat.')
      : (id ? 'Pesan belum terkirim. Coba lagi nanti.' : 'The request could not be delivered. Try again later.'));
  });

  // Always allow /myid before access guard
  bot.command('myid', async (ctx) => {
    if (!ctx.from) return;
    const user = await repo.getUser(await repo.resolveAccountId('telegram', String(ctx.from.id)));
    const lang = user?.language ?? (ctx.from.language_code?.startsWith('id') ? 'id' : 'en');
    const uname = ctx.from.username ? `@${escapeHtml(ctx.from.username)}` : '-';
    await ctx.reply(t(lang, 'myIdText', { id: String(ctx.from.id), username: uname }), {
      parse_mode: 'HTML'
    });
  });

  // Telegram Stars pre-checkout & payment handlers
  bot.on('pre_checkout_query', async (ctx) => {
    const query = ctx.preCheckoutQuery;
    const days = getStarsInvoiceDays(query, query.from.id, bot.token);
    const fallbackLang = query.from.language_code?.startsWith('id') ? 'id' : 'en';
    if (days === null) {
      await ctx.answerPreCheckoutQuery(false, t(fallbackLang, 'starsInvoiceInvalid'));
      return;
    }
    const accountId = await repo.resolveAccountId('telegram', String(query.from.id));
    const username = query.from.username;
    const [user, existingAccess, usernameAccess] = await Promise.all([
      repo.getUser(accountId),
      repo.getAllowedUserByTelegramId(accountId),
      username ? repo.getAllowedUserByUsername(username) : Promise.resolve(null)
    ]);
    const lang = user?.language ?? fallbackLang;
    if (existingAccess?.status === 'revoked' || usernameAccess?.status === 'revoked') {
      await ctx.answerPreCheckoutQuery(false, t(lang, 'accessDeniedRevoked'));
      return;
    }
    const matchingPlan = Object.values(starPlans).find(
      (plan) => plan.days === days && plan.price === query.total_amount
    );
    if (!matchingPlan) {
      await ctx.answerPreCheckoutQuery(false, t(lang, 'starsInvoiceInvalid'));
      return;
    }
    if (isBelowCoachingAge(user?.age)) {
      await ctx.answerPreCheckoutQuery(false, t(lang, 'adultCoachingOnly'));
      return;
    }
    await ctx.answerPreCheckoutQuery(true);
  });

  bot.on('message:successful_payment', async (ctx) => {
    if (!ctx.from) return;
    const payment = ctx.message.successful_payment;
    const days = getStarsInvoiceDays(payment, ctx.from.id, bot.token);
    if (days === null || !payment.telegram_payment_charge_id) {
      console.warn('[Kalre] Ignored a Stars receipt with invalid invoice details');
      return;
    }

    const rawTelegramId = String(ctx.from.id);
    const telegramId = await repo.resolveAccountId('telegram', rawTelegramId);
    const profile = await repo.getUser(telegramId);
    const lang = profile?.language ?? (ctx.from.language_code?.startsWith('id') ? 'id' : 'en');
    const username = ctx.from.username ?? profile?.username;
    const granted = await repo.recordStarsPayment({
      telegramId,
      username: username ? normalizeUsername(username) : undefined,
      currency: 'XTR',
      amount: payment.total_amount,
      daysGranted: days,
      telegramPaymentChargeId: payment.telegram_payment_charge_id,
      createdAt: new Date().toISOString()
    }, ctx.from.first_name);
    if (!granted) return;
    if (profile?.growthVisit) await repo.markGrowthConversion(telegramId, 'paid')
      .catch(() => console.warn('[Kalre] Could not record growth payment.'));

    await ctx.reply(
      t(lang, 'starsPaymentSuccess', {
        days,
        expiry: formatExpiry(granted.expiresAt, lang)
      }),
      { parse_mode: 'HTML' }
    );
  });

  bot.command('upgrade', async (ctx) => {
    if (!ctx.from) return;
    const accountId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const username = ctx.from.username;
    const [user, existingAccess, usernameAccess] = await Promise.all([
      repo.getUser(accountId),
      repo.getAllowedUserByTelegramId(accountId),
      username ? repo.getAllowedUserByUsername(username) : Promise.resolve(null)
    ]);
    const lang = user?.language ?? (ctx.from.language_code?.startsWith('id') ? 'id' : 'en');
    if (existingAccess?.status === 'revoked' || usernameAccess?.status === 'revoked') {
      await ctx.reply(t(lang, 'accessDeniedRevoked'), { parse_mode: 'HTML' });
      return;
    }
    if (isBelowCoachingAge(user?.age)) {
      await ctx.reply(t(lang, 'adultCoachingOnly'));
      return;
    }
    await ctx.reply(purchaseTerms(lang), { parse_mode: 'HTML', reply_markup: planKeyboard(lang) });
  });

  bot.callbackQuery(/^stars:buy(?::(monthly|quarterly|annual))?$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const accountId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const username = ctx.from.username;
    const [user, existingAccess, usernameAccess] = await Promise.all([
      repo.getUser(accountId),
      repo.getAllowedUserByTelegramId(accountId),
      username ? repo.getAllowedUserByUsername(username) : Promise.resolve(null)
    ]);
    const lang = user?.language ?? (ctx.from.language_code?.startsWith('id') ? 'id' : 'en');
    if (existingAccess?.status === 'revoked' || usernameAccess?.status === 'revoked') {
      await ctx.reply(t(lang, 'accessDeniedRevoked'), { parse_mode: 'HTML' });
      return;
    }
    if (isBelowCoachingAge(user?.age)) {
      await ctx.reply(t(lang, 'adultCoachingOnly'));
      return;
    }
    const selection = ctx.match[1] as keyof typeof starPlans | undefined;
    if (!selection) {
      await ctx.reply(purchaseTerms(lang), { parse_mode: 'HTML', reply_markup: planKeyboard(lang) });
      return;
    }
    const plan = starPlans[selection];
    await sendStarsInvoice(ctx, lang, plan.price, plan.days, bot.token);
  });

  // Request Access flow
  bot.callbackQuery('req:access', async (ctx) => {
    const telegramId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const user = await repo.getUser(telegramId);
    const lang = user?.language ?? (ctx.from.language_code?.startsWith('id') ? 'id' : 'en');

    const existingReq = await repo.getAccessRequest(telegramId);
    if (existingReq?.status === 'pending') {
      await ctx.answerCallbackQuery({ text: t(lang, 'accessRequestAlreadyPending') });
      return;
    }

    await repo.upsertAccessRequest({
      telegramId,
      username: ctx.from.username ? normalizeUsername(ctx.from.username) : undefined,
      firstName: ctx.from.first_name,
      status: 'pending',
      requestedAt: new Date().toISOString()
    });

    await ctx.answerCallbackQuery();
    await ctx.reply(t(lang, 'accessRequestSent'));

    const uname = ctx.from.username ? `@${escapeHtml(ctx.from.username)}` : 'no-username';
    const name = escapeHtml(ctx.from.first_name || 'User');
    const adminText =
      `🙋 <b>New Kalre Access Request</b>\n` +
      `Name: ${name} (${uname})\n` +
      `ID: <code>${telegramId}</code>`;

    const kb = new InlineKeyboard()
      .text('✅ Approve 30d', `adm:ap:30:${telegramId}`)
      .text('✅ Lifetime', `adm:ap:0:${telegramId}`)
      .row()
      .text('❌ Reject', `adm:rj:${telegramId}`);

    for (const adminId of adminIds) {
      await bot.api
        .sendMessage(adminId, adminText, { parse_mode: 'HTML', reply_markup: kb })
        .catch(() => {});
    }
  });

  // Admin inline callbacks
  bot.callbackQuery(/^adm:ap:(\d+):([A-Za-z0-9_-]{1,64})$/, async (ctx) => {
    if (!isAdminUser(String(ctx.from.id), adminIds)) {
      await ctx.answerCallbackQuery({ text: 'Admin only' });
      return;
    }

    const daysNum = Number(ctx.match[1]);
    const targetId = ctx.match[2];
    const days = daysNum === 0 ? null : daysNum;

    const req = await repo.getAccessRequest(targetId);
    const granted = await grantUserAccess({
      repo,
      telegramId: targetId,
      username: req?.username,
      displayName: req?.firstName,
      days,
      source: 'request'
    });

    if (req) {
      await repo.upsertAccessRequest({
        ...req,
        status: 'approved',
        resolvedAt: new Date().toISOString()
      });
    }

    await ctx.answerCallbackQuery({ text: 'Approved!' });
    await ctx.editMessageText(
      `✅ Approved <code>${targetId}</code> (${days ? `${days}d` : 'Lifetime'})`,
      { parse_mode: 'HTML' }
    );

    const targetUser = await repo.getUser(targetId);
    const targetLang = targetUser?.language ?? 'id';
    const chatId = await resolveTelegramChatId(repo, targetId, targetUser);
    if (chatId) {
      await bot.api
        .sendMessage(
          chatId,
          t(targetLang, 'accessApprovedUser', {
            expiry: formatExpiry(granted.expiresAt, targetLang)
          }),
          { parse_mode: 'HTML' }
        )
        .catch(() => {});
    }
  });

  bot.callbackQuery(/^adm:rj:([A-Za-z0-9_-]{1,64})$/, async (ctx) => {
    if (!isAdminUser(String(ctx.from.id), adminIds)) {
      await ctx.answerCallbackQuery({ text: 'Admin only' });
      return;
    }

    const targetId = ctx.match[1];
    const req = await repo.getAccessRequest(targetId);
    if (req) {
      await repo.upsertAccessRequest({
        ...req,
        status: 'rejected',
        resolvedAt: new Date().toISOString()
      });
    }

    await ctx.answerCallbackQuery({ text: 'Rejected' });
    await ctx.editMessageText(`❌ Rejected <code>${targetId}</code>`, { parse_mode: 'HTML' });

    const targetUser = await repo.getUser(targetId);
    const chatId = await resolveTelegramChatId(repo, targetId, targetUser);
    if (chatId) {
      await bot.api
        .sendMessage(chatId, t(targetUser?.language ?? 'id', 'accessRejectedUser'))
        .catch(() => {});
    }
  });

  bot.callbackQuery(/^adm:mode:(invite_only|open)$/, async (ctx) => {
    if (!isAdminUser(String(ctx.from.id), adminIds)) {
      await ctx.answerCallbackQuery({ text: 'Admin only' });
      return;
    }
    const mode = ctx.match[1] as AccessMode;
    await repo.setAppConfig({ accessMode: mode, updatedAt: new Date().toISOString() });
    await ctx.answerCallbackQuery({ text: `Mode: ${mode}` });
    await ctx.reply(`🛡️ Access mode updated to <b>${mode}</b>`, { parse_mode: 'HTML' });
  });

  // /admin commands
  bot.command('admin', async (ctx) => {
    if (!ctx.from) return;
    const callerId = String(ctx.from.id);
    const callerAccountId = await repo.resolveAccountId('telegram', callerId);
    const callerUser = await repo.getUser(callerAccountId);
    const lang = callerUser?.language ?? 'id';

    if (!isAdminUser(callerId, adminIds)) {
      await ctx.reply(t(lang, 'adminOnly'));
      return;
    }

    const raw = (ctx.match ?? '').trim();
    const args = raw ? raw.split(/\s+/) : [];
    const sub = args[0]?.toLowerCase();

    if (sub === 'payreply') {
      const reply = /^payreply\s+([1-9]\d*)\s+([\s\S]{1,1600})$/i.exec(raw);
      if (!reply || ctx.chat.type !== 'private') {
        await ctx.reply('Use /admin payreply <Telegram ID> <message> in private chat.');
        return;
      }
      try {
        await ctx.api.sendMessage(reply[1], reply[2]);
        await ctx.reply('Payment support reply sent.');
      } catch {
        await ctx.reply('Could not deliver the payment support reply.');
      }
      return;
    }

    if (!sub) {
      const [mode, totalUsers, allowed] = await Promise.all([
        getEffectiveAccessMode(repo, defaultAccessMode),
        repo.countUsers(),
        repo.listAllowedUsers()
      ]);
      const activeAllowed = allowed.filter((u) => u.status === 'active').length;
      const kb = new InlineKeyboard()
        .text('🔒 Invite-Only', 'adm:mode:invite_only')
        .text('🌐 Open Mode', 'adm:mode:open');

      await ctx.reply(
        t(lang, 'adminHelp', { mode, totalUsers, activeAllowed }),
        { parse_mode: 'HTML', reply_markup: kb }
      );
      return;
    }

    if (sub === 'add' && args[1]) {
      const target = args[1].trim();
      const durationArg = (args[2] ?? '30d').toLowerCase();
      let days: number | null;
      if (durationArg === 'lifetime') {
        days = null;
      } else {
        const match = durationArg.match(/^(-?\d+)d?$/);
        const parsedDays = match ? Number(match[1]) : NaN;
        if (!Number.isInteger(parsedDays) || parsedDays <= 0) {
          await ctx.reply('Duration must be a positive number of days (e.g. 30d) or "lifetime".');
          return;
        }
        days = parsedDays;
      }

      const isNumeric = /^\d+$/.test(target);
      const granted = await grantUserAccess({
        repo,
        telegramId: isNumeric ? target : undefined,
        username: isNumeric ? undefined : target,
        days,
        source: 'manual'
      });

      await ctx.reply(
        `✅ Added <code>${escapeHtml(target)}</code> (${days ? `${days}d` : 'Lifetime'}, expires: ${formatExpiry(granted.expiresAt, lang)})`,
        { parse_mode: 'HTML' }
      );
      return;
    }

    if ((sub === 'remove' || sub === 'revoke') && args[1]) {
      const target = args[1].trim();
      await revokeUserAccess({ repo, identifier: target });
      await ctx.reply(`⛔ Revoked access for <code>${escapeHtml(target)}</code>`, {
        parse_mode: 'HTML'
      });
      return;
    }

    if (sub === 'list') {
      const allowed = await repo.listAllowedUsers();
      if (allowed.length === 0) {
        await ctx.reply('No allowed users yet.');
        return;
      }
      const lines = allowed.slice(0, 25).map((u) => {
        const who = u.username ? `@${escapeHtml(u.username)}` : `<code>${u.telegramId}</code>`;
        const exp = u.status === 'revoked' ? 'REVOKED' : formatExpiry(u.expiresAt, lang);
        return `• ${who} · <b>${exp}</b> (${u.source})`;
      });
      await ctx.reply(`🛡️ <b>Allowed Users (${allowed.length})</b>\n\n${lines.join('\n')}`, {
        parse_mode: 'HTML'
      });
      return;
    }

    if (sub === 'users') {
      const [users, allowed] = await Promise.all([
        repo.listAllUsers(50),
        repo.listAllowedUsers()
      ]);
      if (users.length === 0) {
        await ctx.reply('No registered users yet.');
        return;
      }
      const allowedById = new Map<string, (typeof allowed)[number]>();
      const allowedByName = new Map<string, (typeof allowed)[number]>();
      for (const a of allowed) {
        if (a.telegramId) allowedById.set(a.telegramId, a);
        if (a.username) allowedByName.set(a.username, a);
      }

      const lines = users.slice(0, 30).map((u) => {
        const isAdm = isAdminUser(u.telegramId, adminIds) ||
          Boolean(u.linkedProviders?.telegramId && isAdminUser(u.linkedProviders.telegramId, adminIds));
        const rec =
          allowedById.get(u.telegramId) ??
          (u.username ? allowedByName.get(normalizeUsername(u.username)) : undefined);
        let status = 'not_allowed';
        if (isAdm) status = 'Admin';
        else if (rec?.status === 'revoked') status = 'Revoked';
        else if (rec?.status === 'active') {
          status =
            rec.expiresAt && new Date(rec.expiresAt).getTime() <= Date.now()
              ? 'Expired'
              : `Active (${formatExpiry(rec.expiresAt, lang)})`;
        }
        const uname = u.username ? `@${escapeHtml(u.username)}` : '-';
        const name = escapeHtml(u.firstName || 'User');
        const kcal = u.targets?.calories ? `${u.targets.calories} kkal` : u.onboardingStep;
        return `• <b>${name}</b> (${uname}) | <code>${u.telegramId}</code>\n  ${kcal} • <b>${status}</b>`;
      });

      await ctx.reply(`👥 <b>Registered Users (${users.length})</b>\n\n${lines.join('\n')}`, {
        parse_mode: 'HTML'
      });
      return;
    }

    if (sub === 'deleteuser' && args[1]) {
      const targetId = args[1].trim();
      const targetUser = await repo.getUser(targetId);
      await repo.deleteAccountData(targetId, [], targetUser?.linkedProviders?.telegramId);
      await ctx.reply(`🗑️ Deleted user profile <code>${escapeHtml(targetId)}</code>`, {
        parse_mode: 'HTML'
      });
      return;
    }

    if (sub === 'mode' && (args[1] === 'invite_only' || args[1] === 'open')) {
      await repo.setAppConfig({
        accessMode: args[1],
        updatedAt: new Date().toISOString()
      });
      await ctx.reply(`🛡️ Access mode set to <b>${args[1]}</b>`, { parse_mode: 'HTML' });
      return;
    }

    const [mode, totalUsers, allowed] = await Promise.all([
      getEffectiveAccessMode(repo, defaultAccessMode),
      repo.countUsers(),
      repo.listAllowedUsers()
    ]);
    await ctx.reply(
      t(lang, 'adminHelp', {
        mode,
        totalUsers,
        activeAllowed: allowed.filter((u) => u.status === 'active').length
      }),
      { parse_mode: 'HTML' }
    );
  });

  // Global access guard for all other commands, photos, text, and callbacks
  bot.use(async (ctx, next) => {
    if (!ctx.from) {
      await next();
      return;
    }

    const rawTelegramId = String(ctx.from.id);
    const accountId = await repo.resolveAccountId('telegram', rawTelegramId);
    const resolvedAdmins = isAdminUser(rawTelegramId, adminIds) ? [...new Set([accountId, ...adminIds])] : adminIds;
    const params = {
      repo,
      telegramId: accountId,
      username: ctx.from.username,
      adminIds: resolvedAdmins,
      defaultAccessMode
    };
    let access = await checkUserAccess(params);

    if (ctx.chat?.type === 'private' && /^\/start(?:@\w+)?(?:\s|$)/.test(ctx.message?.text ?? '') &&
      access.reason === 'not_allowed') {
      if (await startFreeTrial(repo, accountId, ctx.from.first_name, new Date(), [`tg_${rawTelegramId}`])) {
        const user = await repo.getUser(accountId);
        const lang = user?.language ?? (ctx.from.language_code?.startsWith('en') ? 'en' : 'id');
        await ctx.reply(lang === 'id' ?
          'Uji coba gratis Kalre dimulai. Nikmati akses 7 hari dengan 15 cek/pindai AI dan catat ulang tanpa batas.' :
          'Your Kalre free trial has started. Enjoy 7 days with 15 AI checks/scans and unlimited repeat logging.');
      }
      access = await checkUserAccess(params);
    }

    if (access.allowed) {
      const profile = await repo.getUser(accountId);
      const key = randomUUID();
      let hold: Promise<void> | undefined;
      let reserved = false;
      let invoked = false;
      let succeeded = false;
      const language = profile?.language ?? (ctx.from?.language_code?.startsWith('en') ? 'en' : 'id');
      try {
        await runWithAiContext({
          userId: accountId,
          channel: 'telegram',
          entitlement: access.isAdmin ? 'admin' : access.record?.source === 'trial' ? 'trial' : 'paid',
          checkedFeatures: new Set<AiFeature>(),
          onModelInvoke: () => { invoked = true; },
          checkQuota: (feature) => hold ??= repo.consumeAiQuota(accountId, (current) =>
            reserveAiCheck(current, {
              userId: accountId,
              feature,
              language,
              isAdmin: access.isAdmin,
              accessRecord: access.record,
              timezone: profile?.timezone
            }, key, key, new Date())
          ).then(() => { reserved = true; })
        }, () => next());
        succeeded = true;
      } finally {
        const usable = invoked || succeeded;
        if (reserved) {
          await repo.consumeAiQuota(accountId, (current) =>
            finishAiCheck(current, accountId, key, key, new Date(), usable, profile?.timezone)
          ).catch((error) => console.warn('[Kalre] Bot AI check finalization failed:', error instanceof Error ? error.name : 'Unknown'));
        }
      }
      return;
    }

    const user = await repo.getUser(accountId);
    const lang = user?.language ?? (ctx.from.language_code?.startsWith('id') ? 'id' : 'en');

    if (access.reason === 'revoked') {
      if (ctx.callbackQuery) {
        await ctx.answerCallbackQuery({ text: t(lang, 'accessDeniedRevoked') });
      } else {
        await ctx.reply(t(lang, 'accessDeniedRevoked'), { parse_mode: 'HTML' });
      }
      return;
    }

    const msgKey = access.reason === 'expired' ? 'accessDeniedExpired' : 'accessDeniedInviteOnly';
    const kb = planKeyboard(lang).row().text(t(lang, 'btnRequestAccess'), 'req:access');
    if (access.reason === 'expired' && ctx.chat?.type === 'private') {
      kb.row().webApp(lang === 'id' ? 'Lihat riwayat' : 'View history', KALRE_WEBAPP_URL);
    }

    if (ctx.callbackQuery) {
      await ctx.answerCallbackQuery();
    }
    await ctx.reply(`${t(lang, msgKey)}\n\n${purchaseTerms(lang)}`, { parse_mode: 'HTML', reply_markup: kb });
  });
}
