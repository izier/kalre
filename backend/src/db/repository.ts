import type {
  AccessRequestRecord,
  AccountLinkRecord,
  AccountProvider,
  ActivityLog,
  ActivityPlan,
  ActivityPlanDay,
  AiCacheEntry,
  AiQuotaRecord,
  AiUsageEvent,
  AllowedUserRecord,
  AppConfigRecord,
  BarcodeProduct,
  ChatMessage,
  DailyInsight,
  DiaryDay,
  FoodLog,
  LinkedProvidersSummary,
  MealPlan,
  MealPlanDay,
  PaymentRecord,
  PlanDaySelection,
  PlannedEntry,
  RepeatMealRequest,
  SavedMeal,
  UserProfile,
  WeeklyReview,
  WeightLog
} from '../types/domain.js';
import type { TelegramBrowserSession, TelegramLoginChallenge, TelegramLoginDecision, TelegramLoginStatus } from '../services/telegramBrowserLogin.js';
import type { AccountLinkChallenge, AccountLinkDecision } from '../services/accountLink.js';
import type { MealDayGuard } from '../services/mealAdaptation.js';
import type { SandboxOrder } from '../types/webCheckout.js';
import type { IapReceiptRecord, IapStore } from '../types/billing.js';
import type { GrowthReport, GrowthVisit } from '../types/growthPilot.js';
import type { QuickLogChange, QuickLogReceipt, QuickLogRecord } from '../services/quickLog.js';
import type { MealPlanGenerationChange, MealPlanGenerationState } from '../services/mealPlanGeneration.js';

export type NutritionPlanUpdate = Pick<UserProfile, 'goal' | 'goalPace' | 'targetWeightKg' | 'targets' | 'targetUpdatedAt' | 'targetReviewDismissedUntil'>;
export type CoachingUpdate = Pick<Partial<UserProfile>, 'personalCoaching' | 'reminders'>;
export type ResumableLog = { kind: 'food'; draft: FoodLog } | { kind: 'activity'; draft: ActivityLog };
export type ResumableLogInput = { kind: 'food'; draft: Omit<FoodLog, 'id'> } | { kind: 'activity'; draft: Omit<ActivityLog, 'id'> };

export interface AccountMergeInput {
  canonicalAccountId: string;
  absorbedAccountId: string;
  linkedProviders: LinkedProvidersSummary;
  links: AccountLinkRecord[];
  mergedAccess: AllowedUserRecord | null;
  mergedQuota: AiQuotaRecord;
  trialClaimIds: string[];
}

export function matchesNutritionPlan(current: UserProfile | undefined, expected: UserProfile): boolean {
  return Boolean(current && current.onboardingStep === 'done' && current.goal === expected.goal &&
    current.goalPace === expected.goalPace &&
    current.age === expected.age && current.gender === expected.gender && current.heightCm === expected.heightCm &&
    current.activityLevel === expected.activityLevel && current.targetWeightKg === expected.targetWeightKg &&
    current.weightKg === expected.weightKg && current.targets?.calories === expected.targets?.calories &&
    current.targets?.tdee === expected.targets?.tdee && current.targets?.method === expected.targets?.method &&
    current.targetUpdatedAt === expected.targetUpdatedAt &&
    current.targetReviewDismissedUntil === expected.targetReviewDismissedUntil &&
    current.diaryRevision === expected.diaryRevision && current.timezone === expected.timezone);
}

export function updatedPlanDays<Day extends { revision?: number }>(
  plan: { id: string; days: Day[] } | undefined,
  selection: PlanDaySelection,
  day: Day
): Day[] | null {
  const previous = plan?.days[selection.dayIndex];
  if (!plan || plan.id !== selection.planId || !previous || (previous.revision ?? 0) !== selection.revision) return null;
  return plan.days.map((entry, index) => index === selection.dayIndex ? { ...day, revision: selection.revision + 1 } : entry);
}

