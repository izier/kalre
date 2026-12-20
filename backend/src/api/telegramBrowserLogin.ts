import type { Express, Request } from 'express';
import { z } from 'zod';
import { KALRE_BOT_URL, KALRE_WEBAPP_URL } from '../config/brand.js';
import type { KalreRepository } from '../db/repository.js';
import {
  createTelegramBrowserToken, createTelegramLogin, matchesTelegramLoginProof, readTelegramLogin,
  TELEGRAM_BROWSER_COOKIE, TELEGRAM_BROWSER_SESSION_MS, telegramBrowserTokenHash
} from '../services/telegramBrowserLogin.js';

const exchangeSchema = z.object({ challenge: z.string().max(64), proof: z.string().length(43) });

export function buildAllowedBrowserOrigins(extra: Array<string | undefined> = []): Set<string> {
  const allowed = new Set<string>([
    'https://kalre.web.app',
    'https://kalre.firebaseapp.com',
    'capacitor://localhost',
    'https://localhost',
    'http://localhost'
  ]);
  for (const candidate of [KALRE_WEBAPP_URL, ...extra]) {
    const trimmed = candidate?.trim();
    if (!trimmed) continue;
    try {
      const url = new URL(trimmed);
      if (url.origin && url.origin !== 'null') {
        allowed.add(url.origin);
        continue;
      }
    } catch {
      // Keep normalized literal for non-URL or custom-scheme origins if provided
    }
    allowed.add(trimmed.replace(/\/+$/, ''));
  }
  return allowed;
}

export function isKalreBrowserOrigin(
  req: Request,
  production: boolean,
  allowedOrigins?: ReadonlySet<string>
): boolean {
  const origin = req.header('Origin') ?? '';
  if (!origin) return false;
  const origins = allowedOrigins ?? buildAllowedBrowserOrigins([process.env.KALRE_WEBAPP_URL]);
  return origins.has(origin) || (!production && /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin));
}

export function registerTelegramBrowserLogin(
  app: Express,
  repo: KalreRepository,
  botToken: string,
  production: boolean,
  allowedOrigins?: ReadonlySet<string>
) {
  const login = '/api/telegram-login';
  const cookieOptions = { httpOnly: true, sameSite: 'strict' as const, secure: production, path: '/api' };

  app.use(login, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!botToken) { res.status(503).json({ error: 'Telegram sign-in is unavailable.' }); return; }
    if (req.method !== 'GET' && !isKalreBrowserOrigin(req, production, allowedOrigins)) {
      res.status(403).json({ error: 'Sign in from the Kalre website.' });
      return;
    }
    next();
  });

  app.post(`${login}/challenge`, (_req, res) => {
    const challenge = createTelegramLogin(botToken);
    res.status(201).json({ ...challenge, telegramUrl: `${KALRE_BOT_URL}?start=${challenge.challenge}` });
  });

  app.post(`${login}/exchange`, async (req, res) => {
    const body = exchangeSchema.safeParse(req.body);
    const challenge = body.success && readTelegramLogin(botToken, body.data.challenge);
    if (!body.success || !challenge || !matchesTelegramLoginProof(challenge, body.data.proof)) {
      res.status(403).json({ error: 'The sign-in request is invalid.' });
      return;
    }
    try {
      const { token, key } = createTelegramBrowserToken();
      const status = await repo.redeemTelegramLogin(challenge, key, Date.now() + TELEGRAM_BROWSER_SESSION_MS);
      if (status === 'signed_in') {
        res.cookie(TELEGRAM_BROWSER_COOKIE, token, { ...cookieOptions, maxAge: TELEGRAM_BROWSER_SESSION_MS });
      }
      res.json({ status });
    } catch {
      res.status(503).json({ error: 'Telegram sign-in is temporarily unavailable.' });
    }
  });

  app.get(`${login}/session`, async (req, res) => {
    const key = telegramBrowserTokenHash(req.header('Cookie'));
    try {
      res.json({ signedIn: Boolean(key && await repo.getTelegramBrowserSession(key)) });
    } catch {
      res.status(503).json({ error: 'Could not check your Telegram session.' });
    }
  });

  app.post(`${login}/logout`, async (req, res) => {
    const key = telegramBrowserTokenHash(req.header('Cookie'));
    try {
      if (key) await repo.deleteTelegramBrowserSession(key);
      res.clearCookie(TELEGRAM_BROWSER_COOKIE, cookieOptions);
      res.json({ signedIn: false });
    } catch {
      res.status(503).json({ error: 'Could not sign out. Try again.' });
    }
  });
}
