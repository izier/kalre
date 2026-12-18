import { Bot, type Context, type InlineKeyboard } from 'grammy';
import { CLAIMED_TELEGRAM_UPDATE } from '../api/telegramWebhook.js';
import type { KalreRepository } from '../db/repository.js';
import { t } from '../i18n/index.js';
import { getCurrentCoachingProfile } from '../services/coaching.js';
import { isBelowCoachingAge } from '../services/nutrition.js';
import type { GeminiService } from '../services/gemini.js';
import type { AccessMode } from '../types/domain.js';
import { registerAccessHandlers } from './handlers/access.js';
import { registerActivityHandlers } from './handlers/activity.js';
import { registerBrowserLoginHandlers } from './handlers/browserLogin.js';
import { registerConsultHandlers } from './handlers/consult.js';
import { registerCoachingHandlers } from './handlers/coaching.js';
import { registerFoodLogHandlers } from './handlers/foodLog.js';
import { registerMealPlanHandlers } from './handlers/mealPlan.js';
import { registerMealCheckHandlers } from './handlers/mealCheck.js';
import { registerRepeatMealHandlers } from './handlers/repeatMeal.js';
import { registerOnboardingHandlers } from './handlers/onboarding.js';
import { registerReminderHandlers } from './handlers/reminders.js';
import { registerSummaryHandlers } from './handlers/summary.js';
import { registerWeeklyReviewHandlers } from './handlers/weeklyReview.js';
import { registerTextRouter } from './router.js';
import { commandHelp, telegramCommands } from './commands.js';

const VOID_HTML_TAGS = new Set(['br', 'hr', 'img', 'input', 'meta', 'link']);

export function splitTelegramHtml(html: string, maxLength = 4000): string[] {
  if (html.length <= maxLength) return [html];

  type HtmlSegment =
    | { kind: 'tag'; raw: string; tagName: string; isClose: boolean; selfClosing: boolean }
    | { kind: 'text'; raw: string };

  const segments: HtmlSegment[] = [];
  const tagPattern = /<(\/?)([a-zA-Z0-9-]+)(?:\s[^>]*)?(\/?)>/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(html)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', raw: html.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    const isClose = match[1] === '/';
    const tagName = match[2]!.toLowerCase();
    const selfClosing = !isClose && (match[3] === '/' || VOID_HTML_TAGS.has(tagName));
    segments.push({ kind: 'tag', raw, tagName, isClose, selfClosing });
    lastIndex = match.index + raw.length;
  }
  if (lastIndex < html.length) {
    segments.push({ kind: 'text', raw: html.slice(lastIndex) });
  }

  type OpenTag = { name: string; openTag: string };
  const closingFor = (stack: OpenTag[]) => stack.slice().reverse().map((tag) => `</${tag.name}>`).join('');
  const openingFor = (stack: OpenTag[]) => stack.map((tag) => tag.openTag).join('');
  const hasVisibleText = (chunk: string) => chunk.replace(/<[^>]*>/g, '').trim().length > 0;

  const chunks: string[] = [];
  let stack: OpenTag[] = [];
  let buf = '';

  const flush = () => {
    const body = buf.trimEnd();
    if (hasVisibleText(body)) {
      chunks.push(`${body}${closingFor(stack)}`);
    }
    buf = openingFor(stack);
  };

  for (const seg of segments) {
    if (seg.kind === 'tag') {
      if (seg.selfClosing) {
        if (buf.length + seg.raw.length + closingFor(stack).length > maxLength && hasVisibleText(buf)) {
          flush();
        }
        buf += seg.raw;
        continue;
      }
      if (seg.isClose) {
        const idx = [...stack].reverse().findIndex((item) => item.name === seg.tagName);
        if (idx >= 0) {
          const stackIdx = stack.length - 1 - idx;
          stack = [...stack.slice(0, stackIdx), ...stack.slice(stackIdx + 1)];
          buf += seg.raw;
        }
        continue;
      }
      const nextStack = [...stack, { name: seg.tagName, openTag: seg.raw }];
      if (buf.length + seg.raw.length + closingFor(nextStack).length > maxLength && hasVisibleText(buf)) {
        flush();
      }
      stack = nextStack;
      buf += seg.raw;
      continue;
    }

    let text = seg.raw;
    while (text.length > 0) {
      const reserve = closingFor(stack).length;
      const budget = maxLength - reserve - buf.length;
      if (budget <= 0) {
        if (hasVisibleText(buf)) {
          flush();
          text = text.replace(/^\s+/, '');
          continue;
        }
        // Fallback if open tags alone approach maxLength
        break;
      }
      if (text.length <= budget) {
        buf += text;
        text = '';
        continue;
      }

      const slice = text.slice(0, budget);
      let splitAt = slice.lastIndexOf('\n');
      const minPreferred = Math.floor(budget * 0.4);
      if (splitAt < minPreferred) {
        const spaceAt = slice.lastIndexOf(' ');
        if (spaceAt > 0 && (spaceAt >= minPreferred || !hasVisibleText(buf))) {
          splitAt = spaceAt;
        } else if (hasVisibleText(buf)) {
          flush();
          text = text.replace(/^\s+/, '');
          continue;
        } else {
          splitAt = spaceAt > 0 ? spaceAt : budget;
        }
      }
      buf += text.slice(0, splitAt);
      flush();
      text = text.slice(splitAt).replace(/^\s+/, '');
    }
  }

  if (hasVisibleText(buf)) {
    chunks.push(`${buf.trim()}${closingFor(stack)}`);
  }
  return chunks.length ? chunks : [html.slice(0, maxLength)];
}

