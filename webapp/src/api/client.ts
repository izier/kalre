import { Capacitor } from '@capacitor/core';
import { getDeviceIdentity } from '../utils/deviceIdentity';
import type { AiQuotaStatus, AiUsageSummary, BarcodeProduct, DiaryCoverage, DiaryDay, FoodEvidence, FoodItem, GoalPace, Language, LinkedProvidersSummary, MealPlan, NutritionOverride, RepeatMealRequest, SavedMeal } from '../../../backend/src/types/domain';
export type { GoalPace } from '../../../backend/src/types/domain';
import type { IapStore, PppCatalog } from '../../../backend/src/types/billing';
import type { AccountLinkPreview } from '../../../backend/src/services/accountLink';
import type { ComponentEdit, ServingSelection } from '../../../backend/src/services/foodComponents';
import type { BudgetStatus, FoodBudget, MenuScan } from '../../../backend/src/services/mealDecisions';
import type { MealPlanPreview } from '../../../backend/src/services/mealAdaptation';
import type { CoachingOverview, CoachingSettingsView, MemoryTopic, PersonalCoaching, TrackingMode } from '../../../backend/src/types/personalCoaching';
import type { GrowthReport, TrainerInterest } from '../../../backend/src/types/growthPilot';
import type { SandboxOrder, WebPlan } from '../../../backend/src/types/webCheckout';
export type { BarcodeProduct, DiaryDay, FoodEvidence, FoodItem, MealPlan, SavedMeal, RepeatSource } from '../../../backend/src/types/domain';
export type ComponentSelection = { revision: number; edits: ComponentEdit[] };
export type DiaryEditGuard = { revision: number; editRequestId: string };
export type SplitMealConfirmation = { revision: number; servingSelection: ServingSelection; componentEdits?: ComponentEdit[] };
export type CoachingSettingsChange =
  | { kind: 'memory-consent' | 'challenge'; enabled: boolean }
  | { kind: 'memory'; topic: MemoryTopic; note: string | null }
  | { kind: 'mode'; mode: TrackingMode }
  | { kind: 'goal'; days: number | null }
  | { kind: 'reminder'; enabled: boolean; day: number; time: string };
export interface MealChoices { saved: SavedMeal[]; recent: FoodLog[]; yesterday: FoodLog[] }

export interface MacroTotals {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sugarG?: number;
}

export interface FoodLog {
  id: string;
  dateKey: string;
  loggedAt: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  items: FoodItem[];
  totals: MacroTotals;
  nutritionOverride?: NutritionOverride | null;
  multiplier: number;
  revision?: number;
  repeated?: true;
  paidIdr?: number | null;
  clarification?: string | null;
  aiNote?: string;
  planned?: PlannedEntry;
}

export interface WeightLog {
  dateKey: string;
  weightKg: number;
}

export type Goal = 'lose' | 'maintain' | 'gain';

export type ActivityPreferenceKind = 'walking' | 'running' | 'cycling' | 'strength' | 'mobility' | 'swimming';

export interface ActivityPreferences {
  preferred: ActivityPreferenceKind[];
  approved: ActivityPreferenceKind[];
  restrictions: string;
  noEquipment: boolean;
  poolAccess: boolean;
  lowImpact: boolean;
  maxMinutes: number | null;
  maxIntensity: 'low' | 'moderate' | 'high';
}

export interface ConsultMessage { id: string; role: 'user' | 'assistant'; text: string; createdAt: string }
export type PhotoDraft = { kind: 'food'; draft: FoodLog } | { kind: 'activity'; draft: ActivityLog };

export interface WeightTrend {
  averageKg: number | null;
  weeklyChangeKg: number | null;
}

export interface TargetSuggestion {
  currentCalories: number;
  proposedCalories: number;
  weeklyChangeKg: number;
  goal?: Goal;
}

export type BarcodeLookupResult =
  | { found: true; product: BarcodeProduct }
  | { found: false; code: string; promptLabelScan: true };

export type MealSuggestionResult = { basedOnPartialDiary?: boolean } & (
  | { status: 'target_met' | 'no_suggestion' }
  | { status: 'suggested'; meal: { title: string; description: string; calories: number; proteinG: number } });

export interface DailyAggregation {
  dateKey: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  targetCalories: number;
  mealsCount: number;
  caloriesBurned: number;
  activeMinutes: number;
}

export interface ActivityLog {
  id: string;
  dateKey: string;
  loggedAt: string;
  source: 'photo' | 'text' | 'plan' | 'webapp';
  name: string;
  durationMin: number;
  intensity: 'low' | 'moderate' | 'high' | null;
  caloriesBurned: number;
  reportedDurationSeconds?: number;
  activityReference?: { code: string; compendium: string; met: number } | null;
  multiplier: number;
  revision?: number;
  aiNote?: string;
  planned?: PlannedEntry;
}

export interface ActivityTotals {
  caloriesBurned: number;
  durationMin: number;
  durationSeconds?: number;
  sessionsCount: number;
}

export type QuickMealLog = FoodLog & { batchLogs?: FoodLog[]; batchRequestId?: string };
export type QuickSaveReceipt = { kind: 'food'; logs: FoodLog[] } | { kind: 'activity'; log: ActivityLog };
export type QuickSaveStatus = { state: 'missing' | 'processing' | 'retry' | 'removed' } |
  { state: 'saved'; receipt: QuickSaveReceipt };