export interface KalreRepository {
  getUser(telegramId: string): Promise<UserProfile | null>;
  upsertUser(user: UserProfile): Promise<UserProfile>;
  createWebProfile(user: UserProfile, firstWeight?: WeightLog): Promise<boolean>;
  updateUser(telegramId: string, patch: Partial<UserProfile>): Promise<UserProfile>;
  updateNutritionPlan(user: UserProfile, changes: NutritionPlanUpdate): Promise<boolean>;
  updateCoaching(telegramId: string, change: (user: UserProfile) => CoachingUpdate | null): Promise<UserProfile | null>;
  listUsersWithRemindersEnabled(): Promise<UserProfile[]>;
  listUsersWithWeeklyReminders(): Promise<UserProfile[]>;
  listAllUsers(limit?: number): Promise<UserProfile[]>;
  deleteUser(telegramId: string): Promise<void>;
  countUsers(): Promise<number>;

  createFoodLog(telegramId: string, log: Omit<FoodLog, 'id'>, idempotencyKey?: string): Promise<FoodLog>;
  getResumableLog(telegramId: string, key: string): Promise<ResumableLog | null | undefined>;
  createResumableLog(telegramId: string, key: string, input: ResumableLogInput): Promise<ResumableLog | null>;
  transactQuickLog<T>(owner: string, key: string,
    update: (record: QuickLogRecord | undefined, receipt: QuickLogReceipt | null) => QuickLogChange<T>): Promise<T | null>;
  createPlannedFoodLog(telegramId: string, log: Omit<FoodLog, 'id'> & { planned: PlannedEntry }, key: string): Promise<FoodLog | null>;
  getFoodLog(telegramId: string, logId: string): Promise<FoodLog | null>;
  listMealCheckDays(telegramId: string, since: string): Promise<string[]>;
  updateFoodLog(telegramId: string, logId: string, patch: Partial<FoodLog>): Promise<FoodLog>;
  mutateFoodLog(telegramId: string, logId: string, change: (log: FoodLog) => Partial<FoodLog> | null): Promise<FoodLog | null>;
  confirmMealCheck(telegramId: string, logId: string, portion: 1 | 0.5, dateKey: string): Promise<FoodLog | null>;
  deleteFoodLog(telegramId: string, logId: string, pendingOnly?: boolean): Promise<void>;
  listFoodLogsByDateRange(
    telegramId: string,
    startDateKey: string,
    endDateKey: string,
    confirmedOnly?: boolean
  ): Promise<FoodLog[]>;
  listAllFoodLogDateKeys(telegramId: string): Promise<string[]>;
  listSavedMeals(telegramId: string): Promise<SavedMeal[]>;
  getSavedMeal(telegramId: string, id: string): Promise<SavedMeal | null>;
  putSavedMeal(telegramId: string, meal: SavedMeal, expectedUpdatedAt?: string): Promise<SavedMeal | null>;
  deleteSavedMeal(telegramId: string, id: string): Promise<void>;
  repeatMeal(telegramId: string, request: RepeatMealRequest): Promise<FoodLog | null>;
  listDiaryDays(telegramId: string, start: string, end: string): Promise<DiaryDay[]>;
  saveDiaryDay(telegramId: string, day: DiaryDay): Promise<DiaryDay>;

  upsertWeightLog(telegramId: string, log: WeightLog): Promise<WeightLog>;
  recordUserWeight(telegramId: string, log: WeightLog): Promise<WeightLog>;
  listWeightLogs(telegramId: string, limit?: number): Promise<WeightLog[]>;
  listWeightLogsByDateRange(telegramId: string, start: string, end: string): Promise<WeightLog[]>;

  saveMealPlan(telegramId: string, plan: Omit<MealPlan, 'id'>): Promise<MealPlan>;
  transactMealPlanGeneration<T>(owner: string, id: string, change: (state: MealPlanGenerationState) => MealPlanGenerationChange<T>): Promise<T>;
  getLatestMealPlan(telegramId: string): Promise<MealPlan | null>;
  replaceMealPlanDay(telegramId: string, selection: PlanDaySelection, day: MealPlanDay, guard?: MealDayGuard): Promise<boolean>;

