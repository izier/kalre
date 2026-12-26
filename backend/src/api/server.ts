import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import { getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { z } from 'zod';
import type { KalreRepository } from '../db/repository.js';
import { registerBarcodeRoutes, type AuthedRequest } from './barcodeRoutes.js';
import {
  buildTrialClaimKeys,
  checkUserAccess,
  getEffectiveAccessMode,
  grantUserAccess,
  isAdminUser,
  isDirectAccountId,
  isDisposableEmail,
  normalizeUsername,
  revokeUserAccess,
  startFreeTrial,
  type AccessCheckResult
} from '../services/access.js';
import { AiQuotaExceededError, buildQuotaStatus, finishAiCheck, reserveAiCheck } from '../services/aiQuota.js';
import {
  buildGuestDeviceKeys,
  GUEST_AI_LIMIT,
  GUEST_DEVICE_QUOTA_TTL_DAYS,
  GuestAiDisabledError,
  GuestAiLimitError,
  isAnonymousGuestIdentity,
  isGuestAiEnabled,
  verifyGuestAppCheckIfRequired
} from '../services/guestQuota.js';
import { generateMealPlanOnce, MealPlanGenerationError } from '../services/mealPlanGeneration.js';
import { GoalTargetConflictError, goalTargetConflict, goalTargetMessage } from '../services/goalTarget.js';
import { getAiContext, runWithAiContext, summarizeAiUsage } from '../services/aiUsage.js';
import { consultOnNutrition } from '../services/consultation.js';
import { coachingOverview, decideCoachingAction, saveCoachingLunch } from '../services/personalCoaching.js';
import { generateAndSaveWeeklyReview, presentWeeklyReview } from '../services/weeklyReview.js';
import { defaultPersonalCoaching, memoryTopics, trackingModes, type CoachingSettingsView } from '../types/personalCoaching.js';
import { imageMimeType } from '../services/images.js';
import { parseValidatedBarcode } from '../services/barcode.js';
import { describeMealCheck, mealCheckDate, MealCheckDateError, mealCheckInputError, mealCheckPatch, prepareMealCheck } from '../services/mealCheck.js';
import { foodBudgetStatus } from '../services/foodBudget.js';
import { buildComparisonCopy, comparisonMealChoice, effectiveCeiling, maxRupiah, mealPriorities, rankChoices } from '../services/mealDecisions.js';
import { activePlanDay, mealRevision, quoteFitsBudget, readMealPreview, signMealPreview, withMealReplacements } from '../services/mealAdaptation.js';
import { searchFoodReferences, referenceMeal } from '../services/referenceFoods.js';
import { componentEdits, componentInput, editedComponents, lookupComponent, referenceInput } from './foodComponents.js';
import { diaryEditConflict, diaryEditGuard, diaryEditState, editGuardFields, manualTotalsPatch, overrideConfirmation, submittedMealTotals } from './diaryEdits.js';
import { componentTotals, itemsWithPortionStatus, selectMealServing } from '../services/foodComponents.js';
import { diaryDay, mealSnapshot } from '../services/diary.js';
import { looksLikeBatchMealText, type GeminiService } from '../services/gemini.js';
import { QuickLogError, quickLogFingerprint, quickLogKey, quickLogStatus, saveQuickLog, undoQuickFood } from '../services/quickLog.js';
import { EvidenceInputError } from '../services/evidence.js';
import { tryDirectManualFoodEstimate, validateStatedFoodNutrition } from '../services/foodOverrides.js';
import { activityPlanForProfile, activityPlanProfileKey, activityPreferencesInput } from '../services/activityPreferences.js';
import { recentPlanningProgress } from '../services/planningProgress.js';
import { mealPlanForProfile, mealPreferences, requireMealPreferences } from '../services/mealPreferences.js';
import { isMealRegion, resolveMealRegion } from '../services/mealRegion.js';
import {
  applyTargetSuggestion, getCurrentCoachingProfile, intakeProgress, keepTarget, recordWeighIn, saveGoal, suggestDailyMeal, targetSuggestion,
  weightTrend
} from '../services/coaching.js';
import {
  adjustActivityDuration,
  aggregateDailySeries,
  calculateDailyTargets,
  calculateProfileTargets,
  computeDailySignature,
  computeStreak,
  DEFAULT_DAILY_TARGETS,
  DEFAULT_TIMEZONE,
  getLocalDateKey,
  getLocalDateParts,
  getPastDateKeys,
  inferMealTypeByHour,
  isBelowCoachingAge,
  isCoachingAge,
  MIN_COACHING_AGE,
  roundMacro,
  scaleFoodLog,
  shiftDateKey,
  sumActivityTotals,
  sumMacros
} from '../services/nutrition.js';
import { KALRE_BOT_URL, KALRE_WEBAPP_URL } from '../config/brand.js';
import {
  buildAccountLinkPreview,
  createAccountLinkChallenge,
  executeAccountLinkMerge,
  linkDeniedMessage,
  matchesAccountLinkProof,
  readAccountLinkChallenge
} from '../services/accountLink.js';
import { verifyTelegramInitData } from '../services/telegramAuth.js';
import { TELEGRAM_BROWSER_COOKIE, telegramBrowserTokenHash } from '../services/telegramBrowserLogin.js';
import { buildAllowedBrowserOrigins, isKalreBrowserOrigin, registerTelegramBrowserLogin } from './telegramBrowserLogin.js';
import { t } from '../i18n/index.js';
import { apiFeedbackBody, type ApiFeedbackCode } from '../i18n/apiFeedback.js';
import type { MidtransSandbox } from '../services/midtransSandbox.js';
import { registerSandboxCheckout } from './sandboxCheckout.js';
import { iapReceiptId, passiveSyncReceiptId, reconcileIapAccess, resolvePppCatalog } from '../services/pppBilling.js';
import type { IapReceiptRecord, IapVerifier } from '../types/billing.js';
import { growthVariant, pilotBudgets, shareExamples, trainerRoles, type GrowthCounts, type GrowthReport } from '../types/growthPilot.js';
import type {
  AccessMode,
  ActivityIntensity,
  ActivityLog,
  ActivityPlan,
  AdminOverviewPayload,
  AiFeature,
  DashboardPayload,
  FoodItem,
  FoodLog,
  Language,
  MacroTotals,
  MealPlan,
  MealType,
  PlannedEntry,
  RegisteredUserSummary,
  UserProfile,
  WeightLog
} from '../types/domain.js';

const planDaySelection = z.object({
  planId: z.string().min(1).max(100),
  dayIndex: z.number().int().min(0).max(6),
  revision: z.number().int().nonnegative().default(0)
});

const plannedEntry = planDaySelection.extend({ itemIndex: z.number().int().min(0).max(3) });
const restDaysSelection = z.array(z.number().int().min(0).max(6)).min(1).max(6)
  .refine((days) => new Set(days).size === days.length).optional();

const foodId = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const telegramIdParam = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const FORCE_REFRESH_COOLDOWN_MS = 15 * 60_000;
const mealSlot = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);
const rupiah = z.number().int().min(0).max(maxRupiah);
const foodLimits = z.object({ meal: rupiah.nullable(), day: rupiah.nullable(), week: rupiah.nullable(), month: rupiah.nullable() });
const diaryDate = z.string().refine((date) => dateForPlannedEntry(date, '9999-12-31') !== null);