export interface ActivityPlanItem {
  title: string;
  category: string;
  durationMin: number;
  intensity: 'low' | 'moderate' | 'high';
  estimatedCalories: number;
  description: string;
}

export interface ActivityPlanDay {
  dayLabel: string;
  revision?: number;
  isRestDay: boolean;
  activities: ActivityPlanItem[];
  totalDurationMin: number;
  totalCalories: number;
}

export interface ActivityPlan {
  id: string;
  createdAt: string;
  days: ActivityPlanDay[];
  startDateKey?: string;
  restDayIndexes?: number[];
  summaryNote: string;
  isStale?: boolean;
}

export interface PlanDaySelection {
  planId: string;
  dayIndex: number;
  revision: number;
}

export interface PlannedEntry extends PlanDaySelection {
  itemIndex: number;
}

export interface WeeklyReview {
  id: string;
  weekStart: string;
  weekEnd: string;
  summary: string;
  highlights: string[];
  improvements: string[];
  nextWeekFocus: string;
  isStale?: boolean;
  summaryMethod?: 'logged-intake-v1' | 'observed-v2' | 'ai-coaching-v3';
  language?: Language;
  coverage?: DiaryCoverage;
  stats: {
    daysLogged: number;
    consistencyPct: number;
    avgCalories: number;
    targetCalories: number;
    weightDeltaKg?: number;
    weightTrend?: WeightTrend;
    totalCaloriesBurned?: number;
    totalActiveMinutes?: number;
    workoutSessions?: number;
  };
}

export interface DailyInsight {
  headline: string;
  feedback: string;
  suggestions: string[];
  dateKey?: string;
  signature?: string;
  generatedAt?: string;
  language?: Language;
}

export interface DashboardPayload {
  user: {
    telegramId: string;
    firstName?: string;
    language: 'id' | 'en';
    goal?: Goal;
    goalPace?: GoalPace;
    weightKg?: number;
    targetWeightKg?: number | null;
    onboardingStep: string;
    dietaryPreferences?: string;
    activityPreferences?: ActivityPreferences;
    mealRegion?: string;
    timezone?: string;
    quickSetupSkipped?: boolean;
    unverifiedEmail?: boolean;
    personalCoaching?: Pick<PersonalCoaching, 'mode' | 'weeklyGoal' | 'challengeStarted'>;
    targets?: {
      method?: 'eer-2023' | 'starter-2000';
      tdee: number;
      calories: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
      fiberG: number;
    };
  };
  todayKey: string;
  todayTotals: MacroTotals;
  todayLogs: FoodLog[];
  todayActivities: ActivityLog[];
  todayActivityTotals: ActivityTotals;
  todaySignature: string;
  selectedDateKey: string;
  diaryDay?: DiaryDay;
  selectedDateTotals: MacroTotals;
  selectedDateProgress: {
    caloriesEaten: number;
    caloriesTarget: number;
    caloriesRemaining: number;
    proteinEatenG: number;
    proteinTargetG: number;
    proteinRemainingG: number;
  };
  selectedDateLogs: FoodLog[];
  selectedDateActivities: ActivityLog[];
  selectedDateActivityTotals: ActivityTotals;
  selectedDateSignature: string;
  selectedDateInsight: DailyInsight | null;
  series: DailyAggregation[];
  weights: Array<WeightLog & { averageKg: number | null }>;
  weightTrend: WeightTrend;
  targetSuggestion: TargetSuggestion | null;
  streakDays: number;
  mealPlanningRestricted: boolean;
  mealPlanningUsesCatalog: boolean;
  mealRegion: string;
  latestMealPlan: MealPlan | null;
  activeMealPlanDay?: number;
  latestActivityPlan: ActivityPlan | null;
  loggedPlanEntries?: { meal: PlannedEntry[]; activity: PlannedEntry[] };
  unloggedPlanCounts?: { meal: number; activity: number };
  reviews: WeeklyReview[];
  isAdmin: boolean;
  accessExpiresAt: string | null;
  aiQuota?: AiQuotaStatus;
}

export interface HistoryPayload {
  start: string;
  end: string;
  foodLogs: FoodLog[];
  activityLogs: ActivityLog[];
  weightLogs?: WeightLog[];
}