  createActivityLog(telegramId: string, log: Omit<ActivityLog, 'id'>, idempotencyKey?: string): Promise<ActivityLog>;
  getActivityLog(telegramId: string, logId: string): Promise<ActivityLog | null>;
  updateActivityLog(
    telegramId: string,
    logId: string,
    patch: Partial<ActivityLog>
  ): Promise<ActivityLog>;
  mutateActivityLog(telegramId: string, logId: string, change: (log: ActivityLog) => Partial<ActivityLog> | null): Promise<ActivityLog | null>;
  deleteActivityLog(telegramId: string, logId: string): Promise<void>;
  listActivityLogsByDateRange(
    telegramId: string,
    startDateKey: string,
    endDateKey: string,
    confirmedOnly?: boolean
  ): Promise<ActivityLog[]>;

  listLoggedPlanEntries(telegramId: string, kind: 'meal' | 'activity', planId: string): Promise<PlannedEntry[]>;

  saveActivityPlan(telegramId: string, plan: Omit<ActivityPlan, 'id'>): Promise<ActivityPlan>;
  getLatestActivityPlan(telegramId: string): Promise<ActivityPlan | null>;
  replaceActivityPlanDay(telegramId: string, selection: PlanDaySelection, day: ActivityPlanDay): Promise<boolean>;

  saveDailyInsight(
    telegramId: string,
    dateKey: string,
    insight: DailyInsight
  ): Promise<DailyInsight>;
  getDailyInsight(telegramId: string, dateKey: string): Promise<DailyInsight | null>;

  saveWeeklyReview(telegramId: string, review: WeeklyReview): Promise<WeeklyReview>;
  listWeeklyReviews(telegramId: string, limit?: number): Promise<WeeklyReview[]>;

  appendChatMessage(
    telegramId: string,
    message: Omit<ChatMessage, 'id'>
  ): Promise<ChatMessage>;
  getRecentChatHistory(telegramId: string, limit?: number): Promise<ChatMessage[]>;

  // Access control & monetization
  getAppConfig(): Promise<AppConfigRecord | null>;
  setAppConfig(config: AppConfigRecord): Promise<AppConfigRecord>;

  getAllowedUser(id: string): Promise<AllowedUserRecord | null>;
  getAllowedUserByTelegramId(telegramId: string): Promise<AllowedUserRecord | null>;
  getAllowedUserByUsername(username: string): Promise<AllowedUserRecord | null>;
  upsertAllowedUser(record: AllowedUserRecord): Promise<AllowedUserRecord>;
  claimTrial(record: AllowedUserRecord, extraClaimIds?: string[]): Promise<boolean>;
  deleteAllowedUser(id: string): Promise<void>;
  listAllowedUsers(): Promise<AllowedUserRecord[]>;

  upsertAccessRequest(req: AccessRequestRecord): Promise<AccessRequestRecord>;
  getAccessRequest(telegramId: string): Promise<AccessRequestRecord | null>;
  listPendingAccessRequests(): Promise<AccessRequestRecord[]>;

  recordStarsPayment(payment: Omit<PaymentRecord, 'id'>, displayName: string): Promise<AllowedUserRecord | null>;
  listPayments(limit?: number): Promise<PaymentRecord[]>;
  listUserPayments(telegramId: string): Promise<PaymentRecord[]>;
  getSandboxOrder(id: string): Promise<SandboxOrder | null>;
  listSandboxOrders(owner: string): Promise<SandboxOrder[]>;
  changeSandboxOrder(id: string, change: (order: SandboxOrder | null) => SandboxOrder | null): Promise<SandboxOrder | null>;
  recordGrowthVisit(visit: GrowthVisit): Promise<void>;
  claimGrowthVisit(owner: string, id: string, since: string): Promise<void>;
  markGrowthConversion(owner: string, event: 'activated' | 'paid'): Promise<void>;
  listGrowthVisits(since: string, limit: number): Promise<GrowthVisit[]>;
  countTrainerInterest(): Promise<GrowthReport['trainerInterest']>;

  decideTelegramLogin(challenge: TelegramLoginChallenge, decision: TelegramLoginDecision): Promise<boolean>;
  redeemTelegramLogin(challenge: TelegramLoginChallenge, sessionKey: string, sessionExpiresAt: number): Promise<TelegramLoginStatus>;
  getTelegramBrowserSession(sessionKey: string): Promise<TelegramBrowserSession | null>;
  deleteTelegramBrowserSession(sessionKey: string): Promise<void>;

