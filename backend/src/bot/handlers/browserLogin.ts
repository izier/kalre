import { InlineKeyboard, type Bot } from 'grammy';
import type { KalreRepository } from '../../db/repository.js';
import {
  ACCOUNT_LINK_PATTERN,
  readAccountLinkChallenge
} from '../../services/accountLink.js';
import { readTelegramLogin, TELEGRAM_LOGIN_PATTERN } from '../../services/telegramBrowserLogin.js';

const decisionPattern = new RegExp(`^ql:([ad]):(${TELEGRAM_LOGIN_PATTERN})$`);
const linkDecisionPattern = new RegExp(`^lk:([ad]):(${ACCOUNT_LINK_PATTERN})$`);

export function registerBrowserLoginHandlers(bot: Bot, repo: KalreRepository) {
  bot.chatType('private').command('start', async (ctx, next) => {
    if (ctx.match.startsWith('lk1_')) {
      if (!ctx.from) return;
      const accountId = await repo.resolveAccountId('telegram', String(ctx.from.id));
      const profile = await repo.getUser(accountId);
      const id = (profile?.language ?? ctx.from.language_code?.slice(0, 2)) !== 'en';
      const challenge = readAccountLinkChallenge(bot.token, ctx.match);
      if (!challenge || challenge.expiresAt <= Date.now()) {
        await ctx.reply(id ? 'Kode tautan sudah tidak berlaku. Buat kode baru di Kalre.' : 'This link code is no longer valid. Generate a new one in Kalre.');
        return;
      }
      const buttons = new InlineKeyboard()
        .text(id ? 'Setujui tautan akun' : 'Approve account link', `lk:a:${ctx.match}`)
        .row()
        .text(id ? 'Tolak' : 'Deny', `lk:d:${ctx.match}`);
      await ctx.reply(id
        ? `Hubungkan akun Telegram ini ke akun web Kalre milikmu?\n\nKode: ${challenge.code}\n\nPastikan kode ini sama dengan yang tampil di Pengaturan > Akun & Metode Masuk di Kalre.`
        : `Link this Telegram account to your Kalre web account?\n\nCode: ${challenge.code}\n\nMake sure this matches the code shown in Kalre Settings > Account & Sign-in.`,
      { reply_markup: buttons });
      return;
    }

    if (!ctx.match.startsWith('q1_')) { await next(); return; }
    if (!ctx.from) return;
    const accountId = await repo.resolveAccountId('telegram', String(ctx.from.id));
    const profile = await repo.getUser(accountId);
    const id = (profile?.language ?? ctx.from.language_code?.slice(0, 2)) !== 'en';
    const challenge = readTelegramLogin(bot.token, ctx.match);
    if (!challenge || challenge.expiresAt <= Date.now()) {
      await ctx.reply(id ? 'Kode masuk sudah tidak berlaku. Buat kode baru di kalre.web.app.' : 'This sign-in code is no longer valid. Get a new one at kalre.web.app.');
      return;
    }
    const buttons = new InlineKeyboard().text(id ? 'Setujui masuk' : 'Approve sign-in', `ql:a:${ctx.match}`)
      .row().text(id ? 'Tolak' : 'Deny', `ql:d:${ctx.match}`);
    await ctx.reply(id
      ? `Masuk ke Kalre di browser?\n\nKode: ${challenge.code}\n\nPastikan kode ini sama dengan yang tampil di browser yang kamu buka sendiri.`
      : `Sign in to Kalre in your browser?\n\nCode: ${challenge.code}\n\nMake sure this matches the code in the browser tab you opened yourself.`,
    { reply_markup: buttons });
  });

  bot.callbackQuery(decisionPattern, async (ctx) => {
    if (ctx.chat?.type !== 'private' || ctx.chat.id !== ctx.from.id) {
      await ctx.answerCallbackQuery();
      return;
    }
    const telegramId = String(ctx.from.id);
    const accountId = await repo.resolveAccountId('telegram', telegramId);
    const profile = await repo.getUser(accountId);
    const id = (profile?.language ?? ctx.from.language_code?.slice(0, 2)) !== 'en';
    const challenge = readTelegramLogin(bot.token, ctx.match[2]);
    const approve = ctx.match[1] === 'a';
    if (!challenge || !await repo.decideTelegramLogin(challenge, approve ? { decision: 'approve', telegramId } : { decision: 'deny' })) {
      await ctx.answerCallbackQuery({ text: id ? 'Kode sudah dipakai atau kedaluwarsa.' : 'This code was already used or has expired.' });
      return;
    }
    await ctx.answerCallbackQuery();
    const message = approve
      ? (id ? 'Masuk disetujui. Kembali ke tab Kalre di browser.' : 'Sign-in approved. Return to your Kalre browser tab.')
      : (id ? 'Permintaan masuk ditolak.' : 'Sign-in request denied.');
    await ctx.editMessageText(message);
  });

  bot.callbackQuery(linkDecisionPattern, async (ctx) => {
    if (ctx.chat?.type !== 'private' || ctx.chat.id !== ctx.from.id) {
      await ctx.answerCallbackQuery();
      return;
    }
    const telegramId = String(ctx.from.id);
    const accountId = await repo.resolveAccountId('telegram', telegramId);
    const profile = await repo.getUser(accountId);
    const id = (profile?.language ?? ctx.from.language_code?.slice(0, 2)) !== 'en';
    const challenge = readAccountLinkChallenge(bot.token, ctx.match[2]);
    const approve = ctx.match[1] === 'a';
    if (!challenge || !await repo.decideAccountLink(
      challenge,
      approve ? { decision: 'approve', telegramId, username: ctx.from.username } : { decision: 'deny' }
    )) {
      await ctx.answerCallbackQuery({ text: id ? 'Kode sudah dipakai atau kedaluwarsa.' : 'This code was already used or has expired.' });
      return;
    }
    await ctx.answerCallbackQuery();
    const message = approve
      ? (id ? 'Tautan Telegram disetujui. Kembali ke Kalre untuk melihat pratinjau penggabungan akun.' : 'Telegram link approved. Return to Kalre to review and confirm the merge.')
      : (id ? 'Permintaan tautan akun ditolak.' : 'Account link request denied.');
    await ctx.editMessageText(message);
  });
}