export type MealCheckResult = { kind: 'menu'; options: string[]; scan?: MenuScan } | {
  kind: 'meal'; id: string; dateKey: string; revision?: number; items: FoodItem[]; calories: number; proteinG: number;
  carbsG?: number; fatG?: number; fiberG?: number; sugarG?: number;
  range: { low: number; high: number } | null;
  half: MacroTotals; fit: 'over' | 'close' | 'within'; loggedCount: number; remainingCalories: number; remainingProteinG: number;
  afterCalories: number; afterProteinG: number; checkIngredients: boolean;
  basedOnPartialDiary?: boolean;
  clarification?: string | null;
  aiNote?: string;
};
export type CheckedMeal = Extract<MealCheckResult, { kind: 'meal' }>;
export interface ComparisonChoice { label: string; details?: string; priceIdr: number | null; servings?: number; available: boolean }
export interface MealComparison {
  dateKey: string;
  budget: BudgetStatus;
  targetKcal: number | null;
  targetProteinG: number | null;
  mealTargetKcal?: number;
  mealTargetProteinG?: number;
  rankedWith?: {
    priority: string;
    ceilingIdr: number | null;
    minProteinG: number | null;
    maxSugarG?: number | null;
    maxFatG?: number | null;
    maxCalories?: number | null;
    prices: (number | null)[];
    servings?: number[];
  };
  coachSummary?: string;
  choices: (ComparisonChoice & { reason?: string; estimate: CheckedMeal | null })[];
}
export interface AdaptivePreview {
  token: string;
  meals: MealPlanPreview['meals'];
  budget: BudgetStatus;
  recordedCalories: number;
  basedOnPartialDiary: boolean;
}

export interface AllowedUserRecord {
  id: string;
  telegramId?: string;
  username?: string;
  displayName?: string;
  status: 'active' | 'revoked';
  source: 'manual' | 'request' | 'stars' | 'trial' | 'iap';
  expiresAt: string | null;
  note?: string;
  updatedAt: string;
}

export interface AccessRequestRecord {
  telegramId: string;
  username?: string;
  firstName?: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
}

export interface PaymentRecord {
  id: string;
  telegramId: string;
  username?: string;
  currency: 'XTR';
  amount: number;
  daysGranted: number;
  createdAt: string;
}

export interface RegisteredUserSummary {
  telegramId: string;
  firstName?: string;
  username?: string;
  language: 'id' | 'en';
  onboardingStep: string;
  targetCalories?: number;
  goal?: string;
  updatedAt: string;
  accessStatus: 'admin' | 'active' | 'expired' | 'revoked' | 'not_allowed';
  accessExpiresAt: string | null;
}

export interface AdminOverviewPayload {
  accessMode: 'invite_only' | 'open';
  totalUsers: number;
  registeredUsers: RegisteredUserSummary[];
  allowedUsers: AllowedUserRecord[];
  pendingRequests: AccessRequestRecord[];
  recentPayments: PaymentRecord[];
}

export interface MealCheckPilot { profiles: number; triedCheck: number; repeatCheck: number; starsBuyers: number; repeatStarsBuyers: number }

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? (Capacitor.isNativePlatform() ? 'https://kalre.web.app' : '')).replace(/\/$/, '');
let browserToken: (() => Promise<string>) | undefined;
let appCheckTokenReader: (() => Promise<string>) | undefined;
let sessionVersion = 0;
let budgetVersion = 0;

export function setAppCheckTokenReader(reader?: () => Promise<string>) {
  appCheckTokenReader = reader;
}
const pendingBudgetReads = new Map<string, Promise<BudgetStatus>>();

function invalidateBudgetReads() {
  budgetVersion++;
  pendingBudgetReads.clear();
}

export function setBrowserToken(readToken?: () => Promise<string>) {
  sessionVersion++;
  browserToken = readToken;
  invalidateBudgetReads();
}

export interface AccountStatus {
  profileReady: boolean;
  language?: 'id' | 'en';
  allowed: boolean;
  expiresAt: string | null;
  source: AllowedUserRecord['source'] | 'guest' | null;
  reason: 'not_allowed' | 'expired' | 'revoked' | null;
  isGuest?: boolean;
  tier?: 'guest' | 'free' | 'paid';
  unverifiedEmail?: boolean;
  quickSetupSkipped?: boolean;
  aiQuota?: AiQuotaStatus;
}

export interface BillingSummary {
  account: 'email' | 'telegram';
  displayName: string;
  username?: string;
  linkedProviders?: LinkedProvidersSummary | null;
  status: Pick<AccountStatus, 'allowed' | 'expiresAt' | 'source'>;
  sandboxAvailable: boolean;
  pppCatalog?: PppCatalog;
  iapAvailable?: boolean;
  starsPass?: { amount: number; days: number };
  iapReceipts?: Array<{
    id: string;
    store: IapStore;
    productId: string;
    plan: WebPlan;
    currency: string;
    amountMinor: number;
    status: string;
    expiresAt: string;
    verifiedAt: string;
  }>;
  receipts: { id: string; currency: 'XTR'; amount: number; daysGranted: number; createdAt: string }[];
}

export interface PassiveSyncPayload {
  activities: Array<{
    source: 'health_connect' | 'healthkit';
    externalId: string;
    dateKey?: string;
    loggedAt?: string;
    name: string;
    durationMinutes: number;
    caloriesBurned: number;
    intensity?: 'low' | 'moderate' | 'high';
  }>;
  weights: Array<{
    source: 'health_connect' | 'healthkit';
    externalId: string;
    dateKey?: string;
    loggedAt?: string;
    weightKg: number;
  }>;
}

export interface PassiveSyncSummary {
  syncedActivities: number;
  duplicateActivities: number;
  syncedWeights: number;
  duplicateWeights: number;
}

