import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';
import {
  DEFAULT_GEMINI_CONSULT_MODEL,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_PHOTO_MODEL,
  DEFAULT_GEMINI_PLAN_MODEL
} from './models.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export function loadLocalEnv(): void {
  dotenv.config();
  dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
}

const EnvSchema = z.object({
  TELEGRAM_BOT_TOKEN: z.string().optional().default(''),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().optional().default(DEFAULT_GEMINI_MODEL),
  GEMINI_PHOTO_MODEL: z.string().optional().default(DEFAULT_GEMINI_PHOTO_MODEL),
  GEMINI_CONSULT_MODEL: z.string().optional().default(DEFAULT_GEMINI_CONSULT_MODEL),
  GEMINI_PLAN_MODEL: z.string().optional().default(DEFAULT_GEMINI_PLAN_MODEL),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional().default(''),
  PORT: z.coerce.number().int().positive().default(3000),
  WEBAPP_URL: z.string().optional().default(''),
  ADMIN_TELEGRAM_IDS: z.string().optional().default(''),
  ACCESS_MODE: z.enum(['invite_only', 'open']).optional().default('invite_only'),
  STARS_PRO_PRICE: z.coerce.number().int().positive().default(150),
  STARS_PRO_DAYS: z.coerce.number().int().positive().default(30),
  FIREBASE_PROJECT_ID: z.string().optional().default(''),
  GOOGLE_APPLICATION_CREDENTIALS: z.string().optional().default(''),
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional().default(''),
  FIRESTORE_DATABASE_ID: z.string().optional().default(''),
  FIRESTORE_EMULATOR_HOST: z.string().optional().default(''),
  MIDTRANS_SANDBOX_SERVER_KEY: z.string().optional().default(''),
  USE_MEMORY_DB: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v.toLowerCase() === 'true'),
  DEV_TELEGRAM_USER_ID: z.string().optional().default(''),
  NODE_ENV: z.enum(['development', 'test', 'production']).optional().default('development'),
  LEGACY_BOT_MODE: z.enum(['maintenance', 'redirect']).optional()
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function readEnv(): AppEnv {
  return EnvSchema.parse(process.env);
}