export async function sendSplitHtml(
  ctx: Context,
  html: string,
  replyMarkup?: InlineKeyboard
): Promise<void> {
  const chunks = splitTelegramHtml(html, 4000);
  for (let i = 0; i < chunks.length; i += 1) {
    const isLast = i === chunks.length - 1;
    await ctx.reply(chunks[i]!, {
      parse_mode: 'HTML',
      ...(isLast && replyMarkup ? { reply_markup: replyMarkup } : {})
    });
  }
}

export function createKalreBot(options: {
  botToken: string;
  repo: KalreRepository;
  gemini: GeminiService;
  webappUrl: string;
  adminIds: string[];
  defaultAccessMode: AccessMode;
  starsProPrice: number;
  starsProDays: number;
}): Bot {
  const bot = new Bot(options.botToken);

  bot.catch((err) => {
    console.error('Telegram bot error:', err.error);
  });

  // Deduplicate Telegram webhook retries by update_id when not already claimed at HTTP layer.
  bot.use(async (ctx, next) => {
    const updateId = ctx.update.update_id;
    if (
      typeof updateId === 'number' &&
      Number.isSafeInteger(updateId) &&
      !(ctx.update as unknown as Record<symbol, unknown>)[CLAIMED_TELEGRAM_UPDATE]
    ) {
      const claimed = await options.repo.claimTelegramUpdate(updateId);
      if (!claimed) return;
    }
    await next();
  });

  // Restrict all interactive bot handlers to private chats (pre_checkout_query has no chat).
  bot.use(async (ctx, next) => {
    if (!ctx.preCheckoutQuery && ctx.chat && ctx.chat.type !== 'private') {
      return;
    }
    await next();
  });

  bot.command('help', async (ctx) => {
    const user = ctx.from ? await options.repo.getUser(await options.repo.resolveAccountId('telegram', String(ctx.from.id))) : null;
    const lang = user?.language ?? (ctx.from?.language_code?.startsWith('en') ? 'en' : 'id');
    await sendSplitHtml(ctx, commandHelp(lang));
  });

  registerBrowserLoginHandlers(bot, options.repo);

  // Register access guard, /myid, /upgrade, Stars payments, and /admin before coaching.
  registerAccessHandlers(bot, {
    repo: options.repo,
    adminIds: options.adminIds,
    defaultAccessMode: options.defaultAccessMode,
    starsProPrice: options.starsProPrice,
    starsProDays: options.starsProDays
  });

  registerOnboardingHandlers(bot, options.repo, options.webappUrl);
  bot.use(async (ctx, next) => {
    const user = ctx.from ? await options.repo.getUser(await options.repo.resolveAccountId('telegram', String(ctx.from.id))) : null;
    if (user?.onboardingStep !== 'done' || await getCurrentCoachingProfile(options.repo, user)) {
      await next();
      return;
    }
    const message = t(user.language, isBelowCoachingAge(user.age) ? 'adultCoachingOnly' : 'profileReviewRequired');
    if (ctx.callbackQuery) await ctx.answerCallbackQuery({ text: message });
    else await ctx.reply(message);
  });
  registerCoachingHandlers(bot, options.repo, options.gemini);
  registerMealCheckHandlers(bot, options.repo, options.gemini);
  registerRepeatMealHandlers(bot, options.repo);
  registerFoodLogHandlers(bot, options.repo, options.gemini, options.botToken);
  registerSummaryHandlers(bot, options.repo, options.gemini, options.webappUrl);
  registerMealPlanHandlers(bot, options.repo, options.gemini);
  registerActivityHandlers(bot, options.repo, options.gemini);
  registerConsultHandlers(bot, options.repo, options.gemini);
  registerReminderHandlers(bot, options.repo);
  registerWeeklyReviewHandlers(bot, options.repo, options.gemini);
  registerTextRouter(bot, options.repo, options.gemini, options.webappUrl);

  return bot;
}

export async function syncBotCommands(bot: Bot, webappUrl?: string): Promise<void> {
  await bot.api.setMyCommands(telegramCommands('en'));
  await bot.api.setMyCommands(telegramCommands('id'), { language_code: 'id' });

  if (webappUrl && webappUrl.startsWith('https://')) {
    await bot.api.setChatMenuButton({
      menu_button: {
        type: 'web_app',
        text: 'Dashboard',
        web_app: { url: webappUrl }
      }
    });
  }
}
