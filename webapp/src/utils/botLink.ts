const configuredBot = (import.meta.env.VITE_BOT_USERNAME || 'kalre_bot').replace(/^@/, '');
export const botUrl = `https://t.me/${configuredBot}`;
export const signupUrl = '/app?mode=signup';
