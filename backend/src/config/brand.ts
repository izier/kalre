export const KALRE_WEBAPP_URL = (process.env.KALRE_WEBAPP_URL || 'https://kalre.web.app').replace(/\/+$/, '');
export const KALRE_BOT_USERNAME = (process.env.KALRE_BOT_USERNAME || 'kalre_bot').replace(/^@/, '');
export const KALRE_BOT_URL = `https://t.me/${KALRE_BOT_USERNAME}`;