export interface AccountLinksPayload {
  accountId: string;
  currentProvider: 'telegram' | 'firebase';
  currentEmail?: string | null;
  currentSignInProvider?: string | null;
  canUnlinkTelegram?: boolean;
  canUnlinkFirebase?: boolean;
  linkedProviders: LinkedProvidersSummary | null;
  providers: Array<{
    provider: 'telegram' | 'firebase';
    email?: string;
    signInProvider?: string;
    username?: string;
    linkedAt: string;
  }>;
}

export interface AccountLinkChallenge {
  challenge: string;
  proof: string;
  code: string;
  expiresAt: number;
  telegramUrl: string;
}

export type TelegramLinkPreviewResult =
  | { status: 'pending' | 'denied' | 'expired' }
  | { status: 'already_linked' | 'conflict_other_account' | 'revoked'; message: string }
  | { status: 'ready'; preview: AccountLinkPreview; telegramUsername?: string };

export interface FirebaseLinkPreviewResult {
  status: 'ready';
  preview: AccountLinkPreview;
  firebase: { email?: string; signInProvider?: string };
}
type SandboxReceipt = Omit<SandboxOrder, 'owner'>;
type DraftRequest = { requestId: string; draftOwner: string };

export interface WebProfileInput {
  firstName: string;
  language: 'id' | 'en';
  timezone: string;
  gender: 'male' | 'female';
  age: number;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number | null;
  activityLevel: 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
  goal: Goal;
  goalPace?: GoalPace;
  dietaryPreferences?: string;
}

export interface QuickSetupInput {
  firstName?: string;
  language?: 'id' | 'en';
  timezone?: string;
  goal: Goal;
  weightKg: number;
  heightCm: number;
}

export interface SkippedSetupInput {
  skipped: true;
  firstName?: string;
  language?: 'id' | 'en';
  timezone?: string;
}

export type OnboardPayload = WebProfileInput | QuickSetupInput | SkippedSetupInput;

export interface TelegramLoginChallenge {
  challenge: string;
  proof: string;
  code: string;
  expiresAt: number;
  telegramUrl: string;
}

export class ApiError extends Error {
  constructor(message: string, readonly code?: string, readonly reason?: string, readonly status?: number) { super(message); }
}

export function getTelegramInitData(): string {
  const w = window as unknown as {
    Telegram?: { WebApp?: { initData?: string } };
  };
  return w.Telegram?.WebApp?.initData ||
    new URLSearchParams(window.location.hash.slice(1)).get('tgWebAppData') || '';
}

async function requestIdentity() {
  const initData = getTelegramInitData();
  const token = !initData && browserToken ? await browserToken() : '';
  return { initData, token };
}

export const GUEST_AI_LIMIT_EVENT = 'kalre:guest-ai-limit';

async function request<T>(path: string, init?: RequestInit, identity?: Awaited<ReturnType<typeof requestIdentity>>): Promise<T> {
  const { initData, token } = identity ?? await requestIdentity();
  const [device, appCheckToken] = await Promise.all([
    getDeviceIdentity().catch(() => ({ token: '', fingerprint: '' })),
    appCheckTokenReader ? appCheckTokenReader().catch(() => '') : Promise.resolve('')
  ]);
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(initData ? { 'X-Telegram-Init-Data': initData } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(device.token ? { 'X-Device-Token': device.token } : {}),
      ...(device.fingerprint ? { 'X-Device-Fingerprint': device.fingerprint } : {}),
      ...(appCheckToken ? { 'X-Firebase-AppCheck': appCheckToken } : {}),
      ...(init?.headers ?? {})
    }
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string; code?: string; reason?: string };
    if (typeof window !== 'undefined' && (err.code === 'GUEST_AI_LIMIT_REACHED' || err.code === 'GUEST_AI_DISABLED')) {
      window.dispatchEvent(new CustomEvent(GUEST_AI_LIMIT_EVENT, { detail: { code: err.code, message: err.error } }));
    }
    throw new ApiError(err.error || `Request failed (${res.status})`, err.code, err.reason, res.status);
  }
  if (init?.method && init.method !== 'GET' &&
    /^\/api\/(?:food-budget$|logs(?:\/|$)|quick-logs\/food\/|meal-check\/[^/]+\/log$|repeat-meal$)/.test(path)) {
    invalidateBudgetReads();
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

async function getFoodBudget(signal?: AbortSignal, dateKey?: string): Promise<BudgetStatus> {
  const session = sessionVersion;
  const identity = await requestIdentity();
  signal?.throwIfAborted();
  const abortIfSignedOut = () => {
    if (session !== sessionVersion) throw new DOMException('Account changed', 'AbortError');
  };
  abortIfSignedOut();
  const path = dateKey ? `/api/food-budget?date=${encodeURIComponent(dateKey)}` : '/api/food-budget';
  const key = JSON.stringify([session, identity.initData, identity.token, path]);
  const version = budgetVersion;
  let pending = pendingBudgetReads.get(key);
  if (!pending) {
    pending = request<BudgetStatus>(path, { cache: 'no-store' }, identity).finally(() => {
      if (pendingBudgetReads.get(key) === pending) pendingBudgetReads.delete(key);
    });
    pendingBudgetReads.set(key, pending);
  }
  const budget = await (signal ? new Promise<BudgetStatus>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    pending.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  }) : pending);
  signal?.throwIfAborted();
  abortIfSignedOut();
  return version === budgetVersion ? budget : getFoodBudget(signal, dateKey);
}