  recordAiUsage(event: Omit<AiUsageEvent, 'id'>): Promise<void>;
  listAiUsageEvents(sinceIso: string, limit: number): Promise<AiUsageEvent[]>;
  getAiQuota(userId: string): Promise<AiQuotaRecord | null>;
  consumeAiQuota(userId: string, change: (current: AiQuotaRecord | null) => AiQuotaRecord | null): Promise<AiQuotaRecord | null>;

  // Guest quota, anti-abuse device ledger, lifecycle cleanup & merge
  consumeGuestDeviceQuota(keys: string[], uid: string, now: Date, limit?: number, ttlDays?: number): Promise<{ allowed: boolean; blockedKey?: string }>;
  releaseGuestDeviceQuota(keys: string[], uid: string, now: Date): Promise<void>;
  consumeGuestAiUse(userId: string, now: Date, limit?: number): Promise<{ allowed: boolean; used: number }>;
  releaseGuestAiUse(userId: string, now: Date): Promise<void>;
  touchUserLastActive(userId: string, nowIso: string): Promise<void>;
  listInactiveGuestUsers(cutoffIso: string, limit?: number): Promise<UserProfile[]>;
  mergeGuestAccountData(guestAccountId: string, targetAccountId: string, nowIso: string): Promise<{
    foodLogs: number;
    activityLogs: number;
    weightLogs: number;
    savedMeals: number;
  }>;

  resolveAccountId(provider: AccountProvider, providerId: string): Promise<string>;
  getAccountLink(provider: AccountProvider, providerId: string): Promise<AccountLinkRecord | null>;
  listAccountLinksForAccount(accountId: string): Promise<AccountLinkRecord[]>;
  decideAccountLink(challenge: AccountLinkChallenge, decision: AccountLinkDecision): Promise<boolean>;
  getAccountLinkApproval(challenge: AccountLinkChallenge): Promise<{
    status: 'pending' | 'denied' | 'expired' | 'approved';
    telegramId?: string;
    username?: string;
  }>;
  consumeAccountLinkApproval(challenge: AccountLinkChallenge): Promise<{ telegramId: string; username?: string } | null>;
  mergeAccounts(input: AccountMergeInput): Promise<void>;
  unlinkAccountProvider(accountId: string, provider: AccountProvider): Promise<boolean>;
  deleteAccountData(accountId: string, preserveClaimIds: string[], rawTelegramId?: string): Promise<void>;
  countAccountData(accountId: string): Promise<{
    foodLogsCount: number;
    activityLogsCount: number;
    weightLogsCount: number;
    savedMealsCount: number;
    paymentsCount: number;
  }>;

  getBarcodeProduct(code: string): Promise<BarcodeProduct | null>;
  upsertBarcodeProduct(product: BarcodeProduct): Promise<BarcodeProduct>;
  getAiCacheEntry(key: string): Promise<AiCacheEntry | null>;
  setAiCacheEntry(entry: AiCacheEntry): Promise<void>;
  claimTelegramUpdate(updateId: number, ttlMs?: number): Promise<boolean>;

  syncPassiveActivity(
    accountId: string,
    receiptId: string,
    log: Omit<ActivityLog, 'id'>
  ): Promise<{ synced: boolean; log: ActivityLog }>;
  syncPassiveWeight(
    accountId: string,
    receiptId: string,
    entry: WeightLog
  ): Promise<{ synced: boolean; entry: WeightLog }>;

  getIapReceiptByTransaction(store: IapStore, transactionId: string): Promise<IapReceiptRecord | null>;
  listUserIapReceipts(accountId: string): Promise<IapReceiptRecord[]>;
  upsertIapReceiptAndAccess(
    receipt: IapReceiptRecord,
    reconcile: (existingAccess: AllowedUserRecord | null, accountReceipts: IapReceiptRecord[]) => AllowedUserRecord | null
  ): Promise<{ receipt: IapReceiptRecord; access: AllowedUserRecord | null }>;
}
