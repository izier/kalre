import { Bot } from 'grammy';
import { syncBotCommands } from '../bot/index.js';
import { KALRE_BOT_USERNAME } from '../config/brand.js';
import { loadLocalEnv, readEnv } from '../config/env.js';

loadLocalEnv();
const env = readEnv();
if (!env.TELEGRAM_BOT_TOKEN) throw new Error('TELEGRAM_BOT_TOKEN is required');
const bot = new Bot(env.TELEGRAM_BOT_TOKEN);
const { username } = await bot.api.getMe();
if (username?.toLowerCase() !== KALRE_BOT_USERNAME) throw new Error(`Expected @${KALRE_BOT_USERNAME}, received ${username ?? 'a bot without a username'}`);
await syncBotCommands(bot);
console.log('English and Indonesian Telegram command menus updated.');