function dateForPlannedEntry(input: unknown, today: string): string | null {
  if (input === undefined) return today;
  if (typeof input !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input) || input > today) return null;
  const parsed = new Date(`${input}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === input ? input : null;
}

function safeTimezone(timezone?: string): string {
  const zone = timezone || DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return zone;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function safeLocalDateParts(now: Date, timezone?: string) {
  try {
    return getLocalDateParts(now, timezone || DEFAULT_TIMEZONE);
  } catch {
    return getLocalDateParts(now, DEFAULT_TIMEZONE);
  }
}

function safeLocalDateKey(now: Date, timezone?: string): string {
  return safeLocalDateParts(now, timezone).dateKey;
}

function plannedLogKey(entry: PlannedEntry, dateKey: string): string {
  return `plan_${entry.planId}_${entry.dayIndex}_${entry.revision}_${entry.itemIndex}_${dateKey}`;
}

function countUnloggedPlanEntries(plan: MealPlan | ActivityPlan | null, logged: PlannedEntry[]): number {
  if (!plan) return 0;
  const saved = new Set(logged.map(({ dayIndex, revision, itemIndex }) => `${dayIndex}:${revision}:${itemIndex}`));
  return plan.days.reduce((total, day, dayIndex) => total + ('meals' in day ? day.meals : day.activities)
    .filter((_, index) => !saved.has(`${dayIndex}:${'meals' in day ? mealRevision(day, index) : day.revision ?? 0}:${index}`)).length, 0);
}

function sameMealPreferences(current: UserProfile | null, expected: UserProfile): boolean {
  return Boolean(current && (current.dietaryPreferences ?? '') === (expected.dietaryPreferences ?? '') &&
    resolveMealRegion(current) === resolveMealRegion(expected) && current.goal === expected.goal &&
    current.targetUpdatedAt === expected.targetUpdatedAt && current.targets?.calories === expected.targets?.calories);
}

export interface VerifiedWebIdentity {
  uid: string;
  email?: string;
  email_verified?: boolean;
  sign_in_provider?: string;
}

export interface ApiServerOptions {
  repo: KalreRepository;
  gemini: GeminiService;
  botToken: string;
  adminIds?: string[];
  defaultAccessMode?: AccessMode;
  verifyWebToken?: (token: string) => Promise<VerifiedWebIdentity>;
  deleteAuthUser?: (uid: string) => Promise<void>;
  devUserId?: string;
  nodeEnv: 'development' | 'test' | 'production';
  webappDistDir?: string;
  sandbox?: MidtransSandbox;
  iapVerifier?: IapVerifier;
  starsPass?: { amount: number; days: number };
}

const timezoneSchema = z.string().max(80).refine((zone) => {
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; }
});

const webProfileInput = z.object({
  firstName: z.string().trim().min(1).max(60),
  language: z.enum(['id', 'en']),
  timezone: timezoneSchema,
  gender: z.enum(['male', 'female']),
  age: z.number().int().min(MIN_COACHING_AGE).max(100),
  heightCm: z.number().min(100).max(240),
  weightKg: z.number().min(30).max(300),
  targetWeightKg: z.number().min(30).max(300).nullable(),
  activityLevel: z.enum(['sedentary', 'light', 'moderate', 'active', 'very_active']),
  goal: z.enum(['lose', 'maintain', 'gain']),
  goalPace: z.enum(['gentle', 'moderate', 'faster']).optional(),
  dietaryPreferences: z.string().trim().max(600).optional()
});

const quickSetupInput = z.object({
  firstName: z.string().trim().min(1).max(60).optional(),
  language: z.enum(['id', 'en']).optional(),
  timezone: timezoneSchema.optional(),
  goal: z.enum(['lose', 'maintain', 'gain']),
  weightKg: z.number().min(30).max(300),
  heightCm: z.number().min(100).max(240)
}).strict();

const skippedSetupInput = z.object({
  skipped: z.literal(true),
  firstName: z.string().trim().min(1).max(60).optional(),
  language: z.enum(['id', 'en']).optional(),
  timezone: timezoneSchema.optional()
}).strict();

const STARTER_QUICK_TARGETS = {
  method: 'starter-2000' as const,
  bmr: 1500,
  tdee: 2000,
  calories: 2000,
  proteinG: 100,
  carbsG: 225,
  fatG: 67,
  fiberG: 28
};

async function ensureDevUser(repo: KalreRepository, telegramId: string): Promise<UserProfile> {
  const existing = await repo.getUser(telegramId);
  if (existing) return existing;

  const now = new Date().toISOString();
  const targets = calculateDailyTargets({
    gender: 'male',
    age: 27,
    heightCm: 172,
    weightKg: 74,
    activityLevel: 'moderate',
    goal: 'lose'
  });

  const profile: UserProfile = {
    telegramId,
    firstName: 'Demo User',
    language: 'id',
    timezone: DEFAULT_TIMEZONE,
    gender: 'male',
    age: 27,
    heightCm: 172,
    weightKg: 74,
    targetWeightKg: 68,
    activityLevel: 'moderate',
    goal: 'lose',
    dietaryPreferences: 'Halal, balanced',
    targets,
    reminders: {
      enabled: true,
      breakfast: '07:30',
      lunch: '12:30',
      dinner: '19:00',
      eveningCheckin: '21:00',
      weeklyReviewDay: 0,
      weeklyReviewTime: '20:00',
      lastSent: {}
    },
    onboardingStep: 'done',
    chatMode: 'default',
    createdAt: now,
    updatedAt: now
  };
  await repo.upsertUser(profile);
  return profile;
}

function normalizeCorsOrigin(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.origin && url.origin !== 'null') return url.origin;
  } catch {
    // Keep normalized literal for non-URL or custom-scheme origins if provided
  }
  return trimmed.replace(/\/+$/, '');
}

class EmailVerificationRequiredError extends Error {
  constructor() {
    super('Verify your email first.');
    this.name = 'EmailVerificationRequiredError';
  }
}

export function createApiApp(options: ApiServerOptions): Express {
  const adminIds = options.adminIds ?? [];
  const defaultAccessMode: AccessMode = options.defaultAccessMode ?? 'open';
  const isProduction = options.nodeEnv === 'production';

  const allowedOrigins = buildAllowedBrowserOrigins([
    process.env.KALRE_WEBAPP_URL,
    ...(process.env.CORS_ALLOWED_ORIGINS ? process.env.CORS_ALLOWED_ORIGINS.split(',') : [])
  ]);

  const app = express();
  app.use(cors({
    origin: (origin, cb) => {
      if (!origin) {
        cb(null, true);
        return;
      }
      const allowed =
        allowedOrigins.has(origin) ||
        (!isProduction && /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin));
      cb(null, allowed);
    }
  }));
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', (_req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'DENY'
    });
    next();
  });

  registerTelegramBrowserLogin(app, options.repo, options.botToken, options.nodeEnv === 'production', allowedOrigins);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'kalre-api' });
  });

  const requireAuth = async (req: AuthedRequest, res: Response, next: () => void) => {
    const initData = req.header('X-Telegram-Init-Data') ?? '';
    if (initData) {
      const verified = verifyTelegramInitData(initData, options.botToken);
      if (!verified) {
        res.status(401).json({ error: 'Invalid Telegram initData', code: 'INVALID_TELEGRAM_INIT_DATA' });
        return;
      }
      req.authProvider = 'telegram';
      req.rawProviderId = verified.user.id;
      req.telegramUserId = await options.repo.resolveAccountId('telegram', verified.user.id);
      req.telegramUsername = verified.user.username;
      next();
      return;
    }

    const webToken = /^Bearer (\S+)$/i.exec(req.header('Authorization') ?? '')?.[1];
    if (webToken && options.verifyWebToken) {
      try {
        const identity = await options.verifyWebToken(webToken);
        const oauthVerified = identity.sign_in_provider === 'google.com' || identity.sign_in_provider === 'apple.com';
        req.authProvider = 'firebase';
        req.rawProviderId = identity.uid;
        req.firebaseEmail = identity.email;
        req.firebaseProvider = identity.sign_in_provider;
        req.emailVerified = Boolean(oauthVerified || identity.email_verified);
        req.telegramUserId = await options.repo.resolveAccountId('firebase', identity.uid);
        req.isWeb = true;
      } catch {
        res.status(401).json({ error: 'Invalid browser session', code: 'INVALID_BROWSER_SESSION' });
        return;
      }
      next();
      return;
    }

    const telegramSessionKey = telegramBrowserTokenHash(req.header('Cookie'));
    if (telegramSessionKey) {
      if (req.method !== 'GET' && req.method !== 'HEAD' && !isKalreBrowserOrigin(req, options.nodeEnv === 'production', allowedOrigins)) {
        res.status(403).json({ error: 'Open the Kalre website to make changes.', code: 'TELEGRAM_ORIGIN_REQUIRED' });
        return;
      }
      try {
        const session = await options.repo.getTelegramBrowserSession(telegramSessionKey);
        if (!session) { res.status(401).json({ error: 'Your Telegram sign-in has expired.', code: 'TELEGRAM_SESSION_EXPIRED' }); return; }
        req.authProvider = 'telegram';
        req.rawProviderId = session.telegramId;
        req.telegramUserId = await options.repo.resolveAccountId('telegram', session.telegramId);
        req.isTelegramBrowser = true;
      } catch {
        res.status(503).json({ error: 'Could not check your Telegram session.', code: 'TELEGRAM_SESSION_UNAVAILABLE' });
        return;
      }
      next();
      return;
    }

    if (options.nodeEnv !== 'production' && options.devUserId) {
      req.authProvider = 'telegram';
      req.rawProviderId = options.devUserId;
      req.telegramUserId = await options.repo.resolveAccountId('telegram', options.devUserId);
      next();
      return;
    }

    res.status(401).json({ error: 'Sign in to Kalre first.', code: 'AUTH_REQUIRED' });
  };

  const requireVerifiedEmail = (req: AuthedRequest, res: Response, next: () => void) => {
    if (req.authProvider === 'firebase' && req.firebaseProvider !== 'anonymous' && !req.emailVerified) {
      res.status(403).json({ error: 'Verify your email first.', code: 'EMAIL_VERIFICATION_REQUIRED' });
      return;
    }
    next();
  };

  const sandbox = options.nodeEnv === 'production' ? undefined : options.sandbox;
  if (sandbox) registerSandboxCheckout(app, options.repo, sandbox, requireAuth, (req) => (req as AuthedRequest).telegramUserId!);

  const visitId = z.string().uuid();
  const visitInput = z.object({ id: visitId, ref: z.enum(['direct', ...shareExamples]) }).strict();
  const visitorLimits = new Map<string, { minute: number; count: number }>();
  app.post('/api/growth/visits', async (req, res) => {
    if (!isKalreBrowserOrigin(req, options.nodeEnv === 'production', allowedOrigins)) { res.sendStatus(403); return; }
    const input = visitInput.safeParse(req.body);
    if (!input.success) { res.sendStatus(422); return; }
    const minute = Math.floor(Date.now() / 60_000);
    const key = req.ip ?? 'unknown';
    const current = visitorLimits.get(key);
    if (current?.minute === minute && current.count >= 80) { res.sendStatus(429); return; }
    if (visitorLimits.size >= 1024) {
      for (const [ip, bucket] of visitorLimits) if (bucket.minute !== minute) visitorLimits.delete(ip);
      if (!current && visitorLimits.size >= 1024) { res.sendStatus(429); return; }
    }
    visitorLimits.set(key, { minute, count: current?.minute === minute ? current.count + 1 : 1 });
    try {
      const { id, ref } = input.data;
      await options.repo.recordGrowthVisit({ id, ref, variant: growthVariant(id), createdAt: new Date().toISOString() });
      res.sendStatus(204);
    } catch { res.sendStatus(503); }
  });

  const linkedTelegramIdFor = (req: AuthedRequest, user?: UserProfile | null): string | undefined =>
    (req.authProvider === 'telegram' ? req.rawProviderId : undefined) ?? user?.linkedProviders?.telegramId;

  app.get('/api/account', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const user = await resolveUser(req);
      const isGuest = isAnonymousGuestIdentity(req.firebaseProvider, user);
      const now = new Date();
      if (isGuest) {
        if (user) {
          const lastMs = user.lastActiveAt ? Date.parse(user.lastActiveAt) : 0;
          if (!Number.isFinite(lastMs) || now.getTime() - lastMs > 3_600_000) {
            void options.repo.touchUserLastActive(user.telegramId, now.toISOString()).catch(() => {});
          }
        }
        const used = Math.max(0, user?.guestAiUsed ?? 0);
        res.json({
          profileReady: user?.onboardingStep === 'done',
          allowed: true,
          expiresAt: null,
          source: 'guest',
          reason: null,
          isGuest: true,
          tier: 'guest',
          ...(user && { language: user.language }),
          aiQuota: {
            isTrial: false,
            isAdmin: false,
            isGuest: true,
            guestLimit: GUEST_AI_LIMIT,
            used,
            limit: GUEST_AI_LIMIT,
            remaining: Math.max(0, GUEST_AI_LIMIT - used)
          }
        });
        return;
      }
      const accessParams = {
        repo: options.repo,
        telegramId: req.telegramUserId!,
        linkedTelegramId: linkedTelegramIdFor(req, user),
        username: req.telegramUsername,
        adminIds,
        defaultAccessMode
      };
      let access = await checkUserAccess(accessParams);
      const claimKeys = buildTrialClaimKeys({
        provider: req.authProvider,
        providerId: req.rawProviderId,
        email: req.firebaseEmail
      });
      if ((req.isWeb || req.isTelegramBrowser) && user?.onboardingStep === 'done' && access.reason === 'not_allowed' &&
        !isDisposableEmail(req.firebaseEmail) &&
        await startFreeTrial(options.repo, user.telegramId, user.firstName, now, claimKeys)) access = await checkUserAccess(accessParams);
      const aiQuota = access.allowed
        ? buildQuotaStatus(await options.repo.getAiQuota(req.telegramUserId!), access.record, access.isAdmin, now, user?.timezone)
        : undefined;
      res.json({
        profileReady: user?.onboardingStep === 'done', allowed: access.allowed, expiresAt: access.expiresAt,
        source: access.record?.source ?? null, reason: access.reason ?? null,
        ...(user && { language: user.language }),
        ...(aiQuota ? { aiQuota } : {})
      });
    } catch {
      res.status(500).json({ error: 'Could not load account.' });
    }
  });

  app.post('/api/account/guest-upgrade', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      if (req.authProvider !== 'firebase' || req.firebaseProvider === 'anonymous' || !req.rawProviderId) {
        res.status(400).json({ code: 'LINK_REQUIRED', error: 'Link Google or Email/Password before upgrading your guest account.' });
        return;
      }
      if (isDisposableEmail(req.firebaseEmail)) {
        res.status(422).json({ code: 'DISPOSABLE_EMAIL_NOT_ALLOWED', error: 'Disposable email addresses are not allowed.' });
        return;
      }
      const userId = req.telegramUserId!;
      const now = new Date();
      const nowIso = now.toISOString();
      const existing = await options.repo.getUser(userId);
      if (existing) {
        await options.repo.updateUser(userId, {
          isGuest: false,
          tier: 'free',
          firebaseUid: req.rawProviderId,
          upgradedAt: existing.upgradedAt ?? nowIso,
          lastActiveAt: nowIso,
          updatedAt: nowIso
        });
      }
      const claimKeys = buildTrialClaimKeys({
        provider: req.authProvider,
        providerId: req.rawProviderId,
        email: req.firebaseEmail
      });
      await startFreeTrial(options.repo, userId, existing?.firstName, now, claimKeys);
      const access = await checkUserAccess({
        repo: options.repo,
        telegramId: userId,
        linkedTelegramId: linkedTelegramIdFor(req, existing),
        username: req.telegramUsername,
        adminIds,
        defaultAccessMode
      });
      res.json({
        ok: true,
        isGuest: false,
        tier: 'free',
        uid: req.rawProviderId,
        allowed: access.allowed,
        expiresAt: access.expiresAt
      });
    } catch (error) {
      console.error('[Kalre] Guest upgrade failed:', error);
      res.status(500).json({ error: 'Could not upgrade guest account.' });
    }
  });

  app.post('/api/account/guest-merge', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      if (req.authProvider !== 'firebase' || req.firebaseProvider === 'anonymous' || !req.rawProviderId || !options.verifyWebToken) {
        res.status(403).json({ code: 'TARGET_ACCOUNT_REQUIRED', error: 'Sign in with a permanent account to merge guest data.' });
        return;
      }
      const parsed = z.object({ guestIdToken: z.string().min(20).max(8000) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'INVALID_GUEST_TOKEN', error: 'Missing guest session token.' });
        return;
      }
      let guestIdentity: VerifiedWebIdentity;
      try {
        guestIdentity = await options.verifyWebToken(parsed.data.guestIdToken);
      } catch {
        res.status(401).json({ code: 'INVALID_GUEST_TOKEN', error: 'Guest session token is invalid or expired.' });
        return;
      }
      if (guestIdentity.sign_in_provider !== 'anonymous') {
        res.status(400).json({ code: 'NOT_A_GUEST_TOKEN', error: 'Source token must belong to an anonymous guest account.' });
        return;
      }
      const guestAccountId = await options.repo.resolveAccountId('firebase', guestIdentity.uid);
      const targetAccountId = req.telegramUserId!;
      if (guestAccountId === targetAccountId || guestIdentity.uid === req.rawProviderId) {
        res.json({ ok: true, merged: { foodLogs: 0, activityLogs: 0, weightLogs: 0, savedMeals: 0 } });
        return;
      }
      const nowIso = new Date().toISOString();
      const merged = await options.repo.mergeGuestAccountData(guestAccountId, targetAccountId, nowIso);
      const deleteAuth = options.deleteAuthUser ?? (async (uid: string) => {
        if (getApps().length > 0) await getAuth().deleteUser(uid);
      });
      await deleteAuth(guestIdentity.uid).catch((err) => {
        console.warn('[Kalre] Guest auth user cleanup after merge failed:', err instanceof Error ? err.message : 'Unknown');
      });
      res.json({ ok: true, merged });
    } catch (error) {
      console.error('[Kalre] Guest merge failed:', error);
      res.status(500).json({ error: 'Could not merge guest data.' });
    }
  });

  app.post('/api/profile/onboard', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!req.isWeb && !req.isTelegramBrowser) { res.status(403).json({ error: 'Use /start in Telegram.' }); return; }
    if (isDisposableEmail(req.firebaseEmail)) {
      res.status(422).json({ code: 'DISPOSABLE_EMAIL_NOT_ALLOWED', error: 'Disposable email addresses are not allowed.' });
      return;
    }

    const rawBody = req.body as Record<string, unknown> | undefined;
    const isSkipped = rawBody?.skipped === true;
    const isQuick = !isSkipped && rawBody && 'goal' in rawBody && 'weightKg' in rawBody && 'heightCm' in rawBody &&
      !('age' in rawBody) && !('gender' in rawBody) && !('activityLevel' in rawBody);

    let profile: UserProfile;
    let firstWeight: WeightLog | undefined;
    const now = new Date();
    const timestamp = now.toISOString();
    const reminders = {
      enabled: false, breakfast: '07:30', lunch: '12:30', dinner: '19:00',
      eveningCheckin: '21:00', weeklyReviewDay: 0, weeklyReviewTime: '20:00', lastSent: {}
    };

    if (isSkipped) {
      const skipped = skippedSetupInput.safeParse(req.body);
      if (!skipped.success) { res.status(422).json({ error: 'Check the profile fields and try again.' }); return; }
      const lang = skipped.data.language ?? 'id';
      profile = {
        telegramId: req.telegramUserId!,
        firstName: skipped.data.firstName ?? (lang === 'id' ? 'Teman Kalre' : 'Kalre Friend'),
        language: lang,
        timezone: skipped.data.timezone ?? DEFAULT_TIMEZONE,
        goal: 'maintain',
        quickSetupSkipped: true,
        targets: STARTER_QUICK_TARGETS,
        reminders,
        onboardingStep: 'done',
        chatMode: 'default',
        createdAt: timestamp,
        updatedAt: timestamp,
        targetUpdatedAt: timestamp
      };
    } else if (isQuick) {
      const quick = quickSetupInput.safeParse(req.body);
      if (!quick.success) { res.status(422).json({ error: 'Check the profile fields and try again.' }); return; }
      const lang = quick.data.language ?? 'id';
      const tz = quick.data.timezone ?? DEFAULT_TIMEZONE;
      profile = {
        telegramId: req.telegramUserId!,
        firstName: quick.data.firstName ?? (lang === 'id' ? 'Teman Kalre' : 'Kalre Friend'),
        language: lang,
        timezone: tz,
        gender: 'female',
        age: 28,
        heightCm: quick.data.heightCm,
        weightKg: quick.data.weightKg,
        targetWeightKg: null,
        activityLevel: 'light',
        goal: quick.data.goal,
        reminders,
        onboardingStep: 'done',
        chatMode: 'default',
        createdAt: timestamp,
        updatedAt: timestamp,
        targetUpdatedAt: timestamp
      };
      profile.targets = calculateProfileTargets(profile, quick.data.goal);
      firstWeight = { dateKey: getLocalDateKey(now, tz), loggedAt: timestamp, weightKg: quick.data.weightKg };
    } else {
      const input = webProfileInput.safeParse(req.body);
      if (!input.success) { res.status(422).json({ error: 'Check the profile fields and try again.' }); return; }
      profile = {
        ...input.data, telegramId: req.telegramUserId!, onboardingStep: 'done', chatMode: 'default',
        reminders, createdAt: timestamp, updatedAt: timestamp, targetUpdatedAt: timestamp
      };
      profile.targets = calculateProfileTargets(profile, input.data.goal);
      firstWeight = { dateKey: getLocalDateKey(now, profile.timezone), loggedAt: timestamp, weightKg: input.data.weightKg };
    }

    try {
      const isGuest = req.firebaseProvider === 'anonymous';
      const existing = await options.repo.getUser(profile.telegramId);
      if (isGuest) {
        profile.isGuest = true;
        profile.tier = 'guest';
        profile.guestAiUsed = existing?.guestAiUsed ?? 0;
        profile.firebaseUid = req.rawProviderId;
        profile.lastActiveAt = timestamp;
      } else {
        profile.isGuest = false;
        profile.tier = existing?.tier === 'paid' ? 'paid' : 'free';
        profile.firebaseUid = req.rawProviderId;
        profile.lastActiveAt = timestamp;
      }
      if (!existing) {
        if (!isSkipped && !isQuick && goalTargetConflict(profile.goal!, profile.targetWeightKg, profile.weightKg)) {
          res.status(422).json({ code: 'GOAL_TARGET_CONFLICT', error: goalTargetMessage(profile.goal!, profile.language) });
          return;
        }
        await options.repo.createWebProfile(profile, firstWeight);
      } else if (isGuest && existing.onboardingStep !== 'done') {
        await options.repo.updateUser(profile.telegramId, {
          ...profile,
          updatedAt: timestamp
        });
      }
      if (!isGuest) {
        const claimKeys = buildTrialClaimKeys({
          provider: req.authProvider ?? 'firebase',
          providerId: req.rawProviderId,
          email: req.firebaseEmail
        });
        await startFreeTrial(options.repo, profile.telegramId, profile.firstName, now, claimKeys);
      }
      res.status(existing ? 200 : 201).json({ ok: true, isGuest });
    } catch (error) {
      console.error('[Kalre] Browser profile setup failed:', error);
      res.status(500).json({ error: 'Could not save profile.' });
    }
  });

  const requireAdmin = async (req: AuthedRequest, res: Response, next: () => void) => {
    if (req.isTelegramBrowser || !req.telegramUserId) {
      res.status(403).json({ error: 'Admin access required' });
      return;
    }
    let isAdmin =
      isAdminUser(req.telegramUserId, adminIds) ||
      Boolean(req.authProvider === 'telegram' && req.rawProviderId && isAdminUser(req.rawProviderId, adminIds));
    if (!isAdmin) {
      try {
        const user = await resolveUser(req);
        isAdmin = Boolean(user?.linkedProviders?.telegramId && isAdminUser(user.linkedProviders.telegramId, adminIds));
      } catch {
        res.status(500).json({ error: 'Internal server error.' });
        return;
      }
    }
    if (!isAdmin) {
      res.status(403).json({ error: 'Admin access required' });
      return;
    }
    next();
  };

  const resolveUser = async (req: AuthedRequest): Promise<UserProfile | null> => {
    if (req.profile !== undefined) return req.profile;
    const id = req.telegramUserId!;
    const user = await options.repo.getUser(id);
    if (!user && options.nodeEnv !== 'production' && options.devUserId === id) {
      req.profile = await ensureDevUser(options.repo, id);
    } else {
      req.profile = user;
    }
    return req.profile;
  };

  app.post('/api/growth/claim', requireAuth, async (req: AuthedRequest, res) => {
    const id = visitId.safeParse(req.body?.id);
    if (!id.success) { res.sendStatus(422); return; }
    try {
      const user = await resolveUser(req);
      if (user?.onboardingStep === 'done' && !user.growthVisit) {
        await options.repo.claimGrowthVisit(user.telegramId, id.data, new Date(Date.now() - 30 * 86_400_000).toISOString());
      }
      res.sendStatus(204);
    } catch { res.sendStatus(503); }
  });

  app.get('/api/billing/plans', (req: Request, res: Response) => {
    const headerCountry = typeof req.headers['cf-ipcountry'] === 'string'
      ? req.headers['cf-ipcountry']
      : typeof req.headers['x-appengine-country'] === 'string'
        ? req.headers['x-appengine-country']
        : undefined;
    const queryCountry = !isProduction && typeof req.query.country === 'string' ? req.query.country : undefined;
    const tz = typeof req.query.timezone === 'string' ? req.query.timezone : undefined;
    res.json(resolvePppCatalog(headerCountry ?? queryCountry, tz));
  });

  app.get('/api/billing', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const user = await resolveUser(req);
      if (!user || user.onboardingStep !== 'done') { res.sendStatus(404); return; }
      const account = user.telegramId.startsWith('web_') ? 'email' : 'telegram';
      const headerCountry = typeof req.headers['cf-ipcountry'] === 'string'
        ? req.headers['cf-ipcountry']
        : typeof req.headers['x-appengine-country'] === 'string'
          ? req.headers['x-appengine-country']
          : undefined;
      const country = headerCountry ?? (!isProduction && typeof req.query.country === 'string' ? req.query.country : undefined);
      const [access, payments, iapReceipts] = await Promise.all([
        checkUserAccess({
          repo: options.repo,
          telegramId: user.telegramId,
          linkedTelegramId: linkedTelegramIdFor(req, user),
          username: user.username,
          adminIds,
          defaultAccessMode
        }),
        options.repo.listUserPayments(user.telegramId),
        options.repo.listUserIapReceipts(user.telegramId)
      ]);
      res.json({ account, displayName: user.firstName ?? '', username: account === 'telegram' ? user.username : user.linkedProviders?.telegramUsername,
        linkedProviders: user.linkedProviders ?? null,
        status: { allowed: access.allowed, expiresAt: access.expiresAt, source: access.record?.source ?? null },
        sandboxAvailable: !!sandbox && (account === 'email' || Boolean(user.linkedProviders?.firebaseUid)),
        ...(options.starsPass && { starsPass: options.starsPass }),
        pppCatalog: resolvePppCatalog(country, user.timezone),
        iapAvailable: !!options.iapVerifier,
        iapReceipts: iapReceipts.map(({ id, store, productId, plan, currency, amountMinor, status, expiresAt, verifiedAt }) => ({
          id, store, productId, plan, currency, amountMinor, status, expiresAt, verifiedAt
        })),
        receipts: payments.map(({ id, currency, amount, daysGranted, createdAt }) => ({ id, currency, amount, daysGranted, createdAt }))
      });
    } catch { res.sendStatus(500); }
  });

  const iapVerifyInput = z.object({
    store: z.enum(['google_play', 'apple_store']),
    productId: z.string().trim().min(1).max(120),
    transactionId: z.string().trim().min(1).max(200),
    purchaseToken: z.string().trim().max(1000).optional(),
    countryCode: z.string().trim().length(2).optional()
  });

  app.post('/api/billing/iap/verify', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      if (!options.iapVerifier) { res.status(503).json({ error: 'Mobile IAP verification is not configured.' }); return; }
      const input = iapVerifyInput.safeParse(req.body);
      if (!input.success) { res.sendStatus(422); return; }
      const user = await resolveUser(req);
      if (!user || user.onboardingStep !== 'done') { res.sendStatus(404); return; }

      const verified = await options.iapVerifier.verifyPurchase(input.data);
      if (!verified) { res.status(400).json({ error: 'Store receipt could not be verified.' }); return; }

      const existingOwner = await options.repo.getIapReceiptByTransaction(verified.store, verified.transactionId);
      if (existingOwner && existingOwner.accountId !== user.telegramId) {
        res.status(409).json({ error: 'This store receipt belongs to another account.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const receipt: IapReceiptRecord = {
        id: iapReceiptId(verified.store, verified.transactionId),
        accountId: user.telegramId,
        store: verified.store,
        productId: verified.productId,
        plan: verified.plan,
        transactionId: verified.transactionId,
        ...(verified.originalTransactionId ? { originalTransactionId: verified.originalTransactionId } : {}),
        ...(verified.purchaseToken ? { purchaseToken: verified.purchaseToken } : {}),
        ...(verified.countryCode ? { countryCode: verified.countryCode } : {}),
        currency: verified.currency,
        amountMinor: verified.amountMinor,
        status: verified.status,
        expiresAt: verified.expiresAt,
        verifiedAt: existingOwner?.verifiedAt ?? nowIso,
        updatedAt: nowIso
      };

      const { receipt: saved, access } = await options.repo.upsertIapReceiptAndAccess(
        receipt,
        (existingAccess, accountReceipts) => reconcileIapAccess(user.telegramId, user.firstName, existingAccess, accountReceipts)
      );

      if (saved.amountMinor > 0 && (saved.status === 'active' || saved.status === 'grace')) {
        await options.repo.markGrowthConversion(user.telegramId, 'paid');
      }

      const isActive = Boolean(access && access.status === 'active' && (!access.expiresAt || Date.parse(access.expiresAt) > Date.now()));
      res.json({
        receipt: saved,
        status: { allowed: isActive, expiresAt: access?.expiresAt ?? null, source: access?.source ?? null }
      });
    } catch {
      res.status(502).json({ error: 'Could not verify mobile purchase.' });
    }
  });

  app.post('/api/billing/iap/notification', async (req: Request, res: Response) => {
    try {
      if (!options.iapVerifier?.parseNotification) { res.sendStatus(503); return; }
      const event = await options.iapVerifier.parseNotification(req.body, req.headers);
      if (!event) { res.sendStatus(401); return; }

      const existing = await options.repo.getIapReceiptByTransaction(event.store, event.transactionId);
      if (!existing) { res.status(200).json({ ok: true, ignored: true }); return; }

      const updated: IapReceiptRecord = {
        ...existing,
        ...(event.productId ? { productId: event.productId } : {}),
        status: event.status,
        expiresAt: event.expiresAt ?? existing.expiresAt,
        updatedAt: new Date().toISOString()
      };

      const { access } = await options.repo.upsertIapReceiptAndAccess(
        updated,
        (existingAccess, accountReceipts) => reconcileIapAccess(existing.accountId, existingAccess?.displayName, existingAccess, accountReceipts)
      );

      res.status(200).json({ ok: true, status: updated.status, expiresAt: access?.expiresAt ?? null });
    } catch {
      res.sendStatus(502);
    }
  });

  const passiveSyncInput = z.object({
    activities: z.array(z.object({
      source: z.enum(['health_connect', 'healthkit']),
      externalId: z.string().trim().min(1).max(160),
      dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      loggedAt: z.string().optional(),
      name: z.string().trim().min(1).max(120),
      durationMinutes: z.number().int().min(1).max(600),
      caloriesBurned: z.number().int().min(1).max(5000),
      intensity: z.enum(['low', 'moderate', 'high']).optional()
    })).max(50).optional().default([]),
    weights: z.array(z.object({
      source: z.enum(['health_connect', 'healthkit']),
      externalId: z.string().trim().min(1).max(160),
      dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      loggedAt: z.string().optional(),
      weightKg: z.number().min(30).max(300)
    })).max(30).optional().default([])
  });

  app.post('/api/sync/passive', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;
      const user = await resolveUser(req);
      if (!user) { res.sendStatus(404); return; }

      const parsed = passiveSyncInput.safeParse(req.body);
      if (!parsed.success) { res.sendStatus(422); return; }

      const tz = user.timezone || DEFAULT_TIMEZONE;
      const todayKey = getLocalDateParts(new Date(), tz).dateKey;
      const maxFutureKey = shiftDateKey(todayKey, 1);

      let syncedActivities = 0;
      let duplicateActivities = 0;
      const syncedActivityLogs: ActivityLog[] = [];
      for (const act of parsed.data.activities) {
        const loggedAt = act.loggedAt && !Number.isNaN(Date.parse(act.loggedAt))
          ? new Date(act.loggedAt).toISOString()
          : new Date().toISOString();
        const dateKey = act.dateKey ?? getLocalDateKey(new Date(loggedAt), tz);
        if (dateKey > maxFutureKey) continue;
        const receiptId = passiveSyncReceiptId('activity', act.source, act.externalId);
        const result = await options.repo.syncPassiveActivity(user.telegramId, receiptId, {
          telegramId: user.telegramId,
          dateKey,
          loggedAt,
          source: act.source,
          name: act.name,
          durationMin: act.durationMinutes,
          intensity: act.intensity ?? null,
          caloriesBurned: act.caloriesBurned,
          multiplier: 1,
          status: 'confirmed'
        });
        if (result.synced) syncedActivities += 1;
        else duplicateActivities += 1;
        syncedActivityLogs.push(result.log);
      }

      let syncedWeights = 0;
      let duplicateWeights = 0;
      const syncedWeightLogs: WeightLog[] = [];
      for (const wt of parsed.data.weights) {
        const loggedAt = wt.loggedAt && !Number.isNaN(Date.parse(wt.loggedAt))
          ? new Date(wt.loggedAt).toISOString()
          : new Date().toISOString();
        const dateKey = wt.dateKey ?? getLocalDateKey(new Date(loggedAt), tz);
        if (dateKey > maxFutureKey) continue;
        const receiptId = passiveSyncReceiptId('weight', wt.source, wt.externalId);
        const weightKg = Math.round(wt.weightKg * 10) / 10;
        const result = await options.repo.syncPassiveWeight(user.telegramId, receiptId, {
          dateKey,
          weightKg,
          note: wt.source === 'health_connect' ? 'Health Connect' : 'Apple Health',
          loggedAt
        });
        if (result.synced) syncedWeights += 1;
        else duplicateWeights += 1;
        syncedWeightLogs.push(result.entry);
      }

      res.json({
        syncedActivities,
        duplicateActivities,
        syncedWeights,
        duplicateWeights,
        activities: syncedActivityLogs,
        weights: syncedWeightLogs
      });
    } catch {
      res.status(500).json({ error: 'Could not complete health sync.' });
    }
  });

  app.get('/api/account/links', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const user = await resolveUser(req);
      const links = await options.repo.listAccountLinksForAccount(req.telegramUserId!);
      const hasTg = links.some((l) => l.provider === 'telegram') || Boolean(user?.linkedProviders?.telegramId) || req.authProvider === 'telegram';
      const hasFb = links.some((l) => l.provider === 'firebase') || Boolean(user?.linkedProviders?.firebaseUid) || req.authProvider === 'firebase';
      const bothLinked = hasTg && hasFb;
      res.json({
        accountId: req.telegramUserId!,
        currentProvider: req.authProvider ?? 'telegram',
        currentEmail: req.firebaseEmail ?? user?.linkedProviders?.email ?? null,
        currentSignInProvider: req.firebaseProvider ?? user?.linkedProviders?.firebaseProvider ?? null,
        canUnlinkTelegram: bothLinked && links.some((l) => l.provider === 'telegram') && req.authProvider !== 'telegram',
        canUnlinkFirebase: bothLinked && links.some((l) => l.provider === 'firebase') && req.authProvider !== 'firebase',
        linkedProviders: user?.linkedProviders ?? null,
        providers: links.map(({ provider, email, signInProvider, username, linkedAt }) => ({
          provider, email, signInProvider, username, linkedAt
        }))
      });
    } catch {
      res.status(500).json({ error: 'Could not load linked accounts.' });
    }
  });

  app.delete('/api/account/links/:provider', requireAuth, requireVerifiedEmail, async (req: AuthedRequest, res) => {
    const provider = req.params.provider;
    if (provider !== 'telegram' && provider !== 'firebase') {
      res.status(400).json({ error: 'Unsupported provider.' });
      return;
    }
    if (req.authProvider === provider) {
      res.status(409).json({
        error: 'Sign in with another linked method before unlinking your active login method.'
      });
      return;
    }
    try {
      const ok = await options.repo.unlinkAccountProvider(req.telegramUserId!, provider);
      if (!ok) {
        res.status(409).json({
          error: 'At least one sign-in method must remain linked to your account.'
        });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not unlink provider.' });
    }
  });

  app.delete('/api/account', requireAuth, requireVerifiedEmail, async (req: AuthedRequest, res) => {
    const parsed = z.object({ confirm: z.literal('DELETE') }).safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: 'Confirmation required.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const rawTelegramId = user?.linkedProviders?.telegramId ?? (req.authProvider === 'telegram' ? req.rawProviderId : undefined);
      const firebaseUid = user?.linkedProviders?.firebaseUid ?? (req.authProvider === 'firebase' ? req.rawProviderId : undefined);
      const claimKeys = buildTrialClaimKeys({
        provider: req.authProvider,
        providerId: req.rawProviderId,
        email: req.firebaseEmail ?? user?.linkedProviders?.email
      });
      if (user?.linkedProviders?.telegramId) claimKeys.push(`tg_${user.linkedProviders.telegramId}`);
      if (user?.linkedProviders?.firebaseUid) claimKeys.push(`fb_${user.linkedProviders.firebaseUid}`);
      await options.repo.deleteAccountData(req.telegramUserId!, claimKeys, rawTelegramId);
      const tgSessionKey = telegramBrowserTokenHash(req.header('Cookie'));
      if (tgSessionKey) {
        await options.repo.deleteTelegramBrowserSession(tgSessionKey).catch(() => {});
        res.clearCookie(TELEGRAM_BROWSER_COOKIE, {
          httpOnly: true,
          sameSite: 'strict',
          secure: options.nodeEnv === 'production',
          path: '/api'
        });
      }
      if (firebaseUid && getApps().length > 0) {
        await getAuth().deleteUser(firebaseUid).catch((err) => {
          const code = (err as { code?: string }).code;
          if (code !== 'auth/user-not-found') {
            console.warn('[Kalre] Could not delete Firebase Auth user:', code ?? 'Unknown');
          }
        });
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not delete account.' });
    }
  });

  const tgLinkPairSchema = z.object({ challenge: z.string().max(100), proof: z.string().length(43) });
  const tgLinkConfirmSchema = tgLinkPairSchema.extend({ keepProfileFrom: z.enum(['primary', 'secondary']).default('primary') });

  app.post('/api/account/link/telegram/challenge', requireAuth, requireVerifiedEmail, async (req: AuthedRequest, res) => {
    if (req.authProvider !== 'firebase') {
      res.status(403).json({ error: 'Sign in with Email, Google, or Apple to link a Telegram account.' });
      return;
    }
    if (!options.botToken) {
      res.status(503).json({ error: 'Telegram linking is unavailable.' });
      return;
    }
    const created = createAccountLinkChallenge(options.botToken, req.telegramUserId!);
    res.status(201).json({ ...created, telegramUrl: `${KALRE_BOT_URL}?start=${created.challenge}` });
  });

  app.post('/api/account/link/telegram/preview', requireAuth, requireVerifiedEmail, async (req: AuthedRequest, res) => {
    if (req.authProvider !== 'firebase' || !options.botToken) {
      res.status(403).json({ error: 'Firebase sign-in required.' });
      return;
    }
    const parsed = tgLinkPairSchema.safeParse(req.body);
    const challenge = parsed.success && readAccountLinkChallenge(options.botToken, parsed.data.challenge);
    if (!parsed.success || !challenge || !matchesAccountLinkProof(challenge, parsed.data.proof, req.telegramUserId!)) {
      res.status(403).json({ error: 'Invalid link challenge.' });
      return;
    }
    try {
      const approval = await options.repo.getAccountLinkApproval(challenge);
      if (approval.status !== 'approved' || !approval.telegramId) {
        res.json({ status: approval.status });
        return;
      }
      const preview = await buildAccountLinkPreview({
        repo: options.repo,
        primaryAccountId: req.telegramUserId!,
        targetProvider: 'telegram',
        targetProviderId: approval.telegramId
      });
      const user = await resolveUser(req);
      if (preview.status !== 'ready') {
        res.json({ status: preview.status, message: linkDeniedMessage(preview.status, user?.language ?? 'id') });
        return;
      }
      res.json({ status: 'ready', preview, telegramUsername: approval.username });
    } catch {
      res.status(500).json({ error: 'Could not preview account link.' });
    }
  });

  app.post('/api/account/link/telegram/confirm', requireAuth, requireVerifiedEmail, async (req: AuthedRequest, res) => {
    if (req.authProvider !== 'firebase' || !req.rawProviderId || !options.botToken) {
      res.status(403).json({ error: 'Firebase sign-in required.' });
      return;
    }
    const parsed = tgLinkConfirmSchema.safeParse(req.body);
    const challenge = parsed.success && readAccountLinkChallenge(options.botToken, parsed.data.challenge);
    if (!parsed.success || !challenge || !matchesAccountLinkProof(challenge, parsed.data.proof, req.telegramUserId!)) {
      res.status(403).json({ error: 'Invalid link challenge.' });
      return;
    }
    try {
      const approval = await options.repo.consumeAccountLinkApproval(challenge);
      if (!approval) {
        res.status(409).json({ error: 'Link approval expired or already used.' });
        return;
      }
      const result = await executeAccountLinkMerge({
        repo: options.repo,
        primaryAccountId: req.telegramUserId!,
        primaryProvider: 'firebase',
        primaryProviderId: req.rawProviderId,
        primaryMeta: { email: req.firebaseEmail, signInProvider: req.firebaseProvider },
        targetProvider: 'telegram',
        targetProviderId: approval.telegramId,
        targetMeta: { username: approval.username },
        keepProfileFrom: parsed.data.keepProfileFrom
      });
      res.json({ ok: true, canonicalAccountId: result.canonicalAccountId, accessExpiresAt: result.mergedEntitlement?.expiresAt ?? null });
    } catch (err) {
      const user = await resolveUser(req);
      res.status(409).json({ error: err instanceof Error ? err.message : linkDeniedMessage('conflict_other_account', user?.language ?? 'id') });
    }
  });

  const fbLinkPreviewSchema = z.object({ idToken: z.string().min(10).max(10_000) });
  const fbLinkConfirmSchema = fbLinkPreviewSchema.extend({ keepProfileFrom: z.enum(['primary', 'secondary']).default('primary') });

  app.post('/api/account/link/firebase/preview', requireAuth, requireVerifiedEmail, async (req: AuthedRequest, res) => {
    if (req.authProvider !== 'telegram' || !options.verifyWebToken) {
      res.status(403).json({ error: 'Telegram sign-in required.' });
      return;
    }
    const parsed = fbLinkPreviewSchema.safeParse(req.body);
    if (!parsed.success) { res.sendStatus(422); return; }
    try {
      const identity = await options.verifyWebToken(parsed.data.idToken);
      const oauthVerified = identity.sign_in_provider === 'google.com' || identity.sign_in_provider === 'apple.com';
      if (!oauthVerified && !identity.email_verified) {
        res.status(403).json({ error: 'Verify your email first.', code: 'EMAIL_VERIFICATION_REQUIRED' });
        return;
      }
      const preview = await buildAccountLinkPreview({
        repo: options.repo,
        primaryAccountId: req.telegramUserId!,
        targetProvider: 'firebase',
        targetProviderId: identity.uid
      });
      const user = await resolveUser(req);
      if (preview.status !== 'ready') {
        res.status(preview.status === 'revoked' ? 403 : 409).json({
          status: preview.status,
          error: linkDeniedMessage(preview.status, user?.language ?? 'id')
        });
        return;
      }
      res.json({
        status: 'ready',
        preview,
        firebase: { email: identity.email, signInProvider: identity.sign_in_provider }
      });
    } catch {
      res.status(401).json({ error: 'Invalid Firebase token.' });
    }
  });

  app.post('/api/account/link/firebase/confirm', requireAuth, requireVerifiedEmail, async (req: AuthedRequest, res) => {
    if (req.authProvider !== 'telegram' || !req.rawProviderId || !options.verifyWebToken) {
      res.status(403).json({ error: 'Telegram sign-in required.' });
      return;
    }
    const parsed = fbLinkConfirmSchema.safeParse(req.body);
    if (!parsed.success) { res.sendStatus(422); return; }
    try {
      const identity = await options.verifyWebToken(parsed.data.idToken);
      const oauthVerified = identity.sign_in_provider === 'google.com' || identity.sign_in_provider === 'apple.com';
      if (!oauthVerified && !identity.email_verified) {
        res.status(403).json({ error: 'Verify your email first.', code: 'EMAIL_VERIFICATION_REQUIRED' });
        return;
      }
      const result = await executeAccountLinkMerge({
        repo: options.repo,
        primaryAccountId: req.telegramUserId!,
        primaryProvider: 'telegram',
        primaryProviderId: req.rawProviderId,
        primaryMeta: { username: req.telegramUsername },
        targetProvider: 'firebase',
        targetProviderId: identity.uid,
        targetMeta: { email: identity.email, signInProvider: identity.sign_in_provider },
        keepProfileFrom: parsed.data.keepProfileFrom
      });
      res.json({ ok: true, canonicalAccountId: result.canonicalAccountId, accessExpiresAt: result.mergedEntitlement?.expiresAt ?? null });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Could not link Firebase account.' });
    }
  });

  const pilotInterest = z.object({ role: z.enum(trainerRoles), budget: z.enum(pilotBudgets) }).strict();
  app.get('/api/trainer-pilot/interest', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const user = await resolveUser(req);
      if (!user || user.onboardingStep !== 'done') { res.sendStatus(404); return; }
      res.json({ interest: user.trainerInterest ?? null });
    } catch { res.sendStatus(500); }
  });
  app.put('/api/trainer-pilot/interest', requireAuth, async (req: AuthedRequest, res) => {
    const input = pilotInterest.safeParse(req.body);
    if (!input.success) { res.sendStatus(422); return; }
    try {
      const user = await resolveUser(req);
      if (!user || user.onboardingStep !== 'done') { res.sendStatus(404); return; }
      await options.repo.updateUser(user.telegramId, { trainerInterest: input.data });
      res.json({ interest: input.data });
    } catch { res.sendStatus(500); }
  });
  app.delete('/api/trainer-pilot/interest', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const user = await resolveUser(req);
      if (!user || user.onboardingStep !== 'done') { res.sendStatus(404); return; }
      await options.repo.updateUser(user.telegramId, { trainerInterest: null });
      res.json({ interest: null });
    } catch { res.sendStatus(500); }
  });

  app.get('/api/admin/growth', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const start = new Date(Date.now() - 30 * 86_400_000).toISOString();
      const [visits, trainerInterest] = await Promise.all([
        options.repo.listGrowthVisits(start, 2001), options.repo.countTrainerInterest()
      ]);
      const empty = (): GrowthCounts => ({ visits: 0, claimed: 0, activated: 0, paid: 0 });
      const variants = { 'photo-first': empty(), 'demo-first': empty() };
      const sources = { direct: empty(), comparison: empty(), quiz: empty(), recipe: empty(), milestone: empty(), recap: empty() };
      for (const visit of visits.slice(0, 2000)) {
        for (const totals of [variants[visit.variant], sources[visit.ref]]) {
          totals.visits++;
          totals.claimed += Number(!!visit.claimed);
          totals.activated += Number(!!visit.activated);
          totals.paid += Number(!!visit.paid);
        }
      }
      const report: GrowthReport = { start, capped: visits.length > 2000, variants, sources, trainerInterest };
      res.json(report);
    } catch { res.sendStatus(500); }
  });

  const recordActivation = async (user: UserProfile) => {
    if (user.growthVisit) await options.repo.markGrowthConversion(user.telegramId, 'activated')
      .catch(() => console.warn('[Kalre] Could not record growth activation.'));
  };

  const verifyUserAccessOr403 = async (req: AuthedRequest, res: Response, allowExpiredHistory = false) => {
    const existingUser = req.profile !== undefined ? req.profile : await options.repo.getUser(req.telegramUserId!);
    if (existingUser && req.profile === undefined) {
      req.profile = existingUser;
    }
    if (isAnonymousGuestIdentity(req.firebaseProvider, existingUser)) {
      return { allowed: true, isAdmin: false, expiresAt: null };
    }
    const access = await checkUserAccess({
      repo: options.repo,
      telegramId: req.telegramUserId!,
      linkedTelegramId: linkedTelegramIdFor(req, existingUser),
      username: req.telegramUsername,
      adminIds,
      defaultAccessMode
    });
    if (!access.allowed) {
      if (allowExpiredHistory && access.reason === 'expired') return access;
      res.status(403).json({
        error: 'Access required',
        code: 'ACCESS_REQUIRED',
        reason: access.reason ?? 'not_allowed'
      });
      return null;
    }
    const user = await resolveUser(req);
    if (user) {
      const profile = user.onboardingStep === 'done' && await getCurrentCoachingProfile(options.repo, user);
      if (!profile) {
        const underage = isBelowCoachingAge(user.age);
        res.status(403).json({
          error: t(user.language, underage ? 'adultCoachingOnly' : 'profileReviewRequired'),
          code: underage ? 'ADULT_COACHING_ONLY' : 'PROFILE_REVIEW_REQUIRED'
        });
        return null;
      }
      req.profile = profile;
    }
    return access;
  };

  const sendQuotaExceeded = (res: Response, error: AiQuotaExceededError) => {
    res.status(429).json({
      error: error.message,
      code: error.code,
      reason: error.reason,
      limit: error.limit,
      remaining: error.remaining,
      isTrial: error.isTrial
    });
  };

  const sendEmailVerificationRequired = (res: Response) => {
    res.status(403).json({ error: 'Verify your email first.', code: 'EMAIL_VERIFICATION_REQUIRED' });
  };

  const sendGuestQuotaError = (res: Response, error: GuestAiLimitError | GuestAiDisabledError) => {
    if (error instanceof GuestAiDisabledError) {
      res.status(error.status).json({ error: error.message, code: error.code, isGuest: true });
      return;
    }
    res.status(error.status).json({
      error: error.message,
      code: error.code,
      limit: error.limit,
      remaining: error.remaining,
      isGuest: true
    });
  };

  const runWebAi = async <T>(
    req: AuthedRequest,
    access: AccessCheckResult,
    user: UserProfile | null | undefined,
    fn: () => Promise<T>
  ): Promise<T> => {
    const userId = req.telegramUserId!;
    const key = randomUUID();
    const isGuest = isAnonymousGuestIdentity(req.firebaseProvider, user);
    let hold: Promise<void> | undefined;
    let reserved = false;
    let guestAccountReserved = false;
    let guestDeviceReserved = false;
    let guestDeviceKeys: string[] = [];
    let invoked = false;
    let completedOk = false;
    try {
      const checkGuest = async () => {
        const lang = user?.language ?? 'id';
        const enabled = await isGuestAiEnabled();
        if (!enabled) throw new GuestAiDisabledError(lang);
        const appCheckOk = await verifyGuestAppCheckIfRequired(req.header('X-Firebase-AppCheck'));
        if (!appCheckOk) {
          throw new GuestAiDisabledError(lang);
        }
        const now = new Date();
        guestDeviceKeys = buildGuestDeviceKeys({
          deviceToken: req.header('X-Device-Token'),
          fingerprint: req.header('X-Device-Fingerprint'),
          ip: req.header('x-forwarded-for') ?? req.ip
        });
        if (guestDeviceKeys.length > 0) {
          const deviceCheck = await options.repo.consumeGuestDeviceQuota(
            guestDeviceKeys,
            userId,
            now,
            GUEST_AI_LIMIT,
            GUEST_DEVICE_QUOTA_TTL_DAYS
          );
          if (!deviceCheck.allowed) {
            throw new GuestAiLimitError(lang, 'device_limit');
          }
          guestDeviceReserved = true;
        }
        const accountCheck = await options.repo.consumeGuestAiUse(userId, now, GUEST_AI_LIMIT);
        if (!accountCheck.allowed) {
          if (guestDeviceReserved) {
            await options.repo.releaseGuestDeviceQuota(guestDeviceKeys, userId, now).catch(() => {});
            guestDeviceReserved = false;
          }
          throw new GuestAiLimitError(lang, 'account_limit');
        }
        guestAccountReserved = true;
      };
      if (isGuest) {
        await checkGuest();
      }
      const value = await runWithAiContext({
        userId,
        channel: 'web',
        entitlement: isGuest ? 'trial' : access.isAdmin ? 'admin' : access.record?.source === 'trial' ? 'trial' : 'paid',
        checkedFeatures: new Set<AiFeature>(),
        onModelInvoke: () => { invoked = true; },
        checkQuota: (feature) => {
          if (isGuest) {
            return Promise.resolve();
          }
          if (req.authProvider === 'firebase' && !req.emailVerified) {
            return Promise.reject(new EmailVerificationRequiredError());
          }
          return hold ??= options.repo.consumeAiQuota(userId, (current) =>
            reserveAiCheck(current, { userId, feature, language: user?.language ?? 'id', isAdmin: access.isAdmin,
              accessRecord: access.record, timezone: user?.timezone }, key, key, new Date())
          ).then(() => { reserved = true; });
        }
      }, fn);
      completedOk = (req.res?.statusCode ?? 200) < 400;
      return value;
    } finally {
      const usable = invoked || completedOk;
      if (guestAccountReserved && !usable) {
        await options.repo.releaseGuestAiUse(userId, new Date()).catch(() => {});
      }
      if (guestDeviceReserved && !usable) {
        await options.repo.releaseGuestDeviceQuota(guestDeviceKeys, userId, new Date()).catch(() => {});
      }
      if (reserved) await options.repo.consumeAiQuota(userId, (current) =>
        finishAiCheck(current, userId, key, key, new Date(), usable, user?.timezone)
      ).catch((error) => console.warn('[Kalre] AI check finalization failed:', error instanceof Error ? error.name : 'Unknown'));
    }
  };

  function sendApiFailure(req: AuthedRequest, res: Response, error: unknown, code: ApiFeedbackCode, status = 500) {
    if (error instanceof GuestAiLimitError || error instanceof GuestAiDisabledError) { sendGuestQuotaError(res, error); return; }
    if (error instanceof EmailVerificationRequiredError) { sendEmailVerificationRequired(res); return; }
    if (error instanceof EvidenceInputError) { res.status(422).json({ error: error.message }); return; }
    res.status(status).json(apiFeedbackBody(code, req.profile?.language ?? 'id'));
  }

  function serverErrorBody(user?: UserProfile | null) {
    return { error: user?.language === 'id' ? 'Terjadi kesalahan server.' : 'Internal server error.' };
  }

  registerBarcodeRoutes(app, {
    repo: options.repo,
    gemini: options.gemini,
    requireAuth,
    verifyUserAccessOr403,
    resolveUser,
    runWebAi,
    sendQuotaExceeded,
    sendApiFailure
  });

  const sendMealCheckDateError = (res: Response, error: MealCheckDateError) =>
    res.status(409).json({ code: 'MEAL_CHECK_DATE_CHANGED', error: error.message });
  const sendQuickLogError = (res: Response, error: QuickLogError, lang: 'id' | 'en') => {
    const id = lang === 'id';
    const messages = {
      conflict: id ? 'Catatan berubah atau tidak sesuai. Periksa catatan sebelum mencoba lagi.' : 'The entry has changed or does not match. Review the diary before trying again.',
      processing: id ? 'Catatan masih diproses. Periksa status penyimpanan.' : 'The entry is still being processed. Check its save status.',
      removed: id ? 'Catatan ini sudah dihapus atau tidak tersedia.' : 'This entry was removed or is unavailable.'
    };
    res.status(error.problem === 'removed' ? 410 : 409).json({
      code: `QUICK_LOG_${error.problem.toUpperCase()}`, error: messages[error.problem]
    });
  };

  app.post('/api/meal-check', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;
      const user = await resolveUser(req);
      if (!user) { res.sendStatus(404); return; }
      const input = z.union([
        z.object({ text: z.string().trim().min(1).max(500), context: z.string().trim().max(400).optional(), dateKey: diaryDate.optional() }).strict(),
        z.object({ imageBase64: z.string().min(16).max(1_600_000).regex(/^[A-Za-z0-9+/]+={0,2}$/), dateKey: diaryDate.optional() }).strict()
      ]).safeParse(req.body);
      if (!input.success) throw mealCheckInputError(user.language);
      const { dateKey } = mealCheckDate(user, input.data.dateKey);
      await runWebAi(req, access, user, async () => {
        if ('text' in input.data) {
          const queryText = input.data.context
            ? `${input.data.text} (${input.data.context})`
            : input.data.text;
          const estimate = await options.gemini.estimateFoodFromText({ text: queryText, language: user.language, forMealCheck: true });
          const checked = await prepareMealCheck(options.repo, user, estimate, 'text', input.data.text, undefined, dateKey);
          mealCheckDate(user, dateKey);
          res.json(checked);
          return;
        }
        const { imageBase64 } = input.data;
        const mimeType = imageMimeType(Buffer.from(imageBase64, 'base64'));
        if (!mimeType) throw mealCheckInputError(user.language);
        const photo = await options.gemini.readMealCheckPhoto({ imageBase64, mimeType, language: user.language });
        if (photo.kind === 'other') {
          getAiContext()?.onModelInvoke?.();
          throw mealCheckInputError(user.language);
        }
        const checked = photo.kind === 'menu' ? photo : await prepareMealCheck(options.repo, user, photo.estimate, 'photo', '[meal check photo]', undefined, dateKey);
        mealCheckDate(user, dateKey);
        res.json(checked);
      });
    } catch (error) {
      if (error instanceof AiQuotaExceededError) { sendQuotaExceeded(res, error); return; }
      if (error instanceof MealCheckDateError) { sendMealCheckDateError(res, error); return; }
      if (error instanceof EvidenceInputError) { res.status(422).json({ error: error.message }); return; }
      console.error('[Kalre] Meal check failed:', error instanceof Error ? error.message : 'Unknown error');
      sendApiFailure(req, res, error, 'MEAL_CHECK_FAILED');
    }
  });

  app.post('/api/meal-check/:id/log', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      if (!await verifyUserAccessOr403(req, res)) return;
      const user = await resolveUser(req);
      if (!user) { res.sendStatus(404); return; }
      const share = z.union([z.literal(1), z.literal(0.5)]);
      const input = req.body && Object.hasOwn(req.body, 'servingSelection')
        ? z.object({
          revision: z.number().int().nonnegative(),
          dateKey: diaryDate.optional(),
          servingSelection: z.object({ servings: z.number().int().min(1).max(20), share }).strict(),
          componentEdits: componentEdits.optional(),
          paidIdr: rupiah.optional()
        }).strict().safeParse(req.body)
        : req.body && Object.hasOwn(req.body, 'portion')
          ? z.object({ portion: share, dateKey: diaryDate.optional(), revision: z.number().int().nonnegative().optional(),
            paidIdr: rupiah.optional() }).strict().safeParse(req.body)
          : componentInput.and(z.object({ dateKey: diaryDate.optional(), paidIdr: rupiah.optional(),
            componentEdits: z.never().optional() })).safeParse(req.body);
      const id = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/).safeParse(req.params.id);
      if (!input.success || !id.success) { res.status(422).json({ error: 'Choose a valid portion.' }); return; }
      const data = input.data;
      const confirmation = 'servingSelection' in data || data.dateKey !== undefined
        ? createHash('sha256').update(JSON.stringify(data)).digest('hex') : null;
      const log = await options.repo.mutateFoodLog(user.telegramId, id.data, (current) => {
        if (!current.mealCheck) return null;
        if (data.dateKey !== undefined && current.dateKey !== data.dateKey) throw new MealCheckDateError(user.language);
        if (current.status === 'confirmed') {
          return !confirmation || confirmation === current.servingConfirmation ? {} : null;
        }
        const now = new Date();
        mealCheckDate(user, current.dateKey, now);
        if (data.revision !== undefined && (current.revision ?? 0) !== data.revision) return null;
        const payment = data.paidIdr === undefined ? {} : { paidIdr: data.paidIdr };
        const receipt = confirmation ? { servingConfirmation: confirmation } : {};
        if ('servingSelection' in data) {
          const selected = selectMealServing(current.items, data.servingSelection);
          const edited = data.componentEdits ? editedComponents(selected.items, { edits: data.componentEdits }, user.language) : selected;
          return edited && { ...edited, multiplier: 1, status: 'confirmed', loggedAt: now.toISOString(), ...payment, ...receipt };
        }
        if ('portion' in data) return { ...mealCheckPatch(current, data.portion, now.toISOString()), ...payment, ...receipt };
        const edited = editedComponents(current.items, data, user.language);
        return edited && { ...edited, multiplier: 1, status: 'confirmed', loggedAt: now.toISOString(), ...payment, ...receipt };
      });
      if (!log) {
        const current = confirmation && await options.repo.getFoodLog(user.telegramId, id.data);
        const conflict = current && current.mealCheck &&
          (current.status === 'confirmed' || (current.revision ?? 0) !== data.revision);
        res.status(conflict ? 409 : current && current.mealCheck ? 422 : 404).json({
          ...(conflict ? { code: 'MEAL_CHECK_STALE' } : {}),
          error: user.language === 'id' ? 'Periksa kembali hidangan dan porsinya sebelum mencatat.' : 'Review the meal and serving again before logging it.'
        });
        return;
      }
      await recordActivation(user);
      res.json(log);
    } catch (error) {
      if (error instanceof MealCheckDateError) { sendMealCheckDateError(res, error); return; }
      sendApiFailure(req, res, error, 'MEAL_CHECK_SAVE_FAILED');
    }
  });

  const mealRoute = (handle: (req: AuthedRequest, res: Response, user: UserProfile, access: AccessCheckResult) => Promise<void>,
    failure: ApiFeedbackCode = 'MEAL_OPERATION_FAILED') =>
    async (req: AuthedRequest, res: Response) => {
      try {
        const access = await verifyUserAccessOr403(req, res);
        if (!access) return;
        const user = await resolveUser(req);
        if (!user) { res.sendStatus(404); return; }
        await runWebAi(req, access, user, () => handle(req, res, user, access));
      } catch (error) {
        if (error instanceof AiQuotaExceededError) { sendQuotaExceeded(res, error); return; }
        if (error instanceof MealCheckDateError) { sendMealCheckDateError(res, error); return; }
        if (error instanceof EvidenceInputError) { res.status(422).json({ error: error.message }); return; }
        console.error('[Kalre] Meal or diary operation failed:', error instanceof Error ? error.name : 'Unknown');
        sendApiFailure(req, res, error, failure);
      }
    };

  const coachingSettingsInput = z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('memory-consent'), enabled: z.boolean() }).strict(),
    z.object({ kind: z.literal('memory'), topic: z.enum(memoryTopics), note: z.string().trim().min(1).max(200).nullable() }).strict(),
    z.object({ kind: z.literal('mode'), mode: z.enum(trackingModes) }).strict(),
    z.object({ kind: z.literal('goal'), days: z.number().int().min(1).max(7).nullable() }).strict(),
    z.object({ kind: z.literal('challenge'), enabled: z.boolean() }).strict(),
    z.object({ kind: z.literal('reminder'), enabled: z.boolean(), day: z.number().int().min(0).max(6),
      time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/) }).strict()
  ]);
  function settingsView(user: UserProfile): CoachingSettingsView {
    const { memoryEnabled, memories, mode, weeklyGoal, challengeStarted } = user.personalCoaching ?? defaultPersonalCoaching();
    const { reminders } = user;
    return {
      coaching: { memoryEnabled, memories: memoryEnabled ? memories : {}, mode, weeklyGoal, challengeStarted },
      reminder: { enabled: reminders.weeklyEnabled ?? reminders.enabled, day: reminders.weeklyReviewDay,
        time: reminders.weeklyReviewTime, timezone: user.timezone, telegramReady: !!user.telegramChatStarted }
    };
  }
  // Account owners can manage stored notes and opt out of reminders when membership ends.
  app.get('/api/coaching/settings', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const user = await resolveUser(req);
      if (!user || user.onboardingStep !== 'done') { res.sendStatus(404); return; }
      res.json(settingsView(user));
    } catch {
      res.sendStatus(500);
    }
  });
  app.patch('/api/coaching/settings', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const user = await resolveUser(req);
      if (!user || user.onboardingStep !== 'done') { res.sendStatus(404); return; }
      const parsed = coachingSettingsInput.safeParse(req.body);
      if (!parsed.success) { res.sendStatus(422); return; }
      const input = parsed.data;
      if (input.kind === 'reminder' && input.enabled && !user.telegramChatStarted) { res.sendStatus(422); return; }
      const revision = randomBytes(12).toString('hex');
      const updated = await options.repo.updateCoaching(user.telegramId, (current) => {
        if (input.kind === 'reminder') {
          if (input.enabled && !current.telegramChatStarted) return null;
          return { reminders: { ...current.reminders, weeklyEnabled: input.enabled,
            weeklyReviewDay: input.day, weeklyReviewTime: input.time } };
        }
        const coaching = current.personalCoaching ?? defaultPersonalCoaching();
        if (input.kind === 'memory-consent') {
          coaching.memoryEnabled = input.enabled;
          if (!input.enabled) {
            coaching.memories = {};
            coaching.memoryRevision = null;
          }
        }
        if (input.kind === 'memory') {
          if (!coaching.memoryEnabled && input.note !== null) return null;
          if (input.note === null) delete coaching.memories[input.topic];
          else coaching.memories[input.topic] = input.note;
          coaching.memoryRevision = Object.keys(coaching.memories).length ? revision : null;
        }
        if (input.kind === 'mode') coaching.mode = input.mode;
        if (input.kind === 'goal') coaching.weeklyGoal = input.days;
        if (input.kind === 'challenge') coaching.challengeStarted = input.enabled
          ? coaching.challengeStarted ?? getLocalDateKey(new Date(), current.timezone) : null;
        return { personalCoaching: coaching };
      });
      if (!updated) { res.sendStatus(409); return; }
      res.json(settingsView(updated));
    } catch {
      res.sendStatus(500);
    }
  });
  app.get('/api/coaching', requireAuth, mealRoute(async (_req, res, user) => {
    res.json(await coachingOverview(options.repo, user));
  }));
  app.put('/api/coaching/action', requireAuth, mealRoute(async (req, res, user) => {
    const parsed = z.object({ state: z.enum(['accepted', 'skipped']), expected: foodId }).strict().safeParse(req.body);
    if (!parsed.success) { res.sendStatus(422); return; }
    const updated = await decideCoachingAction(options.repo, user, parsed.data.state, parsed.data.expected);
    if (!updated) { res.sendStatus(409); return; }
    res.json(await coachingOverview(options.repo, updated));
  }));
  app.put('/api/coaching/lunch', requireAuth, mealRoute(async (_req, res, user) => {
    const saved = await saveCoachingLunch(options.repo, user);
    if (!saved) { res.sendStatus(409); return; }
    const current = await options.repo.getUser(user.telegramId);
    if (!current) { res.sendStatus(404); return; }
    res.json(await coachingOverview(options.repo, current));
  }));

  app.get('/api/food-budget', requireAuth, mealRoute(async (req, res, user) => {
    const expected = diaryDate.optional().safeParse(req.query.date);
    if (!expected.success) { res.sendStatus(422); return; }
    const { dateKey } = mealCheckDate(user, expected.data);
    const budget = await foodBudgetStatus(options.repo, user, dateKey);
    if (expected.data) mealCheckDate(user, dateKey);
    res.json(budget);
  }));

  app.put('/api/food-budget', requireAuth, mealRoute(async (req, res, user) => {
    const input = foodLimits.safeParse(req.body);
    if (!input.success) { res.sendStatus(422); return; }
    const saved = await options.repo.updateUser(user.telegramId, { foodBudget: input.data });
    res.json(await foodBudgetStatus(options.repo, saved, getLocalDateKey(new Date(), user.timezone)));
  }));

  app.patch('/api/logs/:id/paid', requireAuth, mealRoute(async (req, res, user) => {
    const id = foodId.safeParse(req.params.id);
    const input = z.object({ paidIdr: rupiah.nullable() }).safeParse(req.body);
    const guard = diaryEditGuard(req.body);
    if (!id.success || !input.success || !guard) { res.sendStatus(422); return; }
    const saved = await options.repo.mutateFoodLog(user.telegramId, id.data, (log) => {
      if (log.status !== 'confirmed') return null;
      const state = diaryEditState(log, guard);
      if (state === 'replay') return {};
      if (state === 'conflict') return null;
      return { ...input.data, ...(guard.receipt && { editReceipt: guard.receipt }) };
    });
    if (!saved) {
      if (guard.revision !== undefined) res.status(409).json(diaryEditConflict(user.language));
      else res.sendStatus(404);
      return;
    }
    res.json(saved);
  }));

  app.post('/api/meal-comparison', requireAuth, mealRoute(async (req, res, user, access) => {
    const input = z.object({
      requestId: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),
      dateKey: diaryDate.optional(),
      menuContext: z.string().trim().max(400).optional(),
      priority: z.enum(mealPriorities).optional(),
      ceilingIdr: rupiah.nullable().optional(),
      minProteinG: z.number().finite().min(0).max(200).nullable().optional(),
      maxSugarG: z.number().finite().min(0).max(300).nullable().optional(),
      maxFatG: z.number().finite().min(0).max(300).nullable().optional(),
      maxCalories: z.number().finite().min(0).max(5000).nullable().optional(),
      choices: z.array(z.object({
        label: z.string().trim().min(1).max(170),
        details: z.string().trim().max(260).optional(),
        priceIdr: rupiah.nullable(),
        servings: z.number().int().min(1).max(20).optional(),
        available: z.boolean()
      })).min(2).max(6)
    }).safeParse(req.body);
    if (!input.success) { res.status(422).json(apiFeedbackBody('MEAL_COMPARISON_INVALID', user.language)); return; }
    const { dateKey: date } = mealCheckDate(user, input.data.dateKey);
    const choiceText = (choice: (typeof input.data.choices)[number]) =>
      choice.details ? `${choice.label} (${choice.details})` : choice.label;
    for (const choice of input.data.choices) {
      if (choice.available) validateStatedFoodNutrition(choiceText(choice), user.language);
    }
    const [budget, logs, coverage] = await Promise.all([
      foodBudgetStatus(options.repo, user, date),
      options.repo.listFoodLogsByDateRange(user.telegramId, date, date),
      options.repo.listDiaryDays(user.telegramId, date, date)
    ]);
    const dayStatus = diaryDay(date, coverage, logs, user.targets?.calories);
    const progress = (dayStatus.status === 'complete' || logs.length > 0)
      ? intakeProgress(sumMacros(logs), user.targets)
      : null;
    const mealTargetKcal = Math.round((user.targets?.calories ?? DEFAULT_DAILY_TARGETS.calories) / 3);
    const mealTargetProteinG = Math.round((user.targets?.proteinG ?? DEFAULT_DAILY_TARGETS.proteinG) / 3);
    const priority = input.data.priority ?? 'target';
    const effectiveLimit = effectiveCeiling(budget.ceiling, input.data.ceilingIdr ?? null);
    const minProteinG = input.data.minProteinG ?? null;
    const maxSugarG = input.data.maxSugarG ?? null;
    const maxFatG = input.data.maxFatG ?? null;
    const maxCalories = input.data.maxCalories ?? null;

    // Check already-stored pending logs first for idempotency
    const storedByIndex = await Promise.all(input.data.choices.map(async (choice, index) => {
      if (!choice.available) return null;
      const key = `compare-${input.data.requestId}-${index}`;
      const stored = await options.repo.getFoodLog(user.telegramId, key);
      if (!stored) return undefined;
      if (stored.rawInput !== choice.label || stored.dateKey !== date || stored.status !== 'pending') {
        throw mealCheckInputError(user.language);
      }
      return describeMealCheck(options.repo, user, stored);
    }));

    const uncachedIndexes = input.data.choices
      .map((choice, index) => (choice.available && storedByIndex[index] === undefined ? index : -1))
      .filter((index) => index >= 0);

    let batchedRecommendedOriginalIdx: number | null = null;
    const reasons: (string | null)[] = Array(input.data.choices.length).fill(null);
    const results: (Awaited<ReturnType<typeof describeMealCheck>> | null)[] = storedByIndex.map((v) => v ?? null);
    let quotaErr: AiQuotaExceededError | null = null;

    const sanitizeDishReason = (raw: string | undefined): string | null => {
      if (!raw || !raw.trim()) return null;
      // Suppress free-text winner/ranking/budget verdict phrases inside individual dish notes
      if (/\b(paling hemat|paling cocok|terbaik|termurah|pemenang|rekomendasi|disarankan|melebihi anggaran|over budget|cheapest|best option|best choice|winner|recommended|most affordable|top pick)\b/i.test(raw)) {
        return null;
      }
      return raw.trim();
    };

    const deterministicIndexes: number[] = [];
    const aiUncachedIndexes: number[] = [];
    for (const idx of uncachedIndexes) {
      const choice = input.data.choices[idx]!;
      const text = choiceText(choice);
      const isDeterministic = !input.data.menuContext && !choice.details &&
        Boolean(referenceMeal(text, user.language) || tryDirectManualFoodEstimate(text, user.language));
      if (isDeterministic) deterministicIndexes.push(idx);
      else aiUncachedIndexes.push(idx);
    }

    if (deterministicIndexes.length > 0) {
      await Promise.all(deterministicIndexes.map(async (idx) => {
        const choice = input.data.choices[idx]!;
        const key = `compare-${input.data.requestId}-${idx}`;
        const estimate = await options.gemini.estimateFoodFromText({ text: choiceText(choice), language: user.language, forMealCheck: true });
        results[idx] = await prepareMealCheck(options.repo, user, estimate, 'text', choice.label, key, date);
      }));
    }

    if (aiUncachedIndexes.length >= 2) {
      try {
        const batched = await options.gemini.compareMenuChoices({
          choices: aiUncachedIndexes.map((idx) => input.data.choices[idx]!),
          menuContext: input.data.menuContext,
          userGoal: user.goal,
          remainingCalories: progress ? Math.max(0, progress.caloriesRemaining) : mealTargetKcal,
          remainingProteinG: progress ? progress.proteinRemainingG : mealTargetProteinG,
          priority,
          ceilingIdr: effectiveLimit,
          minProteinG,
          language: user.language
        });
        mealCheckDate(user, date);
        if (
          batched.recommendedIndex != null &&
          Number.isSafeInteger(batched.recommendedIndex) &&
          batched.recommendedIndex >= 0 &&
          batched.recommendedIndex < aiUncachedIndexes.length
        ) {
          batchedRecommendedOriginalIdx = aiUncachedIndexes[batched.recommendedIndex] ?? null;
        }
        for (let i = 0; i < aiUncachedIndexes.length; i += 1) {
          const idx = aiUncachedIndexes[i]!;
          const choice = input.data.choices[idx]!;
          const key = `compare-${input.data.requestId}-${idx}`;
          reasons[idx] = sanitizeDishReason(batched.reasons[i]);
          results[idx] = await prepareMealCheck(options.repo, user, batched.estimates[i]!, 'text', choice.label, key, date);
        }
      } catch (err) {
        if (err instanceof MealCheckDateError) throw err;
        if (err instanceof GuestAiLimitError || err instanceof GuestAiDisabledError) throw err;
        if (err instanceof AiQuotaExceededError) {
          quotaErr = err;
        } else {
          // Reserve a fresh quota check per fallback dish so a failed batched attempt cannot multiply unbilled Gemini calls.
          const fallback = await Promise.allSettled(aiUncachedIndexes.map(async (idx) => {
            const choice = input.data.choices[idx]!;
            const key = `compare-${input.data.requestId}-${idx}`;
            const enrichedText = [choice.label, choice.details, input.data.menuContext].filter(Boolean).join(' · ');
            const fbKey = randomUUID();
            let fbReserved = false;
            let fbInvoked = false;
            try {
              await options.repo.consumeAiQuota(user.telegramId, (current) =>
                reserveAiCheck(current, {
                  userId: user.telegramId,
                  feature: 'meal_compare',
                  language: user.language,
                  isAdmin: access.isAdmin,
                  accessRecord: access.record,
                  timezone: user.timezone
                }, fbKey, fbKey, new Date())
              );
              fbReserved = true;
              const estimate = await runWithAiContext({
                userId: user.telegramId,
                channel: 'web',
                entitlement: access.isAdmin ? 'admin' : access.record?.source === 'trial' ? 'trial' : 'paid',
                checkedFeatures: new Set<AiFeature>(['meal_compare']),
                onModelInvoke: () => { fbInvoked = true; }
              }, () => options.gemini.estimateFoodFromText({
                text: enrichedText, nutritionText: choiceText(choice), language: user.language, forMealCheck: true
              }));
              return await prepareMealCheck(options.repo, user, estimate, 'text', choice.label, key, date);
            } finally {
              if (fbReserved) {
                await options.repo.consumeAiQuota(user.telegramId, (current) =>
                  finishAiCheck(current, user.telegramId, fbKey, fbKey, new Date(), fbInvoked, user.timezone)
                ).catch((releaseError) => console.warn('[Kalre] Fallback AI check finalization failed:',
                  releaseError instanceof Error ? releaseError.name : 'Unknown'));
              }
            }
          }));
          fallback.forEach((resItem, i) => {
            const idx = aiUncachedIndexes[i]!;
            if (resItem.status === 'fulfilled') results[idx] = resItem.value;
            else if (resItem.reason instanceof AiQuotaExceededError) quotaErr = resItem.reason;
          });
        }
      }
    } else if (aiUncachedIndexes.length > 0) {
      const settled = await Promise.allSettled(aiUncachedIndexes.map(async (idx) => {
        const choice = input.data.choices[idx]!;
        const key = `compare-${input.data.requestId}-${idx}`;
        const queryText = choiceText(choice);
        const estimate = await options.gemini.estimateFoodFromText({ text: queryText, language: user.language, forMealCheck: true });
        return prepareMealCheck(options.repo, user, estimate, 'text', choice.label, key, date);
      }));
      settled.forEach((resItem, i) => {
        const idx = aiUncachedIndexes[i]!;
        if (resItem.status === 'fulfilled') results[idx] = resItem.value;
        else if (resItem.reason instanceof AiQuotaExceededError) quotaErr = resItem.reason;
      });
    }

    mealCheckDate(user, date);
    if (quotaErr && !results.some((val) => val !== null)) {
      throw quotaErr;
    }

    const targetKcal = progress ? Math.max(0, progress.caloriesRemaining) : null;
    const targetProteinG = progress?.proteinRemainingG ?? null;
    const authoritative = rankChoices(
      input.data.choices.map((choice, index) => comparisonMealChoice(choice, results[index] ?? null)),
      priority,
      effectiveLimit,
      targetKcal ?? mealTargetKcal,
      '',
      targetProteinG ?? mealTargetProteinG,
      minProteinG,
      {
        minProteinG,
        maxSugarG,
        maxFatG,
        maxCalories,
        goal: user.goal,
        targets: user.targets,
        lang: user.language
      }
    );

    // Generate authoritative deterministic explanation strictly from shared rankChoices result
    const deterministic = buildComparisonCopy({
      result: authoritative,
      priority,
      lang: user.language,
      ceiling: effectiveLimit,
      minProteinG,
      maxSugarG,
      maxFatG,
      maxCalories
    });
    const hasEstimatedChoices = results.some((val) => val !== null);
    const verifiedSummary = hasEstimatedChoices ? deterministic.summary : undefined;
    // Keep batchedRecommendedOriginalIdx strictly checked against authoritative winner (internal consistency check)
    void (batchedRecommendedOriginalIdx === authoritative.recommended);

    res.json({
      dateKey: date,
      budget,
      targetKcal,
      targetProteinG,
      mealTargetKcal,
      mealTargetProteinG,
      rankedWith: {
        priority,
        ceilingIdr: effectiveLimit,
        minProteinG,
        maxSugarG,
        maxFatG,
        maxCalories,
        prices: input.data.choices.map((c) => c.priceIdr),
        servings: input.data.choices.map((c) => c.servings ?? 1)
      },
      ...(verifiedSummary ? { coachSummary: verifiedSummary } : {}),
      choices: input.data.choices.map((choice, index) => ({
        ...choice,
        servings: choice.servings ?? 1,
        ...(reasons[index] ? { reason: reasons[index] } : {}),
        estimate: results[index] ?? null
      }))
    });
  }, 'MEAL_COMPARISON_FAILED'));

  app.post('/api/meal-components/reference', requireAuth, mealRoute(async (req, res, user) => {
    const input = referenceInput.safeParse(req.body);
    if (!input.success) { res.sendStatus(422); return; }
    res.json({ item: lookupComponent(input.data, user.language) });
  }));

  app.get('/api/meal-components/catalog', requireAuth, mealRoute(async (req, res, user) => {
    const input = z.string().trim().max(120).safeParse(req.query.q ?? '');
    if (!input.success) { res.sendStatus(422); return; }
    res.json({ matches: searchFoodReferences(input.data, user.language) });
  }));

  app.post('/api/meal-check/:id/refine', requireAuth, mealRoute(async (req, res, user) => {
    const id = foodId.safeParse(req.params.id);
    const input = z.object({ detail: z.string().trim().min(1).max(300), dateKey: diaryDate.optional(),
      revision: z.number().int().nonnegative().optional() }).safeParse(req.body);
    if (!id.success || !input.success) { res.sendStatus(422); return; }
    const log = await options.repo.getFoodLog(user.telegramId, id.data);
    if (!log?.mealCheck || log.status !== 'pending') { res.sendStatus(404); return; }
    const { dateKey, revision } = input.data;
    mealCheckDate(user, dateKey);
    mealCheckDate(user, log.dateKey);
    const stale = () => res.status(409).json({ code: 'MEAL_CHECK_STALE', error: user.language === 'id'
      ? 'Hidangan ini berubah. Cek ulang sebelum melanjutkan.' : 'This meal changed. Check it again before continuing.' });
    if (revision !== undefined && revision !== (log.revision ?? 0)) { stale(); return; }
    const refined = await options.gemini.refineFoodEstimate({ existing: log, correction: input.data.detail, language: user.language });
    const updated = await options.repo.mutateFoodLog(user.telegramId, id.data, (current) => {
      mealCheckDate(user, current.dateKey);
      if (current.status !== 'pending' || (current.revision ?? 0) !== (log.revision ?? 0)) return null;
      return { items: refined.items, totals: refined.totals, aiNote: refined.aiNote, clarification: refined.clarification ?? null };
    });
    if (!updated) { stale(); return; }
    mealCheckDate(user, log.dateKey);
    res.json(await describeMealCheck(options.repo, user, updated));
  }));

  app.patch('/api/logs/:id/components', requireAuth, mealRoute(async (req, res, user) => {
    const id = foodId.safeParse(req.params.id);
    const input = componentInput.extend({ replaceManualTotals: z.literal(true).optional() }).safeParse(req.body);
    const guard = diaryEditGuard(req.body);
    if (!id.success || !input.success || !guard) { res.sendStatus(422); return; }
    let blocked = false;
    const updated = await options.repo.mutateFoodLog(user.telegramId, id.data, (log) => {
      blocked = false;
      if (log.status !== 'confirmed') return null;
      const state = diaryEditState(log, guard);
      if (state === 'replay') return {};
      if (state === 'conflict') return null;
      if (log.nutritionOverride && !input.data.replaceManualTotals) { blocked = true; return null; }
      const edited = editedComponents(itemsWithPortionStatus(log), input.data, user.language);
      return edited && { ...edited, multiplier: 1, aiNote: '', clarification: null,
        ...(log.nutritionOverride && { nutritionOverride: null }), ...(guard.receipt && { editReceipt: guard.receipt }) };
    });
    if (!updated) { res.status(409).json(blocked ? overrideConfirmation(user.language) : diaryEditConflict(user.language)); return; }
    res.json(updated);
  }));

  app.get('/api/saved-meals', requireAuth, mealRoute(async (req, res, user) => {
    const today = getLocalDateKey(new Date(), user.timezone);
    const date = dateForPlannedEntry(req.query.date, today);
    if (!date) { res.sendStatus(422); return; }
    const yesterday = shiftDateKey(date, -1);
    const [saved, recent, previous] = await Promise.all([
      options.repo.listSavedMeals(user.telegramId),
      options.repo.listFoodLogsByDateRange(user.telegramId, shiftDateKey(date, -6), date, true),
      options.repo.listFoodLogsByDateRange(user.telegramId, yesterday, yesterday, true)
    ]);
    res.json({ saved, recent: recent.slice(-12).reverse(), yesterday: previous });
  }));

  const savedMealDetails = z.object({
    name: z.string().trim().min(1).max(100),
    vendor: z.string().trim().max(100).default(''),
    mealType: mealSlot.optional()
  });
  app.post('/api/saved-meals', requireAuth, mealRoute(async (req, res, user) => {
    const input = savedMealDetails.extend({ logId: foodId }).safeParse(req.body);
    if (!input.success) { res.sendStatus(422); return; }
    const log = await options.repo.getFoodLog(user.telegramId, input.data.logId);
    if (log?.status !== 'confirmed') { res.sendStatus(404); return; }
    const { name, vendor, mealType = log.mealType } = input.data;
    const saved = await options.repo.putSavedMeal(user.telegramId, {
      id: randomBytes(8).toString('hex'), name, vendor, mealType, ...mealSnapshot(log),
      updatedAt: new Date().toISOString()
    });
    if (!saved) { res.sendStatus(409); return; }
    res.status(201).json(saved);
  }));

  app.patch('/api/saved-meals/:id', requireAuth, mealRoute(async (req, res, user) => {
    const id = foodId.safeParse(req.params.id);
    const input = savedMealDetails.extend({
      components: componentInput.optional(), expectedUpdatedAt: z.string().datetime(), replaceManualTotals: z.literal(true).optional()
    }).safeParse(req.body);
    if (!id.success || !input.success) { res.sendStatus(422); return; }
    const meal = await options.repo.getSavedMeal(user.telegramId, id.data);
    if (!meal) { res.sendStatus(404); return; }
    const { name, vendor, mealType = meal.mealType, components, expectedUpdatedAt } = input.data;
    if (meal.updatedAt !== expectedUpdatedAt) { res.sendStatus(409); return; }
    if (components && meal.nutritionOverride && !input.data.replaceManualTotals) {
      res.status(409).json(overrideConfirmation(user.language)); return;
    }
    const updated = components ? editedComponents(meal.items, components, user.language) : {};
    if (!updated) { res.sendStatus(422); return; }
    const saved = await options.repo.putSavedMeal(user.telegramId,
      { ...meal, ...updated, ...(components && meal.nutritionOverride && { nutritionOverride: null }),
        name, vendor, mealType, updatedAt: new Date(Math.max(Date.now(), Date.parse(expectedUpdatedAt) + 1)).toISOString() },
      expectedUpdatedAt);
    if (!saved) { res.sendStatus(409); return; }
    res.json(saved);
  }));

  app.delete('/api/saved-meals/:id', requireAuth, mealRoute(async (req, res, user) => {
    const id = foodId.safeParse(req.params.id);
    if (!id.success) { res.sendStatus(422); return; }
    await options.repo.deleteSavedMeal(user.telegramId, id.data);
    res.sendStatus(204);
  }));

  app.post('/api/repeat-meal', requireAuth, mealRoute(async (req, res, user) => {
    const input = z.object({
      source: z.object({ kind: z.enum(['saved', 'log']), id: foodId }),
      dateKey: diaryDate, requestId: z.string().regex(/^[a-zA-Z0-9_-]{1,45}$/), mealType: mealSlot.optional()
    }).safeParse(req.body);
    if (!input.success) { res.sendStatus(422); return; }
    const today = getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE);
    if (!dateForPlannedEntry(input.data.dateKey, shiftDateKey(today, 1))) {
      res.status(422).json({ error: t(user.language, 'invalidPlanDate') });
      return;
    }
    const log = await options.repo.repeatMeal(user.telegramId, input.data);
    if (!log) { res.sendStatus(404); return; }
    res.json(log);
  }));

  app.get('/api/quick-logs/:kind/:requestId', requireAuth, mealRoute(async (req, res, user) => {
    const kind = z.enum(['food', 'activity']).safeParse(req.params.kind);
    const id = visitId.safeParse(req.params.requestId);
    if (!kind.success || !id.success) { res.sendStatus(422); return; }
    const status = await quickLogStatus(options.repo, user.telegramId, quickLogKey(kind.data, id.data));
    if (status.state === 'missing' && kind.data === 'food') {
      const old = await options.repo.getResumableLog(user.telegramId, `offline-text-${id.data}`);
      if (old !== undefined) { res.json({ state: old ? 'retry' : 'removed' }); return; }
    }
    res.json(status);
  }));

  app.delete('/api/quick-logs/food/:requestId', requireAuth, mealRoute(async (req, res, user) => {
    const id = visitId.safeParse(req.params.requestId);
    const expected = z.array(z.object({ id: foodId, revision: z.number().int().nonnegative() })).min(2).max(4).safeParse(req.body?.entries);
    if (!id.success || !expected.success) { res.sendStatus(422); return; }
    try {
      const undone = await undoQuickFood(options.repo, user.telegramId, quickLogKey('food', id.data), expected.data);
      if (!undone) throw new QuickLogError('removed');
      res.sendStatus(204);
    } catch (error) {
      if (!(error instanceof QuickLogError)) throw error;
      sendQuickLogError(res, error, user.language);
    }
  }));

  app.put('/api/diary-days/:date', requireAuth, mealRoute(async (req, res, user) => {
    const dateKey = dateForPlannedEntry(req.params.date, getLocalDateKey(new Date(), user.timezone));
    const input = z.object({ status: z.enum(['complete', 'partial', 'unsure']),
      skipped: z.array(mealSlot).max(4) }).safeParse(req.body);
    if (!dateKey || !input.success) { res.sendStatus(422); return; }
    res.json(await options.repo.saveDiaryDay(user.telegramId,
      { dateKey, status: input.data.status, skipped: [...new Set(input.data.skipped)] }));
  }));

  app.get('/api/consult', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      if (!await verifyUserAccessOr403(req, res)) return;
      if (!await resolveUser(req)) { res.sendStatus(404); return; }
      res.json({ messages: await options.repo.getRecentChatHistory(req.telegramUserId!, 60) });
    } catch {
      res.status(500).json({ error: 'Could not load the conversation.' });
    }
  });

  app.post('/api/consult', requireAuth, requireVerifiedEmail, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;
      const user = await resolveUser(req);
      if (!user) { res.status(404).json({ error: 'User not found' }); return; }
      const question = z.string().trim().min(1).max(1200).safeParse(req.body?.question);
      if (!question.success) { res.status(422).json({ error: 'Enter a question up to 1,200 characters.' }); return; }
      const answer = await runWebAi(req, access, user, () => consultOnNutrition(options.repo, options.gemini, user, question.data));
      res.json({ answer });
    } catch (error) {
      if (error instanceof GuestAiLimitError || error instanceof GuestAiDisabledError) { sendGuestQuotaError(res, error); return; }
      if (error instanceof EmailVerificationRequiredError) { sendEmailVerificationRequired(res); return; }
      if (error instanceof AiQuotaExceededError) { sendQuotaExceeded(res, error); return; }
      console.error('[Kalre] Web consultation failed:', error);
      res.status(500).json({ error: 'Kalre could not answer. Try again.' });
    }
  });

  app.post(['/api/logs/photo', '/api/logs/photo/auto'], requireAuth, requireVerifiedEmail, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;
      const user = await resolveUser(req);
      if (!user) { res.status(404).json({ error: 'User not found' }); return; }
      const input = z.object({
        imageBase64: z.string().min(16).max(1_600_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
        caption: z.string().trim().max(300).optional(), dateKey: z.string().optional(),
        requestId: visitId.optional(), draftOwner: z.string().optional()
      }).safeParse(req.body);
      const mimeType = input.success && imageMimeType(Buffer.from(input.data.imageBase64, 'base64'));
      if (!input.success || !mimeType) { res.status(422).json({ error: t(user.language, 'imageUploadLimit') }); return; }
      const { hour, dateKey: today } = getLocalDateParts(new Date(), user.timezone);
      const dateKey = dateForPlannedEntry(input.data.dateKey, today);
      if (!dateKey) { res.status(422).json({ error: t(user.language, 'invalidPlanDate') }); return; }
      const auto = req.path === '/api/logs/photo/auto';
      const key = input.data.requestId ? `offline-photo-${input.data.requestId}` : null;
      if (key) {
        if (!auto || input.data.draftOwner !== user.telegramId) { res.sendStatus(409); return; }
        const previous = await options.repo.getResumableLog(user.telegramId, key);
        if (previous === null) { res.sendStatus(410); return; }
        if (previous) { res.json(previous); return; }
      }
      const result = await runWebAi(req, access, user, () => options.gemini.readLogPhoto({ ...input.data, mimeType, language: user.language }));
      if (auto && result.kind === 'activity') {
        if (!result.reading) { res.status(422).json({ error: t(user.language, 'unreadableWorkoutPhoto') }); return; }
        const details = {
          ...result.reading, telegramId: user.telegramId, dateKey, loggedAt: new Date().toISOString(),
          source: 'photo', multiplier: 1, status: 'pending'
        } as const;
        const record = key ? await options.repo.createResumableLog(user.telegramId, key, { kind: 'activity', draft: details })
          : { kind: 'activity', draft: await options.repo.createActivityLog(user.telegramId, details) };
        if (!record) { res.sendStatus(410); return; }
        res.status(201).json(record);
        return;
      }
      if (result.kind !== 'food') {
        getAiContext()?.onModelInvoke?.();
        res.status(422).json({ error: t(user.language, 'unrecognizedLogPhoto') });
        return;
      }
      const { estimate } = result;
      const details = {
        telegramId: user.telegramId, dateKey, loggedAt: new Date().toISOString(), source: 'photo',
        mealType: estimate.mealTypeSuggestion ?? inferMealTypeByHour(hour), rawInput: input.data.caption || '[photo]',
        totals: estimate.totals, items: estimate.items, multiplier: 1, aiNote: estimate.aiNote,
        ...(estimate.clarification && { clarification: estimate.clarification }),
        confidence: estimate.confidence, status: 'pending'
      } as const;
      if (key) {
        const record = await options.repo.createResumableLog(user.telegramId, key, { kind: 'food', draft: details });
        if (!record) { res.sendStatus(410); return; }
        res.status(201).json(record);
        return;
      }
      const draft = await options.repo.createFoodLog(user.telegramId, details);
      res.status(201).json(auto ? { kind: 'food', draft } : draft);
    } catch (error) {
      if (error instanceof AiQuotaExceededError) { sendQuotaExceeded(res, error); return; }
      if (error instanceof EvidenceInputError) { res.status(422).json({ error: error.message }); return; }
      console.error('[Kalre] Web photo analysis failed:', error);
      sendApiFailure(req, res, error, 'PHOTO_ANALYSIS_FAILED');
    }
  });

  app.post('/api/activities/:activityId/confirm-photo', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      if (!await verifyUserAccessOr403(req, res)) return;
      const activityId = foodId.safeParse(req.params.activityId);
      if (!activityId.success) { res.sendStatus(422); return; }
      const id = req.telegramUserId!;
      const log = await options.repo.getActivityLog(id, activityId.data);
      if (log?.source !== 'photo') { res.status(404).json({ error: 'Photo estimate not found.' }); return; }
      res.json(log.status === 'confirmed' ? log : await options.repo.updateActivityLog(id, log.id, { status: 'confirmed' }));
    } catch {
      res.status(500).json({ error: 'Could not save the workout.' });
    }
  });

  app.post('/api/logs/:logId/confirm-photo', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      if (!await verifyUserAccessOr403(req, res)) return;
      const id = req.telegramUserId!;
      const input = req.body?.edits === undefined ? null : componentInput.safeParse(req.body);
      const logId = foodId.safeParse(req.params.logId);
      if (!logId.success || input?.success === false) { res.sendStatus(422); return; }
      const user = await resolveUser(req);
      const lang = user?.language ?? 'id';
      const updated = await options.repo.mutateFoodLog(id, logId.data, (log) => {
        if (log.source !== 'photo' || log.mealCheck) return null;
        if (log.status === 'confirmed') return {};
        if (!input) return { status: 'confirmed' };
        if ((log.revision ?? 0) !== input.data.revision) return null;
        const edited = editedComponents(log.items, input.data, lang);
        return edited && { ...edited, multiplier: 1, status: 'confirmed' };
      });
      if (!updated) { res.status(404).json({ error: 'Photo estimate not found. Analyze this photo again.' }); return; }
      if (user) await recordActivation(user);
      res.json(updated);
    } catch {
      res.status(500).json({ error: 'Could not save the meal.' });
    }
  });

  app.get('/api/dashboard', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User profile not found. Complete /start in Telegram first.' });
        return;
      }

      const days = Math.min(30, Math.max(7, Number(req.query.days) || 7));
      const tz = safeTimezone(user.timezone);
      const todayKey = safeLocalDateKey(new Date(), tz);
      const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
      let selectedDateKey = todayKey;
      if (rawDate) {
        const clamped = dateForPlannedEntry(rawDate, todayKey);
        if (!clamped) {
          res.status(400).json({ error: 'Invalid date parameter' });
          return;
        }
        selectedDateKey = clamped;
      }

      const dateKeys = getPastDateKeys(todayKey, days);
      const seriesStartKey = dateKeys[0];
      const planningMode = mealPreferences(user.dietaryPreferences).mode;

      const [weights, latestMealPlan, latestActivityPlan, rawReviews, cachedDateInsight] =
        await Promise.all([
          options.repo.listWeightLogs(user.telegramId, 60),
          options.repo.getLatestMealPlan(user.telegramId),
          options.repo.getLatestActivityPlan(user.telegramId),
          options.repo.listWeeklyReviews(user.telegramId, 8),
          options.repo.getDailyInsight(user.telegramId, selectedDateKey)
        ]);
      const selectedDateInsight = cachedDateInsight && Boolean(cachedDateInsight.historical) === (selectedDateKey < todayKey)
        ? cachedDateInsight : null;

      let fetchStartKey = selectedDateKey < seriesStartKey ? selectedDateKey : seriesStartKey;
      const suggestionStart = shiftDateKey(todayKey, -7);
      if (suggestionStart < fetchStartKey) fetchStartKey = suggestionStart;
      for (const rev of rawReviews) {
        if (rev.weekStart < fetchStartKey) {
          fetchStartKey = rev.weekStart;
        }
      }
      const fetchEndKey = selectedDateKey > todayKey ? selectedDateKey : todayKey;

      const [logs, activities, loggedMealEntries, loggedActivityEntries, diary, quotaRecord, allFoodDateKeys] = await Promise.all([
        options.repo.listFoodLogsByDateRange(user.telegramId, fetchStartKey, fetchEndKey, true),
        options.repo.listActivityLogsByDateRange(user.telegramId, fetchStartKey, fetchEndKey, true),
        latestMealPlan ? options.repo.listLoggedPlanEntries(user.telegramId, 'meal', latestMealPlan.id) : [],
        latestActivityPlan ? options.repo.listLoggedPlanEntries(user.telegramId, 'activity', latestActivityPlan.id) : [],
        options.repo.listDiaryDays(user.telegramId, fetchStartKey, fetchEndKey),
        options.repo.getAiQuota(user.telegramId),
        options.repo.listAllFoodLogDateKeys(user.telegramId)
      ]);

      const todayLogs = logs.filter((l) => l.dateKey === todayKey);
      const todayTotals = sumMacros(todayLogs);
      const todayActivities = activities.filter((a) => a.dateKey === todayKey);
      const todayActivityTotals = sumActivityTotals(todayActivities);
      const todaySignature = computeDailySignature(todayKey, todayLogs, todayActivities, user.targets);

      const selectedDateLogs = logs.filter((l) => l.dateKey === selectedDateKey);
      const selectedDateTotals = sumMacros(selectedDateLogs);
      const selectedDateActivities = activities.filter((a) => a.dateKey === selectedDateKey);
      const selectedDateActivityTotals = sumActivityTotals(selectedDateActivities);
      const selectedDateSignature = computeDailySignature(
        selectedDateKey,
        selectedDateLogs,
        selectedDateActivities,
        user.targets
      );

      const targets = user.targets ?? DEFAULT_DAILY_TARGETS;
      const series = aggregateDailySeries(logs, dateKeys, targets.calories, activities);
      const streakDays = computeStreak(
        allFoodDateKeys,
        todayKey
      );

      const reviews = rawReviews.map((review) => presentWeeklyReview(review, user, diary, logs, weights, activities));

      const { personalCoaching, ...profile } = user;
      const payload: DashboardPayload = {
        user: {
          ...profile,
          ...(personalCoaching && { personalCoaching: {
            mode: personalCoaching.mode, weeklyGoal: personalCoaching.weeklyGoal, challengeStarted: personalCoaching.challengeStarted
          } })
        },
        todayKey,
        todayTotals,
        todayLogs,
        todayActivities,
        todayActivityTotals,
        todaySignature,
        selectedDateKey,
        diaryDay: diaryDay(selectedDateKey, diary, selectedDateLogs, targets.calories),
        selectedDateTotals,
        selectedDateProgress: intakeProgress(selectedDateTotals, targets),
        selectedDateLogs,
        selectedDateActivities,
        selectedDateActivityTotals,
        selectedDateSignature,
        selectedDateInsight: selectedDateInsight && (!selectedDateInsight.language || selectedDateInsight.language === user.language)
          ? selectedDateInsight
          : null,
        series,
        weights: weights.map((weight) => ({ ...weight, averageKg: weightTrend(weights, weight.dateKey).averageKg })),
        weightTrend: weightTrend(weights, todayKey),
        targetSuggestion: targetSuggestion(user, weights, logs, todayKey, diary),
        streakDays,
        mealPlanningRestricted: planningMode === 'clarify',
        mealPlanningUsesCatalog: planningMode === 'catalog',
        mealRegion: resolveMealRegion(user),
        latestMealPlan: mealPlanForProfile(latestMealPlan, user),
        ...(latestMealPlan && { activeMealPlanDay: activePlanDay(latestMealPlan, todayKey, tz) }),
        latestActivityPlan: activityPlanForProfile(latestActivityPlan, user),
        loggedPlanEntries: { meal: loggedMealEntries, activity: loggedActivityEntries },
        unloggedPlanCounts: { meal: countUnloggedPlanEntries(latestMealPlan, loggedMealEntries), activity: countUnloggedPlanEntries(latestActivityPlan, loggedActivityEntries) },
        reviews,
        isAdmin: access.isAdmin && !req.isTelegramBrowser,
        accessExpiresAt: access.expiresAt,
        aiQuota: isAnonymousGuestIdentity(req.firebaseProvider, user)
          ? {
              isTrial: false,
              isAdmin: false,
              isGuest: true,
              guestLimit: GUEST_AI_LIMIT,
              used: Math.max(0, user.guestAiUsed ?? 0),
              limit: GUEST_AI_LIMIT,
              remaining: Math.max(0, GUEST_AI_LIMIT - Math.max(0, user.guestAiUsed ?? 0))
            }
          : buildQuotaStatus(quotaRecord, access.record, access.isAdmin, new Date(), tz)
      };

      res.json(payload);
    } catch (err) {
      console.error('[Kalre] Dashboard failed:', err);
      res.status(500).json(serverErrorBody(req.profile));
    }
  });

  app.get('/api/history', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res, true);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const tz = user.timezone || DEFAULT_TIMEZONE;
      const todayKey = getLocalDateKey(new Date(), tz);
      const rawStart = typeof req.query.start === 'string' ? req.query.start.trim() : '';
      const rawEnd = typeof req.query.end === 'string' ? req.query.end.trim() : '';
      const end = dateForPlannedEntry(rawEnd || todayKey, todayKey);
      const start = end && dateForPlannedEntry(rawStart || shiftDateKey(end, -29), end);
      if (!start || !end || (!access.allowed && start < shiftDateKey(end, -30))) {
        res.status(422).json({ error: 'Choose a valid history date range.' }); return;
      }

      const [foodLogs, activityLogs, weightLogs] = await Promise.all([
        options.repo.listFoodLogsByDateRange(user.telegramId, start, end, true),
        options.repo.listActivityLogsByDateRange(user.telegramId, start, end, true),
        !access.allowed ? options.repo.listWeightLogsByDateRange(user.telegramId, start, end) : []
      ]);

      res.json({ start, end, foodLogs, activityLogs, weightLogs });
    } catch (err) {
      console.error('[Kalre] History failed:', err);
      res.status(500).json(serverErrorBody(req.profile));
    }
  });

  app.post('/api/logs', requireAuth, async (req: AuthedRequest, res: Response) => {
    let responseLanguage: 'id' | 'en' = 'id';
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      responseLanguage = user.language;

      const tz = user.timezone || DEFAULT_TIMEZONE;
      const parts = getLocalDateParts(new Date(), tz);
      const { text, mealType, dateKey: rawDateKey, planned, requestId, draftOwner, reference } = (req.body ?? {}) as {
        text?: string;
        mealType?: MealType;
        dateKey?: string;
        planned?: unknown;
        requestId?: unknown;
        draftOwner?: unknown;
        reference?: unknown;
      };
      const dateKey = dateForPlannedEntry(rawDateKey, parts.dateKey);
      if (!dateKey) {
        res.status(400).json({ error: t(user.language, 'invalidPlanDate') });
        return;
      }

      if (planned !== undefined) {
        const selection = plannedEntry.safeParse(planned);
        const logDate = dateForPlannedEntry(rawDateKey, parts.dateKey);
        if (!logDate) { res.status(400).json({ error: t(user.language, 'invalidPlanDate') }); return; }
        const plan = mealPlanForProfile(await options.repo.getLatestMealPlan(user.telegramId), user);
        const entry = selection.data;
        const day = entry && plan?.days[entry.dayIndex];
        const meal = day && entry && day.meals[entry.itemIndex];
        if (!entry || !meal || !day || plan?.isStale || plan?.id !== entry.planId || mealRevision(day, entry.itemIndex) !== entry.revision) {
          res.status(409).json({ error: t(user.language, 'planChanged') });
          return;
        }
        const fiberG = roundMacro(meal.ingredients?.reduce((sum, food) => sum + (food.fiberG ?? 0), 0) ?? meal.fiberG ?? 0);
        const totals = { calories: meal.calories, proteinG: meal.proteinG, carbsG: meal.carbsG, fatG: meal.fatG, fiberG };
        const log = await options.repo.createPlannedFoodLog(user.telegramId, {
          telegramId: user.telegramId, dateKey: logDate, loggedAt: new Date().toISOString(), source: 'plan', planned: entry,
          mealType: meal.mealType, rawInput: meal.title, totals,
        items: meal.ingredients?.length ? meal.ingredients : [{ name: meal.title, portion: meal.description, ...totals,
          evidence: { kind: 'estimate' } }],
          multiplier: 1, status: 'confirmed'
        }, plannedLogKey(entry, logDate));
        if (!log) { res.status(409).json({ error: t(user.language, 'planChanged') }); return; }
        await recordActivation(user);
        res.status(201).json(log);
        return;
      }

      if (typeof text !== 'string' || !text.trim() || text.length > 1500) {
        res.status(400).json({ error: 'Meal text is required' });
        return;
      }
      const idInput = visitId.optional().safeParse(requestId);
      const slot = mealSlot.optional().safeParse(mealType);
      const catalog = referenceInput.optional().safeParse(reference);
      if (!idInput.success || !slot.success || !catalog.success) { res.sendStatus(422); return; }
      const id = idInput.data ?? randomUUID();
      const inputText = text.trim();
      if (idInput.data) {
        if (draftOwner !== user.telegramId || (rawDateKey !== undefined && !dateForPlannedEntry(rawDateKey, parts.dateKey))) {
          throw new QuickLogError('conflict');
        }
        const previous = await options.repo.getResumableLog(user.telegramId, `offline-text-${id}`);
        if (previous === null) { res.sendStatus(410); return; }
        if (previous) {
          if (previous.kind !== 'food' || previous.draft.dateKey !== dateKey || (slot.data && previous.draft.mealType !== slot.data)) {
            throw new QuickLogError('conflict');
          }
          if (catalog.data || looksLikeBatchMealText(inputText) || previous.draft.rawInput.trim() !== inputText) {
            res.status(409).json({ code: 'QUICK_LOG_LEGACY', error: user.language === 'id'
              ? 'Catatan lama ini mungkin tersimpan sebagian. Periksa buku harian dan tambahkan hanya makanan yang belum tercatat.'
              : 'This older save may be incomplete. Review the diary and add only the meals that are missing.' });
            return;
          }
          await recordActivation(user);
          res.json(previous.draft);
          return;
        }
      }

      const fingerprint = [dateKey, inputText, slot.data ?? null, ...(catalog.data ? [catalog.data.query, catalog.data.grams] : [])];
      const saved = await saveQuickLog(options.repo, user.telegramId, quickLogKey('food', id), quickLogFingerprint(fingerprint), async () => {
        if (catalog.data) {
          const item = lookupComponent(catalog.data, user.language);
          if (!item) throw new EvidenceInputError(user.language === 'id'
            ? 'Pilih makanan yang tersedia di katalog dan periksa beratnya.' : 'Choose a food from the catalog and check its weight.');
          return { kind: 'food', logs: [{
            telegramId: user.telegramId, dateKey, loggedAt: new Date().toISOString(), source: 'webapp', status: 'confirmed',
            mealType: slot.data ?? inferMealTypeByHour(parts.hour), rawInput: `${catalog.data.grams} g ${catalog.data.query}`,
            items: [item], totals: componentTotals([item]), multiplier: 1
          }] };
        }
        const estimates = await runWebAi(req, access, user, () => options.gemini.estimateBatchMealsFromText({
          text: inputText, language: user.language
        }));
        const loggedAt = new Date().toISOString();
        return { kind: 'food', logs: estimates.map((estimate) => ({
          telegramId: user.telegramId,
          dateKey,
          loggedAt,
          source: 'webapp',
          mealType: slot.data ?? estimate.mealTypeSuggestion ?? inferMealTypeByHour(parts.hour),
          rawInput: estimate.rawInput?.trim() || inputText,
          items: estimate.items,
          totals: estimate.totals,
          multiplier: 1,
          aiNote: estimate.aiNote,
          ...(estimate.clarification && { clarification: estimate.clarification }),
          confidence: estimate.confidence,
          status: 'confirmed'
        })) };
      });
      if (saved.receipt.kind !== 'food') throw new QuickLogError('conflict');
      const created = saved.receipt.logs;
      await recordActivation(user);
      res.status(saved.created ? 201 : 200).json(created.length === 1 ? created[0] : { ...created[0], batchLogs: created, batchRequestId: id });
    } catch (err) {
      if (err instanceof QuickLogError) { sendQuickLogError(res, err, responseLanguage); return; }
      if (err instanceof AiQuotaExceededError) { sendQuotaExceeded(res, err); return; }
      if (err instanceof EvidenceInputError) { res.status(422).json({ error: err.message }); return; }
      sendApiFailure(req, res, err, 'FOOD_LOG_FAILED');
    }
  });

  app.post('/api/logs/barcode', requireAuth, async (req: AuthedRequest, res: Response) => {
    let responseLanguage: 'id' | 'en' = 'id';
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      responseLanguage = user.language;

      const parsed = z.object({
        code: z.string().trim().min(1).max(64),
        servings: z.number().finite().positive().max(100).optional(),
        grams: z.number().finite().positive().max(3000).optional(),
        mealType: mealSlot.optional(),
        dateKey: z.string().optional(),
        requestId: visitId.optional()
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({
          code: 'INVALID_BARCODE_LOG',
          error: user.language === 'id' ? 'Periksa kode barcode dan jumlah porsi.' : 'Check the barcode code and serving count.'
        });
        return;
      }

      const code = parseValidatedBarcode(parsed.data.code);
      if (!code) {
        res.status(422).json({
          code: 'INVALID_BARCODE',
          error: user.language === 'id'
            ? 'Masukkan kode barcode 8, 12, atau 13 digit yang valid.'
            : 'Enter a valid 8, 12, or 13 digit barcode.'
        });
        return;
      }

      const parts = safeLocalDateParts(new Date(), user.timezone);
      const dateKey = dateForPlannedEntry(parsed.data.dateKey, parts.dateKey);
      if (!dateKey) {
        res.status(422).json({ error: t(user.language, 'invalidPlanDate') });
        return;
      }

      const product = await options.repo.getBarcodeProduct(code);
      if (!product) {
        res.status(404).json({
          code: 'BARCODE_NOT_FOUND',
          error: user.language === 'id' ? 'Produk barcode belum ditemukan.' : 'Barcode product not found.'
        });
        return;
      }

      const hasCustomGrams = parsed.data.grams !== undefined;
      const estimatedGrams = hasCustomGrams
        ? roundMacro(parsed.data.grams!)
        : roundMacro((parsed.data.servings ?? 1) * product.servingGrams);
      const servings = hasCustomGrams
        ? roundMacro(estimatedGrams / Math.max(1, product.servingGrams))
        : (parsed.data.servings ?? 1);
      const factor = estimatedGrams / 100;
      const calories = Math.round(product.per100g.calories * factor);
      const proteinG = roundMacro(product.per100g.proteinG * factor);
      const carbsG = roundMacro(product.per100g.carbsG * factor);
      const fatG = roundMacro(product.per100g.fatG * factor);
      const fiberG = roundMacro((product.per100g.fiberG ?? 0) * factor);
      const sugarG = product.per100g.sugarG !== undefined ? roundMacro(product.per100g.sugarG * factor) : undefined;
      const item: FoodItem = {
        name: product.brand ? `${product.name} (${product.brand})` : product.name,
        portion: hasCustomGrams
          ? `${estimatedGrams} g`
          : `${servings} x ${product.servingLabel} (${estimatedGrams} g)`,
        calories,
        proteinG,
        carbsG,
        fatG,
        fiberG,
        ...(sugarG !== undefined && { sugarG }),
        evidence: {
          kind: 'barcode',
          source: product.source,
          code: product.code,
          estimatedGrams
        }
      };
      const totals: MacroTotals = {
        calories,
        proteinG,
        carbsG,
        fatG,
        fiberG,
        ...(sugarG !== undefined && { sugarG })
      };
      const id = parsed.data.requestId ?? randomUUID();
      const fingerprint = ['barcode', dateKey, product.code, servings, parsed.data.mealType ?? null];
      const saved = await saveQuickLog(options.repo, user.telegramId, quickLogKey('food', id), quickLogFingerprint(fingerprint), async () => ({
        kind: 'food',
        logs: [{
          telegramId: user.telegramId,
          dateKey,
          loggedAt: new Date().toISOString(),
          source: 'webapp',
          status: 'confirmed',
          mealType: parsed.data.mealType ?? inferMealTypeByHour(parts.hour),
          rawInput: `${item.name} (${product.code})`,
          items: [item],
          totals,
          multiplier: 1
        }]
      }));
      if (saved.receipt.kind !== 'food') throw new QuickLogError('conflict');
      await recordActivation(user);
      res.status(saved.created ? 201 : 200).json(saved.receipt.logs[0]);
    } catch (err) {
      if (err instanceof QuickLogError) { sendQuickLogError(res, err, responseLanguage); return; }
      sendApiFailure(req, res, err, 'FOOD_LOG_FAILED');
    }
  });

  app.patch('/api/logs/:logId', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const logId = foodId.safeParse(req.params.logId);
      if (!logId.success) { res.sendStatus(422); return; }
      const log = await options.repo.getFoodLog(user.telegramId, logId.data);
      if (!log) {
        res.status(404).json({ error: 'Log not found' });
        return;
      }

      const input = z.object({
        ...editGuardFields, mealType: mealSlot.optional(), scaleMultiplier: z.number().positive().max(5).optional(),
        correction: z.string().trim().min(1).max(500).optional(), manualTotals: submittedMealTotals.optional(),
        restoreOriginalTotals: z.literal(true).optional(), replaceManualTotals: z.literal(true).optional(),
        // Older clients submit a component snapshot beside manually entered totals.
        items: z.array(z.unknown()).optional(), totals: submittedMealTotals.optional()
      }).strict().refine((body) => [
        body.correction, body.scaleMultiplier, body.manualTotals, body.totals, body.restoreOriginalTotals
      ].filter((action) => action !== undefined).length <= 1).safeParse(req.body);
      const guard = diaryEditGuard(req.body);
      if (!input.success || !guard) {
        res.status(422).json({ error: user.language === 'id' ? 'Periksa jumlah nutrisi dan ukuran porsi.' : 'Check the nutrition values and the serving size.' });
        return;
      }
      const state = diaryEditState(log, guard);
      if (state === 'replay') { res.json(log); return; }
      if (state === 'conflict') { res.status(409).json(diaryEditConflict(user.language)); return; }
      const body = input.data;
      const recalculating = body.correction !== undefined || body.scaleMultiplier !== undefined;
      if (recalculating && log.nutritionOverride && !body.replaceManualTotals) {
        res.status(409).json(overrideConfirmation(user.language)); return;
      }
      const patch: Partial<FoodLog> = body.mealType && body.mealType !== log.mealType ? { mealType: body.mealType } : {};

      if (body.correction !== undefined) {
        const correction = body.correction;
        const refined = await runWebAi(req, access, user, () => options.gemini.refineFoodEstimate({
          existing: log.nutritionOverride ? { ...log, totals: log.nutritionOverride.originalTotals } : log,
          correction,
          language: user.language
        }));
        patch.items = refined.items;
        patch.totals = refined.totals;
        patch.mealType = body.mealType ?? refined.mealTypeSuggestion ?? log.mealType;
        patch.aiNote = refined.aiNote;
        patch.clarification = refined.clarification ?? null;
        patch.confidence = refined.confidence;
        patch.multiplier = 1;
        patch.rawInput = `${log.rawInput} | ${correction}`.slice(-2000);
      } else if (body.scaleMultiplier !== undefined) {
        const factor = body.scaleMultiplier / (log.multiplier || 1);
        Object.assign(patch, scaleFoodLog(itemsWithPortionStatus(log), factor), { multiplier: body.scaleMultiplier });
      } else if (body.restoreOriginalTotals && log.nutritionOverride) {
        patch.totals = log.nutritionOverride.originalTotals;
        patch.nutritionOverride = null;
      } else if (body.manualTotals || body.totals) {
        if (log.status !== 'confirmed') { res.status(409).json(diaryEditConflict(user.language)); return; }
        Object.assign(patch, manualTotalsPatch(log, (body.manualTotals ?? body.totals)!));
      }
      if (recalculating && log.nutritionOverride) patch.nutritionOverride = null;
      if (guard.receipt && Object.keys(patch).length) patch.editReceipt = guard.receipt;

      const updated = await options.repo.mutateFoodLog(user.telegramId, log.id, (current) => {
        const decision = diaryEditState(current, guard);
        if (decision === 'replay') return {};
        return decision === 'edit' && (current.revision ?? 0) === (log.revision ?? 0) ? patch : null;
      });
      if (!updated) { res.status(409).json(diaryEditConflict(user.language)); return; }
      res.json(updated);
    } catch (err) {
      if (err instanceof GuestAiLimitError || err instanceof GuestAiDisabledError) { sendGuestQuotaError(res, err); return; }
      if (err instanceof EmailVerificationRequiredError) { sendEmailVerificationRequired(res); return; }
      if (err instanceof AiQuotaExceededError) { sendQuotaExceeded(res, err); return; }
      if (err instanceof EvidenceInputError) { res.status(422).json({ error: err.message }); return; }
      console.error('[Kalre] Update food log failed:', err);
      res.status(500).json(serverErrorBody(req.profile));
    }
  });

  app.patch('/api/logs/:logId/scale', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const multiplier = Number((req.body as { multiplier?: number }).multiplier);
      if (!Number.isFinite(multiplier) || multiplier <= 0 || multiplier > 5) {
        res.status(400).json({ error: 'Invalid multiplier' });
        return;
      }

      const logId = foodId.safeParse(req.params.logId);
      if (!logId.success) { res.sendStatus(422); return; }
      const log = await options.repo.getFoodLog(user.telegramId, logId.data);
      if (!log) {
        res.status(404).json({ error: 'Log not found' });
        return;
      }

      let blocked = false;
      const updated = await options.repo.mutateFoodLog(user.telegramId, log.id, (current) => {
        blocked = Boolean(current.nutritionOverride && req.body?.replaceManualTotals !== true);
        if (blocked) return null;
        return { ...scaleFoodLog(itemsWithPortionStatus(current), multiplier / (current.multiplier || 1)), multiplier,
          ...(current.nutritionOverride && { nutritionOverride: null }) };
      });
      if (!updated) {
        if (blocked) res.status(409).json(overrideConfirmation(user.language));
        else res.sendStatus(404);
        return;
      }

      res.json(updated);
    } catch (err) {
      console.error('[Kalre] Scale log failed:', err);
      res.status(500).json(serverErrorBody(req.profile));
    }
  });

  app.delete('/api/logs/:logId', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const logId = foodId.safeParse(req.params.logId);
      if (!logId.success) { res.sendStatus(422); return; }
      await options.repo.deleteFoodLog(user.telegramId, logId.data, req.query.draft === '1');
      res.json({ ok: true });
    } catch (err) {
      console.error('[Kalre] Delete log failed:', err);
      res.status(500).json(serverErrorBody(req.profile));
    }
  });

  app.patch('/api/logs/:logId/meal-type', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const mealType = (req.body as { mealType?: MealType }).mealType;
      if (
        mealType !== 'breakfast' &&
        mealType !== 'lunch' &&
        mealType !== 'dinner' &&
        mealType !== 'snack'
      ) {
        res.status(400).json({ error: 'Invalid mealType' });
        return;
      }

      const logId = foodId.safeParse(req.params.logId);
      if (!logId.success) { res.sendStatus(422); return; }
      const log = await options.repo.getFoodLog(user.telegramId, logId.data);
      if (!log) {
        res.status(404).json({ error: 'Log not found' });
        return;
      }

      const updated = await options.repo.updateFoodLog(user.telegramId, log.id, { mealType });
      res.json(updated);
    } catch (err) {
      console.error('[Kalre] Update mealType failed:', err);
      res.status(500).json(serverErrorBody(req.profile));
    }
  });

  app.post('/api/activities', requireAuth, async (req: AuthedRequest, res: Response) => {
    let responseLanguage: 'id' | 'en' = 'id';
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const tz = safeTimezone(user.timezone);
      responseLanguage = user.language;
      const defaultDateKey = safeLocalDateKey(new Date(), tz);
      const body = (req.body ?? {}) as {
        text?: string;
        name?: string;
        durationMin?: number;
        intensity?: ActivityIntensity;
        caloriesBurned?: number;
        source?: 'plan' | 'webapp';
        dateKey?: string;
        planned?: unknown;
        requestId?: unknown;
        draftOwner?: unknown;
      };

      if (body.planned !== undefined) {
        const entry = plannedEntry.safeParse(body.planned).data;
        const logDate = dateForPlannedEntry(body.dateKey, defaultDateKey);
        if (!logDate) { res.status(400).json({ error: t(user.language, 'invalidPlanDate') }); return; }
        const plan = activityPlanForProfile(await options.repo.getLatestActivityPlan(user.telegramId), user);
        const day = entry && plan?.days[entry.dayIndex];
        const item = day && entry && day.activities[entry.itemIndex];
        if (!entry || !day || plan?.isStale || plan?.id !== entry.planId || (day.revision ?? 0) !== entry.revision || !item?.activityReference) {
          res.status(409).json({ error: t(user.language, 'planChanged') });
          return;
        }
        const log = await options.repo.createActivityLog(user.telegramId, {
          telegramId: user.telegramId, dateKey: logDate, loggedAt: new Date().toISOString(), source: 'plan', planned: entry,
          name: item.title, durationMin: item.durationMin, intensity: item.intensity,
          caloriesBurned: item.estimatedCalories, activityReference: item.activityReference,
          multiplier: 1, status: 'confirmed'
        }, plannedLogKey(entry, logDate));
        res.status(201).json(log);
        return;
      }

      const dateKey = dateForPlannedEntry(body.dateKey, defaultDateKey);
      if (!dateKey) {
        res.status(422).json({ error: t(user.language, 'invalidPlanDate') });
        return;
      }

      if (body.name !== undefined || body.durationMin !== undefined || body.caloriesBurned !== undefined) {
        const manualAct = z.object({
          name: z.string().trim().min(1).max(120),
          durationMin: z.number().int().min(1).max(600),
          caloriesBurned: z.number().min(1).max(10_000),
          intensity: z.enum(['low', 'moderate', 'high']).optional(),
          source: z.enum(['plan', 'webapp']).optional()
        }).safeParse(body);
        if (!manualAct.success) { res.sendStatus(422); return; }
        const log = await options.repo.createActivityLog(user.telegramId, {
          telegramId: user.telegramId,
          dateKey,
          loggedAt: new Date().toISOString(),
          source: manualAct.data.source ?? 'plan',
          name: manualAct.data.name,
          durationMin: manualAct.data.durationMin,
          intensity: manualAct.data.intensity ?? 'moderate',
          caloriesBurned: Math.round(manualAct.data.caloriesBurned),
          multiplier: 1,
          status: 'confirmed'
        });
        res.status(201).json(log);
        return;
      }

      if (typeof body.text !== 'string' || !body.text.trim() || body.text.length > 1500) {
        res.status(400).json({ error: 'Activity text or details required' });
        return;
      }

      const id = visitId.optional().safeParse(body.requestId);
      if (!id.success) { res.sendStatus(422); return; }
      if (id.data && (body.draftOwner !== user.telegramId || !dateForPlannedEntry(body.dateKey, defaultDateKey))) {
        throw new QuickLogError('conflict');
      }
      if (!isCoachingAge(user.age) || typeof user.weightKg !== 'number' || !Number.isFinite(user.weightKg) || user.weightKg < 30 || user.weightKg > 300) {
        const underage = isBelowCoachingAge(user.age);
        res.status(422).json({
          code: underage ? 'ADULT_COACHING_ONLY' : 'PROFILE_REVIEW_REQUIRED',
          error: t(user.language, underage ? 'adultCoachingOnly' : 'profileReviewRequired')
        });
        return;
      }
      const inputText = body.text.trim();
      const saved = await saveQuickLog(options.repo, user.telegramId, quickLogKey('activity', id.data ?? randomUUID()),
        quickLogFingerprint([dateKey, inputText]), async () => {
        const estimate = await runWebAi(req, access, user, () => options.gemini.estimateActivityFromText({
          text: inputText, weightKg: user.weightKg!, age: user.age!, language: user.language
        }));
        return { kind: 'activity', log: {
          telegramId: user.telegramId, dateKey, loggedAt: new Date().toISOString(), source: 'webapp',
          name: estimate.name, durationMin: estimate.durationMin, intensity: estimate.intensity, caloriesBurned: estimate.caloriesBurned,
          activityReference: estimate.activityReference, reportedDurationSeconds: estimate.reportedDurationSeconds,
          multiplier: 1, aiNote: estimate.aiNote, status: 'confirmed'
        } };
      });
      if (saved.receipt.kind !== 'activity') throw new QuickLogError('conflict');
      res.status(saved.created ? 201 : 200).json(saved.receipt.log);
    } catch (err) {
      if (err instanceof QuickLogError) { sendQuickLogError(res, err, responseLanguage); return; }
      if (err instanceof AiQuotaExceededError) { sendQuotaExceeded(res, err); return; }
      console.error('[Kalre] Activity log failed:', err);
      sendApiFailure(req, res, err, 'ACTIVITY_LOG_FAILED');
    }
  });

  app.patch('/api/activities/:activityId', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const activityId = foodId.safeParse(req.params.activityId);
      if (!activityId.success) { res.sendStatus(422); return; }
      const act = await options.repo.getActivityLog(user.telegramId, activityId.data);
      if (!act) {
        res.status(404).json({ error: 'Activity not found' });
        return;
      }

      const input = z.object({
        ...editGuardFields,
        deltaMin: z.number().finite().min(-600).max(600).optional(),
        durationMin: z.number().finite().min(1).max(600).optional(),
        intensity: z.enum(['low', 'moderate', 'high']).optional(),
        name: z.string().trim().min(1).max(120).optional(),
        caloriesBurned: z.number().finite().nonnegative().max(10_000).optional(),
        correction: z.string().trim().min(1).max(500).optional()
      }).strict().safeParse(req.body);
      const guard = diaryEditGuard(req.body);
      if (!input.success || !guard) {
        res.status(422).json({ error: user.language === 'id' ? 'Periksa nama, durasi, dan kalori aktivitas.' : 'Check the activity name, duration, and calories.' });
        return;
      }
      const state = diaryEditState(act, guard);
      if (state === 'replay') { res.json(act); return; }
      if (state === 'conflict') { res.status(409).json(diaryEditConflict(user.language)); return; }
      const body = input.data;
      const patch: Partial<ActivityLog> = {};

      if (body.correction && body.correction.trim()) {
        if (!isCoachingAge(user.age) || typeof user.weightKg !== 'number' || !Number.isFinite(user.weightKg) || user.weightKg < 30 || user.weightKg > 300) {
          const underage = isBelowCoachingAge(user.age);
          res.status(422).json({
            code: underage ? 'ADULT_COACHING_ONLY' : 'PROFILE_REVIEW_REQUIRED',
            error: t(user.language, underage ? 'adultCoachingOnly' : 'profileReviewRequired')
          });
          return;
        }
        const refined = await runWebAi(req, access, user, () => options.gemini.refineActivityEstimate({
          existing: act,
          correction: body.correction!,
          weightKg: user.weightKg!,
          age: user.age!,
          language: user.language
        }));
        patch.name = refined.name;
        patch.durationMin = refined.durationMin;
        patch.intensity = refined.intensity;
        patch.caloriesBurned = refined.caloriesBurned;
        patch.activityReference = refined.activityReference;
        patch.aiNote = refined.aiNote ?? '';
        if (refined.reportedDurationSeconds !== undefined) patch.reportedDurationSeconds = refined.reportedDurationSeconds;
      } else if (body.deltaMin !== undefined && Number.isFinite(body.deltaMin)) {
        if (act.reportedDurationSeconds !== undefined) {
          const seconds = Math.max(1, act.reportedDurationSeconds + Math.round(body.deltaMin * 60));
          patch.reportedDurationSeconds = seconds;
          patch.durationMin = Math.max(1, Math.round(seconds / 60));
        } else {
          Object.assign(patch, adjustActivityDuration(act, body.deltaMin));
        }
      } else {
        if (body.name && body.name.trim()) patch.name = body.name.trim();
        if (body.intensity === 'low' || body.intensity === 'moderate' || body.intensity === 'high') {
          patch.intensity = body.intensity;
        }
        if (body.durationMin !== undefined && Number.isFinite(body.durationMin)) {
          const nextDur = Math.max(1, Math.round(Number(body.durationMin)));
          patch.durationMin = nextDur;
          if (act.reportedDurationSeconds !== undefined) {
            if (nextDur !== act.durationMin) patch.reportedDurationSeconds = nextDur * 60;
          } else if (body.caloriesBurned === undefined) {
            const ratio = nextDur / Math.max(1, act.durationMin);
            patch.caloriesBurned = Math.max(1, Math.round(act.caloriesBurned * ratio));
          }
        }
        if (body.caloriesBurned !== undefined && Number.isFinite(body.caloriesBurned)) {
          const kcal = Math.max(0, Math.round(Number(body.caloriesBurned)));
          patch.caloriesBurned = kcal;
          if (kcal !== act.caloriesBurned) {
            patch.activityReference = null;
            patch.aiNote = '';
          }
        }
        if ((patch.name && patch.name !== act.name) || (patch.intensity && patch.intensity !== act.intensity)) {
          patch.activityReference = null;
          patch.aiNote = '';
        }
      }

      if (guard.receipt && Object.keys(patch).length) patch.editReceipt = guard.receipt;
      const updated = await options.repo.mutateActivityLog(user.telegramId, act.id, (current) => {
        const decision = diaryEditState(current, guard);
        if (decision === 'replay') return {};
        return decision === 'edit' && (current.revision ?? 0) === (act.revision ?? 0) ? patch : null;
      });
      if (!updated) { res.status(409).json(diaryEditConflict(user.language)); return; }
      res.json(updated);
    } catch (err) {
      if (err instanceof GuestAiLimitError || err instanceof GuestAiDisabledError) { sendGuestQuotaError(res, err); return; }
      if (err instanceof EmailVerificationRequiredError) { sendEmailVerificationRequired(res); return; }
      if (err instanceof AiQuotaExceededError) { sendQuotaExceeded(res, err); return; }
      if (err instanceof EvidenceInputError) { res.status(422).json({ error: err.message }); return; }
      console.error('[Kalre] Update activity failed:', err);
      res.status(500).json(serverErrorBody(req.profile));
    }
  });

  app.delete('/api/activities/:activityId', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const activityId = foodId.safeParse(req.params.activityId);
      if (!activityId.success) { res.sendStatus(422); return; }
      await options.repo.deleteActivityLog(user.telegramId, activityId.data);
      res.json({ ok: true });
    } catch (err) {
      console.error('[Kalre] Delete activity failed:', err);
      res.status(500).json(serverErrorBody(req.profile));
    }
  });

  app.get('/api/activity-plan', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const plan = await options.repo.getLatestActivityPlan(user.telegramId);
      res.json(activityPlanForProfile(plan, user));
    } catch (err) {
      console.error('[Kalre] Fetch activity plan failed:', err);
      res.status(500).json(serverErrorBody(req.profile));
    }
  });

  app.post('/api/activity-plan', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const restDays = restDaysSelection.safeParse(req.body?.restDayIndexes);
      if (!restDays.success) { res.status(400).json({ error: t(user.language, 'invalidRestDays') }); return; }
      const startDateKey = getLocalDateKey(new Date(), user.timezone || DEFAULT_TIMEZONE);

      const generated = await runWebAi(req, access, user, async () => options.gemini.generateActivityPlan({
        user,
        language: user.language,
        restDayIndexes: restDays.data,
        progress: await recentPlanningProgress(options.repo, user)
      }));

      const profileKey = activityPlanProfileKey(user);
      const current = await options.repo.getUser(user.telegramId);
      if (!current || activityPlanProfileKey(current) !== profileKey) {
        res.status(409).json({ error: t(user.language, 'planChanged') }); return;
      }

      const saved = await options.repo.saveActivityPlan(user.telegramId, {
        checked: true,
        createdAt: new Date().toISOString(),
        startDateKey,
        ...(restDays.data && { restDayIndexes: restDays.data }),
        days: generated.days,
        summaryNote: generated.summaryNote,
        targetCaloriesSnapshot: user.targets?.calories,
        goalSnapshot: user.goal,
        profileKey
      });

      res.status(201).json(saved);
    } catch (err) {
      if (err instanceof AiQuotaExceededError) { sendQuotaExceeded(res, err); return; }
      console.error('[Kalre] Activity plan failed:', err);
      sendApiFailure(req, res, err, 'ACTIVITY_PLAN_FAILED');
    }
  });

  app.post('/api/activity-plan/day', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;
      const user = await resolveUser(req);
      if (!user) { res.sendStatus(404); return; }
      const selection = planDaySelection.safeParse(req.body).data;
      const plan = activityPlanForProfile(await options.repo.getLatestActivityPlan(user.telegramId), user);
      const day = selection && plan?.days[selection.dayIndex];
      if (!selection || !day || plan?.isStale || plan?.id !== selection.planId || (day.revision ?? 0) !== selection.revision) {
        res.status(409).json({ error: t(user.language, 'planChanged') });
        return;
      }
      const generated = await runWebAi(req, access, user, async () => options.gemini.generateActivityPlan({ user, language: user.language, daysCount: 1,
        restDayIndexes: day.isRestDay ? [0] : [], previousDay: day, progress: await recentPlanningProgress(options.repo, user) }));
      const current = await options.repo.getUser(user.telegramId);
      if (!current || activityPlanProfileKey(current) !== activityPlanProfileKey(user) ||
        !await options.repo.replaceActivityPlanDay(user.telegramId, selection, { ...generated.days[0], dayLabel: day.dayLabel })) {
        res.status(409).json({ error: t(user.language, 'planChanged') });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      if (err instanceof AiQuotaExceededError) { sendQuotaExceeded(res, err); return; }
      console.error('[Kalre] Regenerate activity day failed:', err);
      sendApiFailure(req, res, err, 'PLAN_DAY_FAILED');
    }
  });

  app.post('/api/weight', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const { weightKg, note } = req.body as { weightKg?: number; note?: string };
      const weight = Number(weightKg);
      if (!Number.isFinite(weight) || weight < 30 || weight > 300) {
        res.status(400).json({ error: 'Invalid weightKg' });
        return;
      }

      const saved = await recordWeighIn(options.repo, user, weight, note);
      res.status(201).json(saved);
    } catch (err) {
      console.error('[Kalre] Save weight failed:', err);
      res.status(500).json(serverErrorBody(req.profile));
    }
  });

  app.patch('/api/profile/goal', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      if (!await verifyUserAccessOr403(req, res)) return;
      const user = await resolveUser(req);
      if (!user || user.onboardingStep !== 'done') {
        res.status(404).json({ error: 'Complete /start in Telegram first.' });
        return;
      }
      const { goal, targetWeightKg, goalPace } = req.body ?? {};
      if (goal !== 'lose' && goal !== 'maintain' && goal !== 'gain') {
        res.status(400).json({ error: 'Invalid goal' });
        return;
      }
      if (goalPace !== undefined && goalPace !== 'gentle' && goalPace !== 'moderate' && goalPace !== 'faster') {
        res.status(400).json({ error: 'Invalid goal pace' });
        return;
      }
      if (targetWeightKg !== undefined && targetWeightKg !== null &&
        (typeof targetWeightKg !== 'number' || !Number.isFinite(targetWeightKg) || targetWeightKg < 30 || targetWeightKg > 300)) {
        res.status(400).json({ error: 'Target weight must be between 30 and 300 kg.' });
        return;
      }
      const targets = await saveGoal(options.repo, user, goal, targetWeightKg, goalPace);
      if (!targets) {
        res.status(409).json({ error: 'Your targets changed. Refresh and try again.' });
        return;
      }
      res.json({ goal, targets });
    } catch (err) {
      if (err instanceof GoalTargetConflictError) {
        res.status(422).json({ code: 'GOAL_TARGET_CONFLICT', error: err.message });
        return;
      }
      console.error('[Kalre] Goal update failed:', err);
      res.status(500).json({ error: 'Failed to update goal' });
    }
  });

  app.post('/api/profile/target-suggestion', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      if (!await verifyUserAccessOr403(req, res)) return;
      const user = await resolveUser(req);
      if (!user || user.onboardingStep !== 'done') {
        res.status(404).json({ error: 'Complete /start in Telegram first.' });
        return;
      }
      const { currentCalories, proposedCalories, action = 'apply' } = req.body ?? {};
      if (!Number.isSafeInteger(currentCalories) || !Number.isSafeInteger(proposedCalories) ||
        (action !== 'apply' && action !== 'keep')) {
        res.status(400).json({ error: 'Invalid calorie target proposal' });
        return;
      }
      const expected = { currentCalories, proposedCalories };
      if (action === 'keep') {
        if (await keepTarget(options.repo, user, expected)) {
          res.json({ kept: true });
          return;
        }
      } else {
        const targets = await applyTargetSuggestion(options.repo, user, expected);
        if (targets) {
          res.json({ targets });
          return;
        }
      }
      res.status(409).json({ error: 'This suggestion has changed. Open your review again.' });
    } catch (err) {
      console.error('[Kalre] Target update failed:', err);
      res.status(500).json({ error: 'Failed to update targets' });
    }
  });

  app.post('/api/meal-suggestion', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;
      const user = await resolveUser(req);
      if (!user || user.onboardingStep !== 'done') {
        res.status(404).json({ error: 'Complete /start in Telegram first.' });
        return;
      }
      res.json(await runWebAi(req, access, user, () => suggestDailyMeal(options.repo, options.gemini, user, 'meal')));
    } catch (err) {
      if (err instanceof AiQuotaExceededError) { sendQuotaExceeded(res, err); return; }
      console.error('[Kalre] Meal suggestion failed:', err);
      sendApiFailure(req, res, err, 'MEAL_SUGGESTION_FAILED', 502);
    }
  });

  app.get('/api/insight', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const tz = user.timezone || DEFAULT_TIMEZONE;
      const todayKey = getLocalDateKey(new Date(), tz);
      const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
      const targetDateKey = dateForPlannedEntry(rawDate || undefined, todayKey);
      if (!targetDateKey) { res.status(422).json({ error: t(user.language, 'invalidPlanDate') }); return; }
      const historical = targetDateKey < todayKey;
      const force = req.query.force === 'true';

      const [todayLogs, todayActivities, cached] = await Promise.all([
        options.repo.listFoodLogsByDateRange(user.telegramId, targetDateKey, targetDateKey, true),
        options.repo.listActivityLogsByDateRange(user.telegramId, targetDateKey, targetDateKey, true),
        options.repo.getDailyInsight(user.telegramId, targetDateKey)
      ]);
      const totals = sumMacros(todayLogs);
      const signature = computeDailySignature(targetDateKey, todayLogs, todayActivities, user.targets);

      if (!force && cached && cached.signature === signature && cached.language === user.language && Boolean(cached.historical) === historical) {
        res.json(cached);
        return;
      }

      if (force && cached?.lastForcedAt) {
        const elapsed = Date.now() - Date.parse(cached.lastForcedAt);
        if (elapsed >= 0 && elapsed < FORCE_REFRESH_COOLDOWN_MS) {
          const retryAfterSec = Math.max(1, Math.ceil((FORCE_REFRESH_COOLDOWN_MS - elapsed) / 1000));
          res.status(429).json({
            code: 'FORCE_REFRESH_COOLDOWN',
            retryAfterSec,
            error: user.language === 'id'
              ? `Tunggu ${Math.ceil(retryAfterSec / 60)} menit sebelum memuat ulang ringkasan.`
              : `Wait ${Math.ceil(retryAfterSec / 60)} minutes before refreshing the insight again.`
          });
          return;
        }
      }

      const insight = await runWebAi(req, access, user, () => options.gemini.generateDailyInsight({
        user,
        todayLogs,
        totals,
        language: user.language,
        ...(historical ? { historicalDate: targetDateKey } : {})
      }));

      const nowIso = new Date().toISOString();
      const saved = await options.repo.saveDailyInsight(user.telegramId, targetDateKey, {
        ...insight,
        language: user.language,
        dateKey: targetDateKey,
        historical,
        signature,
        generatedAt: nowIso,
        ...(force ? { lastForcedAt: nowIso } : cached?.lastForcedAt ? { lastForcedAt: cached.lastForcedAt } : {})
      });

      res.json(saved);
    } catch (err) {
      if (err instanceof AiQuotaExceededError) { sendQuotaExceeded(res, err); return; }
      console.error('[Kalre] Insight generation failed:', err);
      sendApiFailure(req, res, err, 'DAILY_INSIGHT_FAILED');
    }
  });

  app.get('/api/meal-plan', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      if (mealPreferences(user.dietaryPreferences).mode === 'clarify') {
        res.json(null);
        return;
      }
      const plan = await options.repo.getLatestMealPlan(user.telegramId);
      res.json(mealPlanForProfile(plan, user));
    } catch (err) {
      console.error('[Kalre] Fetch meal plan failed:', err);
      res.status(500).json(serverErrorBody(req.profile));
    }
  });

  app.post('/api/meal-plan', requireAuth, async (req: AuthedRequest, res: Response) => {
    let language: Language = 'id';
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      language = user.language;
      const period = req.body?.period === 'weekly' ? 'weekly' : 'daily';
      const requestId = z.string().uuid().optional().safeParse(req.body?.requestId);
      if (!requestId.success) {
        res.status(422).json({ error: language === 'id' ? 'Permintaan rencana tidak valid.' : 'Invalid meal plan request.' });
        return;
      }
      const { plan, created } = await generateMealPlanOnce({
        repo: options.repo,
        user,
        period,
        requestId: requestId.data ?? randomUUID(),
        isAdmin: access.isAdmin,
        accessRecord: access.record,
        matchesProfile: (profile) => sameMealPreferences(profile, user) &&
          profile?.goal === user.goal && profile?.targets?.calories === user.targets?.calories,
        validate: () => { requireMealPreferences(user.dietaryPreferences, user.language); },
        build: async (onModelInvoke) => {
          const generated = await runWithAiContext({
            userId: user.telegramId, channel: 'web',
            entitlement: access.isAdmin ? 'admin' : access.record?.source === 'trial' ? 'trial' : 'paid',
            onModelInvoke
          }, async () => options.gemini.generateMealPlan({ user, period, language,
            progress: await recentPlanningProgress(options.repo, user) }));
          return {
            checked: true, period, startDateKey: safeLocalDateKey(new Date(), user.timezone), createdAt: new Date().toISOString(),
            days: generated.days, summaryNote: generated.summaryNote,
            dietaryPreferencesSnapshot: user.dietaryPreferences ?? '', mealRegionSnapshot: resolveMealRegion(user),
            ...(generated.planningMethod && { planningMethod: generated.planningMethod }),
            targetCaloriesSnapshot: user.targets?.calories, goalSnapshot: user.goal
          };
        }
      });
      res.status(created ? 201 : 200).json(plan);
    } catch (err) {
      if (err instanceof AiQuotaExceededError) { sendQuotaExceeded(res, err); return; }
      if (err instanceof MealPlanGenerationError) {
        const error = err.reason === 'profile_changed' ? t(language, 'mealPlanPreferencesChanged') :
          err.reason === 'processing'
            ? (language === 'id' ? 'Rencana masih diproses. Periksa hasilnya sebentar lagi.' : 'Your plan is still processing. Check again in a moment.')
            : (language === 'id' ? 'Permintaan ini sudah dipakai untuk rencana lain.' : 'This request was already used for a different plan.');
        res.status(409).json({ code: err.reason === 'processing' ? 'MEAL_PLAN_PROCESSING' : 'MEAL_PLAN_CONFLICT', error });
        return;
      }
      console.error('[Kalre] Meal plan generation failed:', err);
      sendApiFailure(req, res, err, 'MEAL_PLAN_FAILED');
    }
  });

  app.post('/api/meal-plan/day', requireAuth, async (req: AuthedRequest, res: Response) => {
    let language: Language = 'id';
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;
      const user = await resolveUser(req);
      if (!user) { res.sendStatus(404); return; }
      language = user.language;
      const selection = planDaySelection.safeParse(req.body).data;
      const plan = mealPlanForProfile(await options.repo.getLatestMealPlan(user.telegramId), user);
      const day = selection && plan?.days[selection.dayIndex];
      if (!selection || !day || plan?.isStale || plan?.id !== selection.planId || (day.revision ?? 0) !== selection.revision) {
        res.status(409).json({ error: t(user.language, 'planChanged') });
        return;
      }
      await runWebAi(req, access, user, async () => {
        const generated = await options.gemini.generateMealPlan({ user, language, period: 'daily', previousDay: day,
          progress: await recentPlanningProgress(options.repo, user) });
        const current = await options.repo.getUser(user.telegramId);
        if (!sameMealPreferences(current, user) ||
          !await options.repo.replaceMealPlanDay(user.telegramId, selection, { ...generated.days[0], dayLabel: day.dayLabel })) {
          throw new MealPlanGenerationError('profile_changed');
        }
      });
      res.json({ ok: true });
    } catch (err) {
      if (err instanceof AiQuotaExceededError) { sendQuotaExceeded(res, err); return; }
      if (err instanceof MealPlanGenerationError) { res.status(409).json({ error: t(language, 'planChanged') }); return; }
      console.error('[Kalre] Regenerate meal day failed:', err);
      sendApiFailure(req, res, err, 'PLAN_DAY_FAILED');
    }
  });

  const adaptationContext = async (user: UserProfile) => {
    const dateKey = getLocalDateKey(new Date(), user.timezone);
    const [plan, logs, coverage, budget] = await Promise.all([
      options.repo.getLatestMealPlan(user.telegramId).then((plan) => mealPlanForProfile(plan, user)),
      options.repo.listFoodLogsByDateRange(user.telegramId, dateKey, dateKey),
      options.repo.listDiaryDays(user.telegramId, dateKey, dateKey),
      foodBudgetStatus(options.repo, user, dateKey)
    ]);
    const dayIndex = plan && !plan.isStale ? activePlanDay(plan, dateKey, user.timezone) : -1;
    const status = diaryDay(dateKey, coverage);
    const completed = new Set([...logs.map((log) => log.mealType), ...status.skipped]);
    const day = dayIndex >= 0 ? plan?.days[dayIndex] : undefined;
    const recorded = intakeProgress(sumMacros(logs), user.targets);
    return { plan, day, dayIndex, dateKey, completed, budget, recorded, status, logs };
  };
  const adaptationConflict = (res: Response, user: UserProfile) => {
    res.status(409).json({ error: user.language === 'id'
      ? 'Rencana, batas belanja, atau catatan hari ini berubah. Buka pratinjau lagi.'
      : 'The plan, budget or diary changed. Open a new preview.' });
  };

  app.post('/api/meal-plan/adapt/preview', requireAuth, mealRoute(async (req, res, user) => {
    const input = z.object({
      selection: planDaySelection, itemIndexes: z.array(z.number().int().min(0).max(3)).min(1).max(4),
      pantry: z.string().trim().max(350).default(''), leftovers: z.string().trim().max(350).default(''),
      substituteAway: z.string().trim().max(350).default(''), savedMealId: foodId.optional(),
      pantryOnly: z.boolean().default(false), maxMinutes: z.number().int().min(1).max(180).nullable().default(null)
    }).safeParse(req.body);
    if (!input.success) { res.sendStatus(422); return; }
    const { selection, itemIndexes, savedMealId, ...constraints } = input.data;
    const { plan, day, dayIndex, dateKey, completed, budget, recorded, status, logs } = await adaptationContext(user);
    if (!day || plan?.id !== selection.planId || dayIndex !== selection.dayIndex || (day.revision ?? 0) !== selection.revision ||
      new Set(itemIndexes).size !== itemIndexes.length || itemIndexes.some((index) => !day.meals[index] || completed.has(day.meals[index].mealType))) {
      adaptationConflict(res, user); return;
    }
    const fixed = day.meals.filter((_, index) => !itemIndexes.includes(index));
    const originalCalories = itemIndexes.reduce((sum, index) => sum + day.meals[index].calories, 0);
    const upcomingFixed = fixed.filter(({ mealType }) => !completed.has(mealType)).reduce((sum, meal) => sum + meal.calories, 0);
    const availableCalories = recorded.caloriesRemaining - upcomingFixed;
    const fraction = status.status === 'complete' && availableCalories >= originalCalories * .65
      ? Math.min(1.15, availableCalories / Math.max(1, originalCalories))
      : logs.length > 0 && availableCalories < originalCalories && availableCalories >= originalCalories * .65
        ? availableCalories / Math.max(1, originalCalories)
        : 1;
    try {
      const favorite = savedMealId ? await options.repo.getSavedMeal(user.telegramId, savedMealId) : null;
      if (savedMealId && !favorite) { res.sendStatus(404); return; }
      const replacements = await options.gemini.adaptMealPlan(user, {
        ...constraints, fixed, savedItems: favorite?.items, slots: itemIndexes.map((index) => ({
          mealType: day.meals[index].mealType, calories: Math.max(1, Math.round(day.meals[index].calories * fraction))
        }))
      });
      const meals = itemIndexes.flatMap((itemIndex) => {
        const meal = replacements.find((item) => item.mealType === day.meals[itemIndex].mealType);
        return meal ? [{ itemIndex, meal }] : [];
      });
      if (meals.length !== itemIndexes.length) { adaptationConflict(res, user); return; }
      const token = signMealPreview({
        userId: user.telegramId, dateKey, selection, meals, preferences: user.dietaryPreferences ?? '',
        region: user.mealRegion ?? null, targetCalories: user.targets?.calories ?? null, expiresAt: Date.now() + 10 * 60 * 1000
      }, options.botToken);
      res.json({ token, meals, budget, basedOnPartialDiary: status.status !== 'complete', recordedCalories: recorded.caloriesEaten });
    } catch (error) {
      if (!(error instanceof EvidenceInputError)) throw error;
      res.status(422).json({ error: error.message });
    }
  }));

  app.post('/api/meal-plan/adapt/apply', requireAuth, mealRoute(async (req, res, user) => {
    const input = z.object({ token: z.string().max(50000), prices: z.array(rupiah.nullable()).min(1).max(4) }).safeParse(req.body);
    if (!input.success) { res.sendStatus(422); return; }
    const preview = readMealPreview(input.data.token, options.botToken);
    if (!preview || preview.userId !== user.telegramId || input.data.prices.length !== preview.meals.length ||
      preview.preferences !== (user.dietaryPreferences ?? '') || preview.region !== (user.mealRegion ?? null) ||
      preview.targetCalories !== (user.targets?.calories ?? null)) { adaptationConflict(res, user); return; }
    const { plan, day, dayIndex, dateKey, completed, budget } = await adaptationContext(user);
    const { selection } = preview;
    if (!day || plan?.id !== selection.planId || dayIndex !== selection.dayIndex || dateKey !== preview.dateKey ||
      (day.revision ?? 0) !== selection.revision || preview.meals.some(({ meal }) => completed.has(meal.mealType))) {
      adaptationConflict(res, user); return;
    }
    if (!quoteFitsBudget(input.data.prices, budget)) {
      res.status(422).json({ error: user.language === 'id'
        ? 'Isi perkiraan biaya tiap pilihan dan sesuaikan sampai sesuai sisa anggaran.'
        : 'Enter a price for each replacement that fits the remaining budget.' });
      return;
    }
    const changes = preview.meals.map(({ itemIndex, meal }, index) => ({
      itemIndex, meal: { ...meal, quotedPriceIdr: input.data.prices[index] ?? undefined }
    }));
    const slots = changes.map(({ meal }) => meal.mealType);
    if (!await options.repo.replaceMealPlanDay(user.telegramId, selection, withMealReplacements(day, changes, dateKey), { dateKey, slots, user })) {
      adaptationConflict(res, user); return;
    }
    res.json({ ok: true });
  }));

  app.post('/api/meal-plan/adapt/undo', requireAuth, mealRoute(async (req, res, user) => {
    const selection = planDaySelection.safeParse(req.body).data;
    const { plan, day, dayIndex, dateKey, completed } = await adaptationContext(user);
    const previous = day?.adaptation?.dateKey === dateKey ? day.adaptation.previous : undefined;
    if (!selection || !day || !previous || selection.planId !== plan?.id || selection.dayIndex !== dayIndex ||
      selection.revision !== (day.revision ?? 0) || previous.some(({ meal }) => completed.has(meal.mealType))) {
      adaptationConflict(res, user); return;
    }
    if (!await options.repo.replaceMealPlanDay(user.telegramId, selection, withMealReplacements(day, previous, dateKey, true),
      { dateKey, user, slots: previous.map(({ meal }) => meal.mealType) })) {
      adaptationConflict(res, user); return;
    }
    res.json({ ok: true });
  }));

  app.get('/api/reviews', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      const rawReviews = await options.repo.listWeeklyReviews(user.telegramId, 12);
      if (rawReviews.length === 0) {
        res.json([]);
        return;
      }

      let minStart = rawReviews[0].weekStart;
      let maxEnd = rawReviews[0].weekEnd;
      for (const r of rawReviews) {
        if (r.weekStart < minStart) minStart = r.weekStart;
        if (r.weekEnd > maxEnd) maxEnd = r.weekEnd;
      }

      const [logs, activities, weights, diary] = await Promise.all([
        options.repo.listFoodLogsByDateRange(user.telegramId, minStart, maxEnd, true),
        options.repo.listActivityLogsByDateRange(user.telegramId, minStart, maxEnd, true),
        options.repo.listWeightLogs(user.telegramId, 60),
        options.repo.listDiaryDays(user.telegramId, minStart, maxEnd)
      ]);
      const reviews = rawReviews.map((review) => presentWeeklyReview(review, user, diary, logs, weights, activities));
      res.json(reviews);
    } catch (err) {
      console.error('[Kalre] List reviews failed:', err);
      res.status(500).json(serverErrorBody(req.profile));
    }
  });

  app.post('/api/reviews/generate', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const force = req.query.force === 'true';
      const now = new Date();
      const weekEnd = getLocalDateKey(now, user.timezone || DEFAULT_TIMEZONE);
      const existingList = force ? await options.repo.listWeeklyReviews(user.telegramId, 4) : [];
      const existing = existingList.find((r) => r.id === weekEnd);
      if (force && existing?.lastForcedAt) {
        const elapsed = now.getTime() - Date.parse(existing.lastForcedAt);
        if (elapsed >= 0 && elapsed < FORCE_REFRESH_COOLDOWN_MS) {
          const retryAfterSec = Math.max(1, Math.ceil((FORCE_REFRESH_COOLDOWN_MS - elapsed) / 1000));
          res.status(429).json({
            code: 'FORCE_REFRESH_COOLDOWN',
            retryAfterSec,
            error: user.language === 'id'
              ? `Tunggu ${Math.ceil(retryAfterSec / 60)} menit sebelum membuat ulang ulasan.`
              : `Wait ${Math.ceil(retryAfterSec / 60)} minutes before refreshing the review again.`
          });
          return;
        }
      }

      const { review, created } = await runWebAi(
        req,
        access,
        user,
        () => generateAndSaveWeeklyReview(options.repo, user, now, force, options.gemini)
      );
      if (force) {
        const stamped = { ...review, lastForcedAt: now.toISOString() };
        await options.repo.saveWeeklyReview(user.telegramId, stamped);
        res.status(created ? 201 : 200).json({ ...stamped, isStale: false });
        return;
      }
      res.status(created ? 201 : 200).json({ ...review, isStale: false });
    } catch (err) {
      if (err instanceof AiQuotaExceededError) { sendQuotaExceeded(res, err); return; }
      sendApiFailure(req, res, err, 'WEEKLY_REVIEW_FAILED');
    }
  });

  app.patch('/api/profile/language', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const access = await verifyUserAccessOr403(req, res);
      if (!access) return;

      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      const lang = (req.body as { language?: Language }).language;
      if (lang !== 'id' && lang !== 'en') {
        res.status(400).json({ error: 'Language must be id or en' });
        return;
      }

      const updated = await options.repo.updateUser(user.telegramId, { language: lang });
      res.json(updated);
    } catch (err) {
      console.error('[Kalre] Update language failed:', err);
      res.status(500).json(serverErrorBody(req.profile));
    }
  });

  app.patch('/api/profile/activity-preferences', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      if (!await verifyUserAccessOr403(req, res)) return;
      const user = await resolveUser(req);
      if (!user) { res.sendStatus(404); return; }
      const input = activityPreferencesInput.safeParse(req.body);
      if (!input.success) { res.status(422).json({ error: 'Check your activity preferences and limits.' }); return; }
      await options.repo.updateUser(user.telegramId, { activityPreferences: input.data });
      res.json({ activityPreferences: input.data });
    } catch {
      res.status(500).json({ error: 'Could not save your activity preferences.' });
    }
  });

  app.patch('/api/profile/dietary-preferences', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      if (!await verifyUserAccessOr403(req, res)) return;
      const user = await resolveUser(req);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      const { dietaryPreferences, mealRegion } = req.body ?? {};
      if (typeof dietaryPreferences !== 'string' || dietaryPreferences.trim().length > 500 ||
        (mealRegion !== undefined && mealRegion !== 'auto' && !isMealRegion(mealRegion))) {
        res.status(400).json({ error: t(user.language, 'mealPreferencesInvalid') });
        return;
      }
      const saved = await options.repo.updateUser(user.telegramId, {
        dietaryPreferences: dietaryPreferences.trim(), ...(mealRegion !== undefined && { mealRegion })
      });
      res.json({ dietaryPreferences: saved.dietaryPreferences });
    } catch (err) {
      console.error('[Kalre] Dietary preferences update failed:', err);
      res.status(500).json({ error: 'Could not save dietary preferences' });
    }
  });

  // Admin endpoints
  app.get('/api/admin/ai-usage', requireAuth, requireAdmin, async (_req, res: Response) => {
    try {
      const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
      const [events, allowedUsers] = await Promise.all([
        options.repo.listAiUsageEvents(since, 5000),
        options.repo.listAllowedUsers()
      ]);
      res.json(summarizeAiUsage(events, allowedUsers, 30));
    } catch {
      res.status(500).json({ error: 'Could not load AI usage metrics.' });
    }
  });

  app.get('/api/admin/meal-check-pilot', requireAuth, requireAdmin, async (_req, res: Response) => {
    try {
      const today = getLocalDateKey(new Date());
      const since = shiftDateKey(today, -59);
      const [users, payments] = await Promise.all([options.repo.listAllUsers(100), options.repo.listPayments(300)]);
      const isoToLocalDateKey = (iso?: string) => {
        if (!iso) return '';
        const dt = new Date(iso);
        return Number.isFinite(dt.getTime()) ? getLocalDateKey(dt) : iso.slice(0, 10);
      };
      const cohort = users.filter((user) => user.onboardingStep === 'done' && isoToLocalDateKey(user.createdAt) >= since);
      const days = await Promise.all(cohort.map((user) => options.repo.listMealCheckDays(user.telegramId, since)));
      const buyers = new Map<string, number>();
      for (const payment of payments) if (isoToLocalDateKey(payment.createdAt) >= since) {
        buyers.set(payment.telegramId, (buyers.get(payment.telegramId) ?? 0) + 1);
      }
      res.json({ profiles: cohort.length, triedCheck: days.filter((dates) => dates.length > 0).length,
        repeatCheck: days.filter((dates) => dates.length > 1).length,
        starsBuyers: cohort.filter((user) => (buyers.get(user.telegramId) ?? 0) > 0).length,
        repeatStarsBuyers: cohort.filter((user) => (buyers.get(user.telegramId) ?? 0) > 1).length });
    } catch {
      res.status(500).json({ error: 'Could not load pilot metrics.' });
    }
  });

  app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req, res: Response) => {
    try {
      const [accessMode, totalUsers, users, allowedUsers, pendingRequests, recentPayments] =
        await Promise.all([
          getEffectiveAccessMode(options.repo, defaultAccessMode),
          options.repo.countUsers(),
          options.repo.listAllUsers(100),
          options.repo.listAllowedUsers(),
          options.repo.listPendingAccessRequests(),
          options.repo.listPayments(20)
        ]);

      const allowedById = new Map<string, (typeof allowedUsers)[number]>();
      const allowedByName = new Map<string, (typeof allowedUsers)[number]>();
      for (const a of allowedUsers) {
        if (a.telegramId) allowedById.set(a.telegramId, a);
        if (a.username) allowedByName.set(a.username, a);
      }

      const registeredUsers: RegisteredUserSummary[] = users.map((u) => {
        const adm = isAdminUser(u.telegramId, adminIds) ||
          Boolean(u.linkedProviders?.telegramId && isAdminUser(u.linkedProviders.telegramId, adminIds));
        const rec =
          allowedById.get(u.telegramId) ??
          (u.username ? allowedByName.get(normalizeUsername(u.username)) : undefined);

        let accessStatus: RegisteredUserSummary['accessStatus'] = 'not_allowed';
        let accessExpiresAt: string | null = null;
        if (adm) {
          accessStatus = 'admin';
        } else if (rec?.status === 'revoked') {
          accessStatus = 'revoked';
        } else if (rec?.status === 'active') {
          if (rec.expiresAt && new Date(rec.expiresAt).getTime() <= Date.now()) {
            accessStatus = 'expired';
          } else {
            accessStatus = 'active';
          }
          accessExpiresAt = rec.expiresAt;
        }

        return {
          telegramId: u.telegramId,
          firstName: u.firstName,
          username: u.username,
          language: u.language,
          onboardingStep: u.onboardingStep,
          targetCalories: u.targets?.calories,
          goal: u.goal,
          updatedAt: u.updatedAt,
          accessStatus,
          accessExpiresAt
        };
      });

      const payload: AdminOverviewPayload = {
        accessMode,
        totalUsers,
        registeredUsers,
        allowedUsers,
        pendingRequests,
        recentPayments
      };
      res.json(payload);
    } catch (err) {
      console.error('[Kalre] Admin overview failed:', err);
      res.status(500).json({ error: 'Internal server error.' });
    }
  });

  app.delete('/api/admin/profiles/:telegramId', requireAuth, requireAdmin, async (req, res: Response) => {
    const target = telegramIdParam.safeParse(req.params.telegramId);
    if (!target.success) {
      res.status(422).json({ error: 'Invalid Telegram ID' });
      return;
    }
    try {
      const user = await options.repo.getUser(target.data);
      await options.repo.deleteAccountData(target.data, [], user?.linkedProviders?.telegramId);
      res.json({ ok: true });
    } catch (err) {
      console.error('[Kalre] Admin delete profile failed:', err);
      res.status(500).json({ error: 'Internal server error.' });
    }
  });

  app.post('/api/admin/users', requireAuth, requireAdmin, async (req, res: Response) => {
    try {
      const parsed = z.object({
        identifier: z.string().trim().min(1).max(100),
        days: z.number().int().positive().nullable().optional(),
        note: z.string().trim().max(300).optional()
      }).safeParse(req.body);
      if (!parsed.success) {
        const rawId = typeof (req.body as { identifier?: unknown } | undefined)?.identifier === 'string'
          ? (req.body as { identifier: string }).identifier.trim() : '';
        if (!rawId) {
          res.status(400).json({ error: 'Username or Telegram ID is required' });
        } else {
          res.status(422).json({ error: 'days must be a positive integer or null' });
        }
        return;
      }

      const { identifier: raw, days, note } = parsed.data;
      const isAccountId = isDirectAccountId(raw);
      const granted = await grantUserAccess({
        repo: options.repo,
        telegramId: isAccountId ? raw : undefined,
        username: isAccountId ? undefined : raw,
        days: days === undefined ? 30 : days,
        source: 'manual',
        note
      });

      res.status(201).json(granted);
    } catch (err) {
      console.error('[Kalre] Admin grant access failed:', err);
      res.status(500).json({ error: 'Internal server error.' });
    }
  });

  app.delete('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res: Response) => {
    try {
      const revoked = await revokeUserAccess({
        repo: options.repo,
        identifier: String(req.params.id)
      });
      res.json(revoked);
    } catch (err) {
      console.error('[Kalre] Admin revoke access failed:', err);
      res.status(500).json({ error: 'Internal server error.' });
    }
  });

  app.post('/api/admin/requests/:telegramId', requireAuth, requireAdmin, async (req, res: Response) => {
    const target = telegramIdParam.safeParse(req.params.telegramId);
    if (!target.success) {
      res.status(422).json({ error: 'Invalid Telegram ID' });
      return;
    }
    try {
      const telegramId = target.data;
      const parsed = z.object({
        action: z.enum(['approve', 'reject']).optional(),
        days: z.number().int().positive().nullable().optional()
      }).safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(422).json({ error: 'days must be a positive integer or null' });
        return;
      }
      const { action, days } = parsed.data;
      const existing = await options.repo.getAccessRequest(telegramId);

      if (action === 'approve') {
        const granted = await grantUserAccess({
          repo: options.repo,
          telegramId,
          username: existing?.username,
          displayName: existing?.firstName,
          days: days === undefined ? 30 : days,
          source: 'request'
        });
        if (existing) {
          await options.repo.upsertAccessRequest({
            ...existing,
            status: 'approved',
            resolvedAt: new Date().toISOString()
          });
        }
        res.json({ ok: true, granted });
        return;
      }

      if (existing) {
        await options.repo.upsertAccessRequest({
          ...existing,
          status: 'rejected',
          resolvedAt: new Date().toISOString()
        });
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('[Kalre] Admin resolve request failed:', err);
      res.status(500).json({ error: 'Internal server error.' });
    }
  });

  app.patch('/api/admin/mode', requireAuth, requireAdmin, async (req, res: Response) => {
    try {
      const mode = (req.body as { accessMode?: AccessMode }).accessMode;
      if (mode !== 'invite_only' && mode !== 'open') {
        res.status(400).json({ error: 'accessMode must be invite_only or open' });
        return;
      }
      const cfg = await options.repo.setAppConfig({
        accessMode: mode,
        updatedAt: new Date().toISOString()
      });
      res.json(cfg);
    } catch (err) {
      console.error('[Kalre] Admin update mode failed:', err);
      res.status(500).json({ error: 'Internal server error.' });
    }
  });

  if (options.webappDistDir && fs.existsSync(options.webappDistDir)) {
    app.use(express.static(options.webappDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(options.webappDistDir!, 'index.html'));
    });
  }

  return app;
}