export const api = {
  upgradeGuestAccount: () => request<{ ok: boolean; isGuest: boolean; tier: string; uid: string; allowed: boolean; expiresAt: string | null }>(
    '/api/account/guest-upgrade',
    { method: 'POST', body: '{}' }
  ),
  mergeGuestAccount: (guestIdToken: string) => request<{ ok: boolean; merged: { foodLogs: number; activityLogs: number; weightLogs: number; savedMeals: number } }>(
    '/api/account/guest-merge',
    { method: 'POST', body: JSON.stringify({ guestIdToken }) }
  ),
  getAdminAiUsage: () => request<AiUsageSummary>('/api/admin/ai-usage'),
  getMealCheckPilot: () => request<MealCheckPilot>('/api/admin/meal-check-pilot'),
  checkMeal: (input: { text: string; context?: string } | { imageBase64: string }, dateKey: string) => request<MealCheckResult>('/api/meal-check', {
    method: 'POST', body: JSON.stringify({ ...input, dateKey })
  }),
  logCheckedMeal: (id: string, portion: 1 | 0.5 | ComponentSelection | SplitMealConfirmation,
    review: { dateKey: string; revision: number; paidIdr?: number }) => request<FoodLog>(`/api/meal-check/${encodeURIComponent(id)}/log`, {
    method: 'POST', body: JSON.stringify({ ...review, ...(typeof portion === 'number' ? { portion } : portion) })
  }),
  getFoodBudget,
  saveFoodBudget: (limits: FoodBudget) => request<BudgetStatus>('/api/food-budget', { method: 'PUT', body: JSON.stringify(limits) }),
  savePaidAmount: (id: string, paidIdr: number | null, guard?: DiaryEditGuard) => request<FoodLog>(`/api/logs/${encodeURIComponent(id)}/paid`, {
    method: 'PATCH', body: JSON.stringify({ paidIdr, ...guard })
  }),
  compareMeals: (
    choices: ComparisonChoice[],
    requestId: string,
    menuContext: string | undefined,
    options: {
      dateKey: string;
      priority?: string;
      ceilingIdr?: number | null;
      minProteinG?: number | null;
      maxSugarG?: number | null;
      maxFatG?: number | null;
      maxCalories?: number | null;
    }
  ) => request<MealComparison>('/api/meal-comparison', {
    method: 'POST',
    body: JSON.stringify({
      choices,
      requestId,
      dateKey: options.dateKey,
      ...(menuContext ? { menuContext } : {}),
      ...(options?.priority ? { priority: options.priority } : {}),
      ...(options?.ceilingIdr !== undefined ? { ceilingIdr: options.ceilingIdr } : {}),
      ...(options?.minProteinG !== undefined ? { minProteinG: options.minProteinG } : {}),
      ...(options?.maxSugarG !== undefined ? { maxSugarG: options.maxSugarG } : {}),
      ...(options?.maxFatG !== undefined ? { maxFatG: options.maxFatG } : {}),
      ...(options?.maxCalories !== undefined ? { maxCalories: options.maxCalories } : {})
    })
  }),
  refineMealCheck: (id: string, detail: string, dateKey: string, revision: number) => request<CheckedMeal>(
    `/api/meal-check/${encodeURIComponent(id)}/refine`, { method: 'POST', body: JSON.stringify({ detail, dateKey, revision }) }),
  searchMealComponents: (query: string) => request<{ matches: { name: string; source: 'TKPI' | 'USDA' | 'Kalre' }[] }>(
    `/api/meal-components/catalog?q=${encodeURIComponent(query)}`),
  referenceMealComponent: (query: string, grams: number) => request<{ item: FoodItem | null }>('/api/meal-components/reference', {
    method: 'POST', body: JSON.stringify({ query, grams })
  }),
  editMealComponents: (id: string, selection: ComponentSelection & { replaceManualTotals?: true; editRequestId?: string }) => request<FoodLog>(`/api/logs/${encodeURIComponent(id)}/components`, {
    method: 'PATCH', body: JSON.stringify(selection)
  }),
  getMealChoices: (date: string, signal?: AbortSignal) =>
    request<MealChoices>(`/api/saved-meals?date=${encodeURIComponent(date)}`, { signal }),
  pinMeal: (logId: string, name: string, vendor: string) => request<SavedMeal>('/api/saved-meals', {
    method: 'POST', body: JSON.stringify({ logId, name, vendor })
  }),
  editSavedMeal: (id: string, payload: { name: string; vendor: string; mealType: FoodLog['mealType'];
    expectedUpdatedAt: string; components?: ComponentSelection; replaceManualTotals?: true }) =>
    request<SavedMeal>(`/api/saved-meals/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteSavedMeal: (id: string) => request<void>(`/api/saved-meals/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  repeatMeal: (payload: RepeatMealRequest) => request<FoodLog>('/api/repeat-meal', {
    method: 'POST', body: JSON.stringify(payload)
  }),
  saveDiaryDay: ({ dateKey, ...payload }: DiaryDay) => request<DiaryDay>(`/api/diary-days/${encodeURIComponent(dateKey)}`, {
    method: 'PUT', body: JSON.stringify(payload)
  }),
  createTelegramLogin: (signal?: AbortSignal) => request<TelegramLoginChallenge>('/api/telegram-login/challenge', { method: 'POST', signal }),
  exchangeTelegramLogin: ({ challenge, proof }: TelegramLoginChallenge, signal?: AbortSignal) =>
    request<{ status: 'pending' | 'denied' | 'expired' | 'signed_in' }>('/api/telegram-login/exchange', {
      method: 'POST', body: JSON.stringify({ challenge, proof }), signal
    }),
  getTelegramBrowserSession: () => request<{ signedIn: boolean }>('/api/telegram-login/session'),
  logoutTelegramBrowser: () => request<{ signedIn: false }>('/api/telegram-login/logout', { method: 'POST' }),
  getAccount: () => request<AccountStatus>('/api/account'),
  getAccountLinks: (signal?: AbortSignal) => request<AccountLinksPayload>('/api/account/links', { signal }),
  createTelegramLinkChallenge: () => request<AccountLinkChallenge>('/api/account/link/telegram/challenge', { method: 'POST' }),
  previewTelegramLink: (challenge: string, proof: string) =>
    request<TelegramLinkPreviewResult>('/api/account/link/telegram/preview', { method: 'POST', body: JSON.stringify({ challenge, proof }) }),
  confirmTelegramLink: (challenge: string, proof: string, keepProfileFrom: 'primary' | 'secondary') =>
    request<{ ok: true; canonicalAccountId: string; accessExpiresAt: string | null }>('/api/account/link/telegram/confirm', {
      method: 'POST', body: JSON.stringify({ challenge, proof, keepProfileFrom })
    }),
  previewFirebaseLink: (idToken: string) =>
    request<FirebaseLinkPreviewResult>('/api/account/link/firebase/preview', { method: 'POST', body: JSON.stringify({ idToken }) }),
  confirmFirebaseLink: (idToken: string, keepProfileFrom: 'primary' | 'secondary') =>
    request<{ ok: true; canonicalAccountId: string; accessExpiresAt: string | null }>('/api/account/link/firebase/confirm', {
      method: 'POST', body: JSON.stringify({ idToken, keepProfileFrom })
    }),
  unlinkProvider: (provider: 'telegram' | 'firebase') =>
    request<{ ok: true }>(`/api/account/links/${encodeURIComponent(provider)}`, { method: 'DELETE' }),
  deleteAccount: () =>
    request<{ ok: true }>('/api/account', { method: 'DELETE', body: JSON.stringify({ confirm: 'DELETE' }) }),
  getBilling: (signal?: AbortSignal) => request<BillingSummary>('/api/billing', { signal }),
  getSandboxOrders: () => request<{ sandbox: true; orders: SandboxReceipt[]; simulatedAccessUntil: string | null }>('/api/billing/sandbox'),
  startSandboxOrder: (plan: WebPlan, requestId: string) => request<SandboxReceipt>('/api/billing/sandbox', {
    method: 'POST', body: JSON.stringify({ plan, requestId })
  }),
  refreshSandboxOrder: (id: string) => request<SandboxReceipt>(`/api/billing/sandbox/${encodeURIComponent(id)}/status`, { method: 'POST' }),
  claimGrowthVisit: (id: string) => request<void>('/api/growth/claim', { method: 'POST', body: JSON.stringify({ id }) }),
  getGrowthReport: () => request<GrowthReport>('/api/admin/growth'),
  getTrainerInterest: (signal?: AbortSignal) => request<{ interest: TrainerInterest | null }>('/api/trainer-pilot/interest', { signal }),
  setTrainerInterest: (interest: TrainerInterest | null) => request<{ interest: TrainerInterest | null }>('/api/trainer-pilot/interest',
    interest ? { method: 'PUT', body: JSON.stringify(interest) } : { method: 'DELETE' }),
  onboard: (profile: OnboardPayload) => request<{ ok: true }>('/api/profile/onboard', {
    method: 'POST', body: JSON.stringify(profile)
  }),
  lookupBarcode: (code: string) =>
    request<BarcodeLookupResult>(`/api/barcode/${encodeURIComponent(code.trim())}`),
  scanNutritionLabel: (code: string, payload: { imageBase64: string; mimeType?: 'image/jpeg' | 'image/png' | 'image/webp' }) =>
    request<{ found: true; product: BarcodeProduct }>(`/api/barcode/${encodeURIComponent(code.trim())}/label`, {
      method: 'POST', body: JSON.stringify(payload)
    }),
  logBarcode: (payload: {
    code: string;
    servings?: number;
    grams?: number;
    mealType?: 'breakfast' | 'lunch' | 'dinner' | 'snack';
    dateKey?: string;
  }) =>
    request<QuickMealLog>('/api/logs/barcode', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  consult: (question: string) => request<{ answer: string }>('/api/consult', {
    method: 'POST', body: JSON.stringify({ question })
  }),
  getConsultHistory: (signal?: AbortSignal) => request<{ messages: ConsultMessage[] }>('/api/consult', { signal }),
  estimateFoodPhoto: (imageBase64: string, dateKey: string, caption?: string) => request<FoodLog>('/api/logs/photo', {
    method: 'POST', body: JSON.stringify({ imageBase64, dateKey, caption })
  }),
  confirmFoodPhoto: (id: string, selection?: ComponentSelection) => request<FoodLog>(`/api/logs/${encodeURIComponent(id)}/confirm-photo`, {
    method: 'POST', body: selection && JSON.stringify(selection)
  }),
  estimateLogPhoto: (imageBase64: string, dateKey: string, draft?: DraftRequest) => request<PhotoDraft>('/api/logs/photo/auto', {
    method: 'POST', body: JSON.stringify({ imageBase64, dateKey, ...draft })
  }),
  confirmActivityPhoto: (id: string) => request<ActivityLog>(`/api/activities/${encodeURIComponent(id)}/confirm-photo`, { method: 'POST' }),
  setActivityPreferences: (preferences: ActivityPreferences) => request('/api/profile/activity-preferences', {
    method: 'PATCH', body: JSON.stringify(preferences)
  }),
  getDashboard: (days = 7, date?: string) =>
    request<DashboardPayload>(`/api/dashboard?days=${days}${date ? `&date=${date}` : ''}`),
  getHistory: (start?: string, end?: string, signal?: AbortSignal) => {
    const qs = new URLSearchParams();
    if (start) qs.set('start', start);
    if (end) qs.set('end', end);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<HistoryPayload>(`/api/history${suffix}`, { signal });
  },
  logFoodText: (
    text: string,
    mealType?: 'breakfast' | 'lunch' | 'dinner' | 'snack',
    dateKey?: string,
    draft?: DraftRequest,
    reference?: { query: string; grams: number }
  ) =>
    request<QuickMealLog>('/api/logs', {
      method: 'POST',
      body: JSON.stringify({ text, ...(mealType ? { mealType } : {}), ...(dateKey ? { dateKey } : {}), ...draft,
        ...(reference && { reference }) })
    }),
  updateFoodLog: (
    logId: string,
    payload: {
      mealType?: 'breakfast' | 'lunch' | 'dinner' | 'snack';
      scaleMultiplier?: number;
      correction?: string;
      items?: FoodItem[];
      totals?: MacroTotals;
      manualTotals?: MacroTotals;
      restoreOriginalTotals?: true;
      replaceManualTotals?: true;
    } & Partial<DiaryEditGuard>
  ) =>
    request<FoodLog>(`/api/logs/${logId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),
  scaleFoodLog: (logId: string, multiplier: number) =>
    request<FoodLog>(`/api/logs/${logId}/scale`, {
      method: 'PATCH',
      body: JSON.stringify({ multiplier })
    }),
  updateFoodMealType: (logId: string, mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack') =>
    request<FoodLog>(`/api/logs/${logId}/meal-type`, {
      method: 'PATCH',
      body: JSON.stringify({ mealType })
    }),
  deleteFoodLog: (logId: string, pendingOnly = false) =>
    request<{ ok: boolean }>(`/api/logs/${encodeURIComponent(logId)}${pendingOnly ? '?draft=1' : ''}`, { method: 'DELETE' }),
  logActivityText: (text: string, dateKey?: string, draft?: DraftRequest) =>
    request<ActivityLog>('/api/activities', {
      method: 'POST',
      body: JSON.stringify({ text, ...(dateKey ? { dateKey } : {}), ...draft })
    }),
  quickSaveStatus: (kind: QuickSaveReceipt['kind'], requestId: string) =>
    request<QuickSaveStatus>(`/api/quick-logs/${kind}/${encodeURIComponent(requestId)}`),
  undoMealBatch: (requestId: string, entries: { id: string; revision: number }[]) =>
    request<void>(`/api/quick-logs/food/${encodeURIComponent(requestId)}`, { method: 'DELETE', body: JSON.stringify({ entries }) }),
  logPlannedMeal: (planned: PlannedEntry, dateKey: string) =>
    request<FoodLog>('/api/logs', { method: 'POST', body: JSON.stringify({ planned, dateKey }) }),
  logPlannedActivity: (planned: PlannedEntry, dateKey: string) =>
    request<ActivityLog>('/api/activities', {
      method: 'POST',
      body: JSON.stringify({ planned, dateKey })
    }),
  updateActivityLog: (
    activityId: string,
    payload: {
      deltaMin?: number;
      durationMin?: number;
      intensity?: 'low' | 'moderate' | 'high';
      name?: string;
      caloriesBurned?: number;
      correction?: string;
    } & Partial<DiaryEditGuard>
  ) =>
    request<ActivityLog>(`/api/activities/${activityId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),
  deleteActivityLog: (activityId: string) =>
    request<{ ok: boolean }>(`/api/activities/${activityId}`, { method: 'DELETE' }),
  generateActivityPlan: (restDayIndexes?: number[]) =>
    request<ActivityPlan>('/api/activity-plan', { method: 'POST', body: JSON.stringify({ restDayIndexes }) }),
  regenerateActivityDay: (selection: PlanDaySelection) =>
    request<{ ok: true }>('/api/activity-plan/day', { method: 'POST', body: JSON.stringify(selection) }),
  logWeight: (weightKg: number) =>
    request<WeightLog>('/api/weight', { method: 'POST', body: JSON.stringify({ weightKg }) }),
  setGoal: (goal: Goal, targetWeightKg?: number | null, goalPace?: GoalPace) =>
    request('/api/profile/goal', { method: 'PATCH', body: JSON.stringify({ goal, targetWeightKg, ...(goalPace ? { goalPace } : {}) }) }),
  setDietaryPreferences: (dietaryPreferences: string, mealRegion: string) =>
    request('/api/profile/dietary-preferences', { method: 'PATCH', body: JSON.stringify({ dietaryPreferences, mealRegion }) }),
  reviewTargetSuggestion: ({ currentCalories, proposedCalories }: TargetSuggestion, action: 'apply' | 'keep') =>
    request('/api/profile/target-suggestion', {
      method: 'POST', body: JSON.stringify({ currentCalories, proposedCalories, action })
    }),
  suggestMeal: () => request<MealSuggestionResult>('/api/meal-suggestion', { method: 'POST' }),
  getInsight: (date?: string, force = false) =>
    request<DailyInsight>(
      `/api/insight${date || force ? `?${new URLSearchParams({ ...(date ? { date } : {}), ...(force ? { force: 'true' } : {}) }).toString()}` : ''}`
    ),
  generateMealPlan: (period: 'daily' | 'weekly', requestId?: string) =>
    request<MealPlan>('/api/meal-plan', { method: 'POST', body: JSON.stringify({ period, requestId }) }),
  regenerateMealDay: (selection: PlanDaySelection) =>
    request<{ ok: true }>('/api/meal-plan/day', { method: 'POST', body: JSON.stringify(selection) }),
  previewMealAdaptation: (input: { selection: PlanDaySelection; itemIndexes: number[]; pantry: string;
    leftovers: string; substituteAway?: string; savedMealId?: string; pantryOnly: boolean; maxMinutes: number | null }) =>
    request<AdaptivePreview>('/api/meal-plan/adapt/preview', { method: 'POST', body: JSON.stringify(input) }),
  applyMealAdaptation: (token: string, prices: (number | null)[]) =>
    request('/api/meal-plan/adapt/apply', { method: 'POST', body: JSON.stringify({ token, prices }) }),
  undoMealAdaptation: (selection: PlanDaySelection) =>
    request('/api/meal-plan/adapt/undo', { method: 'POST', body: JSON.stringify(selection) }),
  generateWeeklyReview: (force = false) =>
    request<WeeklyReview>(force ? '/api/reviews/generate?force=true' : '/api/reviews/generate', { method: 'POST' }),
  getCoaching: (signal?: AbortSignal) => request<CoachingOverview>('/api/coaching', { signal }),
  getCoachingSettings: (signal?: AbortSignal) => request<CoachingSettingsView>('/api/coaching/settings', { signal }),
  updateCoachingSettings: (change: CoachingSettingsChange) => request<CoachingSettingsView>('/api/coaching/settings', {
    method: 'PATCH', body: JSON.stringify(change)
  }),
  decideCoachingAction: (state: 'accepted' | 'skipped', expected: string) => request<CoachingOverview>('/api/coaching/action', {
    method: 'PUT', body: JSON.stringify({ state, expected })
  }),
  saveCoachingLunch: () => request<CoachingOverview>('/api/coaching/lunch', { method: 'PUT' }),
  setLanguage: (language: 'id' | 'en') =>
    request('/api/profile/language', { method: 'PATCH', body: JSON.stringify({ language }) }),

  getAdminOverview: () => request<AdminOverviewPayload>('/api/admin/overview'),
  grantAdminUser: (identifier: string, days: number | null, note?: string) =>
    request<AllowedUserRecord>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({ identifier, days, note })
    }),
  revokeAdminUser: (id: string) =>
    request<AllowedUserRecord>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  deleteRegisteredUser: (telegramId: string) =>
    request<{ ok: boolean }>(`/api/admin/profiles/${encodeURIComponent(telegramId)}`, {
      method: 'DELETE'
    }),
  resolveAccessRequest: (telegramId: string, action: 'approve' | 'reject', days?: number | null) =>
    request<{ ok: boolean }>(`/api/admin/requests/${telegramId}`, {
      method: 'POST',
      body: JSON.stringify({ action, days })
    }),
  setAccessMode: (accessMode: 'invite_only' | 'open') =>
    request<{ accessMode: 'invite_only' | 'open' }>('/api/admin/mode', {
      method: 'PATCH',
      body: JSON.stringify({ accessMode })
    }),
  getPppPlans: (country?: string, timezone?: string) => {
    const qs = new URLSearchParams();
    if (country) qs.set('country', country);
    if (timezone) qs.set('timezone', timezone);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<PppCatalog>(`/api/billing/plans${suffix}`);
  },
  verifyIapPurchase: (payload: {
    store: IapStore;
    productId: string;
    transactionId: string;
    purchaseToken?: string;
    countryCode?: string;
  }) =>
    request<{ status: Pick<AccountStatus, 'allowed' | 'expiresAt' | 'source'> }>('/api/billing/iap/verify', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  syncPassiveHealth: (payload: PassiveSyncPayload) =>
    request<PassiveSyncSummary>('/api/sync/passive', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
};
