import crypto from 'node:crypto';
import { weighInProfileUpdate } from '../services/nutrition.js';
import { mealCheckPatch, type MealCheckPortion } from '../services/mealCheck.js';
import { createStarsAccessGrant, starsPaymentId } from '../services/stars.js';
import { repeatedLog } from '../services/diary.js';
import { guardMealDay, mealRevision, type MealDayGuard } from '../services/mealAdaptation.js';
import type { TelegramBrowserSession, TelegramLoginChallenge, TelegramLoginDecision, TelegramLoginStatus } from '../services/telegramBrowserLogin.js';
import {
  accountLinkDocId,
  defaultAccountId,
  type AccountLinkChallenge,
  type AccountLinkDecision
} from '../services/accountLink.js';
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
  MealPlan,
  MealPlanDay,
  PaymentRecord,
  PlanDaySelection,
  PlannedEntry,
  RepeatMealRequest,
  RevokedProviderTombstone,
  SavedMeal,
  UserProfile,
  WeeklyReview,
  WeightLog
} from '../types/domain.js';
import {
  matchesNutritionPlan,
  updatedPlanDays,
  type AccountMergeInput,
  type CoachingUpdate,
  type KalreRepository,
  type NutritionPlanUpdate
} from './repository.js';
import type { SandboxOrder } from '../types/webCheckout.js';
import type { IapReceiptRecord, IapStore } from '../types/billing.js';
import type { GrowthVisit } from '../types/growthPilot.js';
import { iapReceiptId } from '../services/pppBilling.js';
import type { ResumableLog, ResumableLogInput } from './repository.js';
import type { QuickLogChange, QuickLogReceipt, QuickLogRecord } from '../services/quickLog.js';
import type { MealPlanGenerationChange, MealPlanGenerationState } from '../services/mealPlanGeneration.js';

function shortId(): string {
  return crypto.randomBytes(6).toString('hex');
}

export class MemoryRepository implements KalreRepository {
  private sandboxOrders = new Map<string, SandboxOrder>();
  private growthVisits = new Map<string, GrowthVisit>();
  private draftReceipts = new Map<string, Map<string, ResumableLog['kind']>>();
  private quickLogReceipts = new Map<string, Map<string, QuickLogRecord>>();
  private passiveReceipts = new Map<string, Map<string, { kind: 'activity' | 'weight'; targetId: string }>>();
  private iapReceipts = new Map<string, IapReceiptRecord>();
  private users = new Map<string, UserProfile>();
  private foodLogs = new Map<string, Map<string, FoodLog>>();
  private savedMeals = new Map<string, Map<string, SavedMeal>>();
  private diaryDays = new Map<string, Map<string, DiaryDay>>();
  private repeatReceipts = new Map<string, Set<string>>();
  private weightLogs = new Map<string, Map<string, WeightLog>>();
  private mealPlans = new Map<string, MealPlan[]>();
  private activityLogs = new Map<string, Map<string, ActivityLog>>();
  private activityPlans = new Map<string, ActivityPlan[]>();
  private dailyInsights = new Map<string, Map<string, DailyInsight>>();
  private weeklyReviews = new Map<string, Map<string, WeeklyReview>>();
  private chatHistory = new Map<string, ChatMessage[]>();
  private appConfig: AppConfigRecord | null = null;
  private allowedUsers = new Map<string, AllowedUserRecord>();
  private trialClaims = new Set<string>();
  private accessRequests = new Map<string, AccessRequestRecord>();
  private payments: PaymentRecord[] = [];
  private telegramLoginApprovals = new Map<string, TelegramLoginDecision & { used?: boolean }>();
  private telegramBrowserSessions = new Map<string, TelegramBrowserSession>();
  private aiUsageEvents: AiUsageEvent[] = [];
  private aiQuotas = new Map<string, AiQuotaRecord>();
  private accountLinks = new Map<string, AccountLinkRecord>();
  private accountLinkApprovals = new Map<string, AccountLinkDecision & { used?: boolean; expiresAt: number }>();
  private barcodeProducts = new Map<string, BarcodeProduct>();
  private aiCache = new Map<string, AiCacheEntry>();
  private telegramUpdates = new Map<number, number>();

  async getUser(telegramId: string): Promise<UserProfile | null> {
    const user = this.users.get(telegramId);
    return user ? structuredClone(user) : null;
  }

  async decideTelegramLogin(challenge: TelegramLoginChallenge, decision: TelegramLoginDecision): Promise<boolean> {
    if (challenge.expiresAt <= Date.now() || this.telegramLoginApprovals.has(challenge.id)) return false;
    this.telegramLoginApprovals.set(challenge.id, decision);
    return true;
  }

  async redeemTelegramLogin(challenge: TelegramLoginChallenge, sessionKey: string, sessionExpiresAt: number): Promise<TelegramLoginStatus> {
    const approval = this.telegramLoginApprovals.get(challenge.id);
    if (challenge.expiresAt <= Date.now() || approval?.used) return 'expired';
    if (!approval) return 'pending';
    if (approval.decision === 'deny') return 'denied';
    this.telegramBrowserSessions.set(sessionKey, { telegramId: approval.telegramId, expiresAt: sessionExpiresAt });
    this.telegramLoginApprovals.set(challenge.id, { ...approval, used: true });
    return 'signed_in';
  }

  async getTelegramBrowserSession(sessionKey: string): Promise<TelegramBrowserSession | null> {
    const session = this.telegramBrowserSessions.get(sessionKey);
    return session && session.expiresAt > Date.now() ? session : null;
  }

  async deleteTelegramBrowserSession(sessionKey: string): Promise<void> {
    this.telegramBrowserSessions.delete(sessionKey);
  }

  async upsertUser(user: UserProfile): Promise<UserProfile> {
    const copy = structuredClone(user);
    this.users.set(user.telegramId, copy);
    return structuredClone(copy);
  }

  async createWebProfile(user: UserProfile, firstWeight?: WeightLog): Promise<boolean> {
    if (this.users.has(user.telegramId)) return false;
    this.users.set(user.telegramId, structuredClone(user));
    if (firstWeight) {
      this.weightLogs.set(user.telegramId, new Map([[firstWeight.dateKey, structuredClone(firstWeight)]]));
    }
    return true;
  }

  async updateUser(telegramId: string, patch: Partial<UserProfile>): Promise<UserProfile> {
    const existing = this.users.get(telegramId);
    if (!existing) {
      throw new Error(`User ${telegramId} not found`);
    }
    const updated: UserProfile = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString()
    };
    this.users.set(telegramId, structuredClone(updated));
    return structuredClone(updated);
  }

  async listUsersWithRemindersEnabled(): Promise<UserProfile[]> {
    return Array.from(this.users.values())
      .filter((u) => u.reminders?.enabled)
      .map((u) => structuredClone(u));
  }

  async listUsersWithWeeklyReminders(): Promise<UserProfile[]> {
    return [...this.users.values()]
      .filter(({ reminders }) => reminders?.weeklyEnabled ?? reminders?.enabled)
      .map((user) => structuredClone(user));
  }

  async updateCoaching(telegramId: string, change: (user: UserProfile) => CoachingUpdate | null): Promise<UserProfile | null> {
    const user = this.users.get(telegramId);
    if (!user) return null;
    const patch = change(structuredClone(user));
    if (!patch) return null;
    const updated = { ...user, ...structuredClone(patch) };
    this.users.set(telegramId, updated);
    return structuredClone(updated);
  }

  async updateNutritionPlan(user: UserProfile, changes: NutritionPlanUpdate): Promise<boolean> {
    const current = this.users.get(user.telegramId);
    if (!current || !matchesNutritionPlan(current, user)) return false;
    this.users.set(user.telegramId, { ...current, ...structuredClone(changes), updatedAt: new Date().toISOString() });
    return true;
  }

  async listAllUsers(limit = 100): Promise<UserProfile[]> {
    return Array.from(this.users.values())
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, limit)
      .map((u) => structuredClone(u));
  }

  async deleteUser(telegramId: string): Promise<void> {
    this.users.delete(telegramId);
    this.foodLogs.delete(telegramId);
    this.savedMeals.delete(telegramId);
    this.diaryDays.delete(telegramId);
    this.repeatReceipts.delete(telegramId);
    this.draftReceipts.delete(telegramId);
    this.quickLogReceipts.delete(telegramId);
    this.weightLogs.delete(telegramId);
    this.mealPlans.delete(telegramId);
    this.activityLogs.delete(telegramId);
    this.activityPlans.delete(telegramId);
    this.dailyInsights.delete(telegramId);
    this.weeklyReviews.delete(telegramId);
    this.chatHistory.delete(telegramId);
  }

  async countUsers(): Promise<number> {
    return this.users.size;
  }

  async createFoodLog(telegramId: string, log: Omit<FoodLog, 'id'>, idempotencyKey?: string): Promise<FoodLog> {
    const id = idempotencyKey ?? shortId();
    const previous = this.foodLogs.get(telegramId)?.get(id);
    if (idempotencyKey && previous) return structuredClone(previous);
    const record: FoodLog = { ...structuredClone(log), id };
    if (!this.foodLogs.has(telegramId)) {
      this.foodLogs.set(telegramId, new Map());
    }
    this.foodLogs.get(telegramId)!.set(id, record);
    return structuredClone(record);
  }

  async getResumableLog(telegramId: string, key: string): Promise<ResumableLog | null | undefined> {
    const kind = this.draftReceipts.get(telegramId)?.get(key);
    if (!kind) return undefined;
    if (kind === 'food') {
      const draft = await this.getFoodLog(telegramId, key);
      return draft && { kind, draft };
    }
    const draft = await this.getActivityLog(telegramId, key);
    return draft && { kind, draft };
  }

  async createResumableLog(telegramId: string, key: string, input: ResumableLogInput): Promise<ResumableLog | null> {
    if (!this.users.has(telegramId)) return null;
    const receipts = this.draftReceipts.get(telegramId) ?? new Map<string, ResumableLog['kind']>();
    if (receipts.has(key)) return (await this.getResumableLog(telegramId, key)) ?? null;
    receipts.set(key, input.kind);
    this.draftReceipts.set(telegramId, receipts);
    return input.kind === 'food'
      ? { kind: 'food', draft: await this.createFoodLog(telegramId, input.draft, key) }
      : { kind: 'activity', draft: await this.createActivityLog(telegramId, input.draft, key) };
  }

  async transactQuickLog<T>(owner: string, key: string,
    update: (record: QuickLogRecord | undefined, receipt: QuickLogReceipt | null) => QuickLogChange<T>) {
    if (!this.users.has(owner)) return null;
    const records = this.quickLogReceipts.get(owner) ?? new Map<string, QuickLogRecord>();
    const record = records.get(key);
    const foods = this.foodLogs.get(owner) ?? new Map<string, FoodLog>();
    const activities = this.activityLogs.get(owner) ?? new Map<string, ActivityLog>();
    let receipt: QuickLogReceipt | null = null;
    if (record?.state === 'saved') {
      if (record.kind === 'food') {
        const logs = record.ids.map((id) => foods.get(id));
        if (logs.every((log): log is FoodLog => Boolean(log))) receipt = { kind: 'food', logs };
      } else {
        const log = activities.get(record.ids[0]);
        if (log) receipt = { kind: 'activity', log };
      }
    }
    const change = structuredClone(update(structuredClone(record), structuredClone(receipt)));
    // Check all rows before publishing any. There is no await between applying the rows and receipt.
    if (change.create?.kind === 'food') {
      if (change.create.logs.some(({ id }) => foods.has(id))) throw new Error('Meal already exists');
      for (const log of change.create.logs) foods.set(log.id, log);
      this.foodLogs.set(owner, foods);
    } else if (change.create?.kind === 'activity') {
      const log = change.create.log;
      if (activities.has(log.id)) throw new Error('Workout already exists');
      activities.set(log.id, log);
      this.activityLogs.set(owner, activities);
    }
    if (change.remove && receipt?.kind === 'food') {
      for (const { id } of receipt.logs) foods.delete(id);
    }
    if (change.record) {
      records.set(key, change.record);
      this.quickLogReceipts.set(owner, records);
    }
    return change.value;
  }

  async createPlannedFoodLog(telegramId: string, log: Omit<FoodLog, 'id'> & { planned: PlannedEntry }, key: string) {
    const prior = this.foodLogs.get(telegramId)?.get(key);
    if (prior) return structuredClone(prior);
    const plan = [...(this.mealPlans.get(telegramId) ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    const { planId, dayIndex, itemIndex, revision } = log.planned;
    const day = plan?.days[dayIndex];
    if (plan?.id !== planId || !day?.meals[itemIndex] || mealRevision(day, itemIndex) !== revision) return null;
    return this.createFoodLog(telegramId, log, key);
  }

  async getFoodLog(telegramId: string, logId: string): Promise<FoodLog | null> {
    const log = this.foodLogs.get(telegramId)?.get(logId);
    return log ? structuredClone(log) : null;
  }

  async listMealCheckDays(telegramId: string, since: string): Promise<string[]> {
    return [...new Set([...(this.foodLogs.get(telegramId)?.values() ?? [])]
      .filter((log) => log.mealCheck && log.dateKey >= since).map((log) => log.dateKey))];
  }

  async updateFoodLog(
    telegramId: string,
    logId: string,
    patch: Partial<FoodLog>
  ): Promise<FoodLog> {
    const updated = await this.mutateFoodLog(telegramId, logId, () => patch);
    if (!updated) throw new Error(`FoodLog ${logId} not found`);
    return updated;
  }

  async mutateFoodLog(telegramId: string, logId: string, change: (log: FoodLog) => Partial<FoodLog> | null) {
    const map = this.foodLogs.get(telegramId);
    const existing = map?.get(logId);
    if (!existing) return null;
    const patch = change(structuredClone(existing));
    if (!patch) return null;
    if (!Object.keys(patch).length) return structuredClone(existing);
    const updated = { ...existing, ...structuredClone(patch), revision: (existing.revision ?? 0) + 1 };
    map!.set(logId, updated);
    return structuredClone(updated);
  }

  async deleteFoodLog(telegramId: string, logId: string, pendingOnly = false): Promise<void> {
    const logs = this.foodLogs.get(telegramId);
    if (!pendingOnly || logs?.get(logId)?.status === 'pending') logs?.delete(logId);
  }

  async confirmMealCheck(telegramId: string, logId: string, portion: MealCheckPortion, dateKey: string): Promise<FoodLog | null> {
    return this.mutateFoodLog(telegramId, logId, (log) => {
      if (!log.mealCheck) return null;
      if (log.status === 'confirmed') return {};
      return log.dateKey === dateKey ? mealCheckPatch(log, portion, new Date().toISOString()) : null;
    });
  }

  async listSavedMeals(telegramId: string) {
    return structuredClone([...(this.savedMeals.get(telegramId)?.values() ?? [])])
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getSavedMeal(telegramId: string, id: string) {
    return structuredClone(this.savedMeals.get(telegramId)?.get(id) ?? null);
  }

  async putSavedMeal(telegramId: string, meal: SavedMeal, expectedUpdatedAt?: string) {
    if (!this.users.has(telegramId)) return null;
    const existing = this.savedMeals.get(telegramId)?.get(meal.id);
    if (existing?.updatedAt !== expectedUpdatedAt) return null;
    if (!this.savedMeals.has(telegramId)) this.savedMeals.set(telegramId, new Map());
    this.savedMeals.get(telegramId)!.set(meal.id, structuredClone(meal));
    return meal;
  }

  async deleteSavedMeal(telegramId: string, id: string) {
    this.savedMeals.get(telegramId)?.delete(id);
  }

  async repeatMeal(telegramId: string, request: RepeatMealRequest) {
    if (!this.users.has(telegramId)) return null;
    const logs = this.foodLogs.get(telegramId) ?? new Map<string, FoodLog>();
    const receipts = this.repeatReceipts.get(telegramId) ?? new Set<string>();
    if (receipts.has(request.requestId)) return structuredClone(logs.get(`repeat-${request.requestId}`) ?? null);
    const source = request.source.kind === 'saved' ? this.savedMeals.get(telegramId)?.get(request.source.id) : logs.get(request.source.id);
    if (!source || ('status' in source && source.status !== 'confirmed')) return null;
    const log = repeatedLog(telegramId, request, source);
    logs.set(log.id, structuredClone(log));
    receipts.add(request.requestId);
    this.foodLogs.set(telegramId, logs);
    this.repeatReceipts.set(telegramId, receipts);
    return log;
  }

  async listDiaryDays(telegramId: string, start: string, end: string) {
    return structuredClone([...(this.diaryDays.get(telegramId)?.values() ?? [])]
      .filter((day) => day.dateKey >= start && day.dateKey <= end));
  }

  async saveDiaryDay(telegramId: string, day: DiaryDay) {
    const user = this.users.get(telegramId);
    if (!user) throw new Error('Profile missing');
    if (!this.diaryDays.has(telegramId)) this.diaryDays.set(telegramId, new Map());
    this.diaryDays.get(telegramId)!.set(day.dateKey, structuredClone(day));
    this.users.set(telegramId, { ...user, diaryRevision: (user.diaryRevision ?? 0) + 1 });
    return day;
  }

  async listFoodLogsByDateRange(
    telegramId: string,
    startDateKey: string,
    endDateKey: string,
    confirmedOnly = true
  ): Promise<FoodLog[]> {
    const map = this.foodLogs.get(telegramId);
    if (!map) return [];
    return Array.from(map.values())
      .filter((l) => l.dateKey >= startDateKey && l.dateKey <= endDateKey)
      .filter((l) => (confirmedOnly ? l.status === 'confirmed' : true))
      .sort((a, b) => a.loggedAt.localeCompare(b.loggedAt))
      .map((l) => structuredClone(l));
  }

  async listAllFoodLogDateKeys(telegramId: string): Promise<string[]> {
    const map = this.foodLogs.get(telegramId);
    if (!map) return [];
    return [...new Set(
      Array.from(map.values())
        .filter((l) => l.status === 'confirmed')
        .map((l) => l.dateKey)
    )];
  }

  async upsertWeightLog(telegramId: string, log: WeightLog): Promise<WeightLog> {
    if (!this.weightLogs.has(telegramId)) {
      this.weightLogs.set(telegramId, new Map());
    }
    const copy = structuredClone(log);
    this.weightLogs.get(telegramId)!.set(log.dateKey, copy);
    return structuredClone(copy);
  }

  async recordUserWeight(telegramId: string, log: WeightLog): Promise<WeightLog> {
    const current = this.users.get(telegramId);
    if (!current) throw new Error(`User ${telegramId} not found`);
    const update = weighInProfileUpdate(current, log);
    const saved = this.upsertWeightLog(telegramId, log);
    this.users.set(telegramId, { ...current, ...update });
    return saved;
  }

  async listWeightLogs(telegramId: string, limit = 30): Promise<WeightLog[]> {
    const map = this.weightLogs.get(telegramId);
    if (!map) return [];
    const sorted = Array.from(map.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    return sorted.slice(-limit).map((w) => structuredClone(w));
  }

  async listWeightLogsByDateRange(telegramId: string, start: string, end: string): Promise<WeightLog[]> {
    return [...(this.weightLogs.get(telegramId)?.values() ?? [])].filter((log) => log.dateKey >= start && log.dateKey <= end)
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey)).map((log) => structuredClone(log));
  }

  async saveMealPlan(telegramId: string, plan: Omit<MealPlan, 'id'>): Promise<MealPlan> {
    const id = shortId();
    const record: MealPlan = { ...structuredClone(plan), id };
    const list = this.mealPlans.get(telegramId) ?? [];
    list.push(record);
    this.mealPlans.set(telegramId, list);
    return structuredClone(record);
  }

  async transactMealPlanGeneration<T>(owner: string, id: string, change: (state: MealPlanGenerationState) => MealPlanGenerationChange<T>): Promise<T> {
    const plans = this.mealPlans.get(owner) ?? [];
    const result = change(structuredClone({
      user: this.users.get(owner) ?? null, quota: this.aiQuotas.get(owner) ?? null, plan: plans.find((row) => row.id === id) ?? null
    }));
    if (result.quota) this.aiQuotas.set(owner, structuredClone(result.quota));
    if (result.plan) this.mealPlans.set(owner, [...plans, structuredClone(result.plan)]);
    return structuredClone(result.value);
  }

  async getLatestMealPlan(telegramId: string): Promise<MealPlan | null> {
    const list = this.mealPlans.get(telegramId);
    if (!list || list.length === 0) return null;
    const sorted = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return structuredClone(sorted[0]);
  }

  async listLoggedPlanEntries(telegramId: string, kind: 'meal' | 'activity', planId: string): Promise<PlannedEntry[]> {
    const logs = (kind === 'meal' ? this.foodLogs : this.activityLogs).get(telegramId);
    return [...(logs?.values() ?? [])].flatMap((log) =>
      log.status === 'confirmed' && log.planned?.planId === planId ? [structuredClone(log.planned)] : []);
  }

  async replaceMealPlanDay(telegramId: string, selection: PlanDaySelection, day: MealPlanDay, guard?: MealDayGuard): Promise<boolean> {
    if (guard) {
      const logs = [...(this.foodLogs.get(telegramId)?.values() ?? [])].filter(({ dateKey }) => dateKey === guard.dateKey);
      if (!guardMealDay(guard, this.users.get(telegramId), logs)) return false;
    }
    return this.replacePlanDay(this.mealPlans.get(telegramId), selection, day);
  }

  async createActivityLog(telegramId: string, log: Omit<ActivityLog, 'id'>, idempotencyKey?: string): Promise<ActivityLog> {
    const id = idempotencyKey ?? shortId();
    const previous = this.activityLogs.get(telegramId)?.get(id);
    if (idempotencyKey && previous) return structuredClone(previous);
    const record: ActivityLog = { ...structuredClone(log), id };
    if (!this.activityLogs.has(telegramId)) {
      this.activityLogs.set(telegramId, new Map());
    }
    this.activityLogs.get(telegramId)!.set(id, record);
    return structuredClone(record);
  }

  async getActivityLog(telegramId: string, logId: string): Promise<ActivityLog | null> {
    const log = this.activityLogs.get(telegramId)?.get(logId);
    return log ? structuredClone(log) : null;
  }

  async updateActivityLog(
    telegramId: string,
    logId: string,
    patch: Partial<ActivityLog>
  ): Promise<ActivityLog> {
    const updated = await this.mutateActivityLog(telegramId, logId, () => patch);
    if (!updated) throw new Error(`ActivityLog ${logId} not found`);
    return updated;
  }

  async mutateActivityLog(telegramId: string, logId: string, change: (log: ActivityLog) => Partial<ActivityLog> | null) {
    const map = this.activityLogs.get(telegramId);
    const existing = map?.get(logId);
    if (!existing) return null;
    const patch = change(structuredClone(existing));
    if (!patch) return null;
    if (!Object.keys(patch).length) return structuredClone(existing);
    const updated: ActivityLog = { ...existing, ...structuredClone(patch), revision: (existing.revision ?? 0) + 1 };
    map!.set(logId, updated);
    return structuredClone(updated);
  }

  async deleteActivityLog(telegramId: string, logId: string): Promise<void> {
    this.activityLogs.get(telegramId)?.delete(logId);
  }

  async listActivityLogsByDateRange(
    telegramId: string,
    startDateKey: string,
    endDateKey: string,
    confirmedOnly = true
  ): Promise<ActivityLog[]> {
    const map = this.activityLogs.get(telegramId);
    if (!map) return [];
    return Array.from(map.values())
      .filter((l) => l.dateKey >= startDateKey && l.dateKey <= endDateKey)
      .filter((l) => (confirmedOnly ? l.status === 'confirmed' : true))
      .sort((a, b) => a.loggedAt.localeCompare(b.loggedAt))
      .map((l) => structuredClone(l));
  }

  async saveActivityPlan(telegramId: string, plan: Omit<ActivityPlan, 'id'>): Promise<ActivityPlan> {
    const id = shortId();
    const record: ActivityPlan = { ...structuredClone(plan), id };
    const list = this.activityPlans.get(telegramId) ?? [];
    list.push(record);
    this.activityPlans.set(telegramId, list);
    return structuredClone(record);
  }

  async getLatestActivityPlan(telegramId: string): Promise<ActivityPlan | null> {
    const list = this.activityPlans.get(telegramId);
    if (!list || list.length === 0) return null;
    const sorted = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return structuredClone(sorted[0]);
  }

  async replaceActivityPlanDay(telegramId: string, selection: PlanDaySelection, day: ActivityPlanDay): Promise<boolean> {
    return this.replacePlanDay(this.activityPlans.get(telegramId), selection, day);
  }

  private replacePlanDay<Day extends MealPlanDay | ActivityPlanDay>(
    plans: Array<{ id: string; createdAt: string; days: Day[] }> | undefined, selection: PlanDaySelection, day: Day
  ): boolean {
    const plan = plans?.reduce((latest, entry) => entry.createdAt > latest.createdAt ? entry : latest);
    const days = updatedPlanDays(plan, selection, day);
    if (!plan || !days) return false;
    plan.days = structuredClone(days);
    return true;
  }

  async saveDailyInsight(
    telegramId: string,
    dateKey: string,
    insight: DailyInsight
  ): Promise<DailyInsight> {
    if (!this.dailyInsights.has(telegramId)) {
      this.dailyInsights.set(telegramId, new Map());
    }
    const copy = structuredClone(insight);
    this.dailyInsights.get(telegramId)!.set(dateKey, copy);
    return structuredClone(copy);
  }

  async getDailyInsight(telegramId: string, dateKey: string): Promise<DailyInsight | null> {
    const insight = this.dailyInsights.get(telegramId)?.get(dateKey);
    return insight ? structuredClone(insight) : null;
  }

  async saveWeeklyReview(telegramId: string, review: WeeklyReview): Promise<WeeklyReview> {
    if (!this.weeklyReviews.has(telegramId)) {
      this.weeklyReviews.set(telegramId, new Map());
    }
    const copy = structuredClone(review);
    this.weeklyReviews.get(telegramId)!.set(review.id, copy);
    return structuredClone(copy);
  }

  async listWeeklyReviews(telegramId: string, limit = 8): Promise<WeeklyReview[]> {
    const map = this.weeklyReviews.get(telegramId);
    if (!map) return [];
    return Array.from(map.values())
      .sort((a, b) => b.weekEnd.localeCompare(a.weekEnd))
      .slice(0, limit)
      .map((r) => structuredClone(r));
  }

  async appendChatMessage(
    telegramId: string,
    message: Omit<ChatMessage, 'id'>
  ): Promise<ChatMessage> {
    const id = `${Date.now()}_${shortId()}`;
    const record: ChatMessage = { ...structuredClone(message), id };
    const list = this.chatHistory.get(telegramId) ?? [];
    list.push(record);
    this.chatHistory.set(telegramId, list);
    return structuredClone(record);
  }

  async getRecentChatHistory(telegramId: string, limit = 10): Promise<ChatMessage[]> {
    const list = this.chatHistory.get(telegramId) ?? [];
    return list.slice(-limit).map((m) => structuredClone(m));
  }

  async getAppConfig(): Promise<AppConfigRecord | null> {
    return this.appConfig ? structuredClone(this.appConfig) : null;
  }

  async setAppConfig(config: AppConfigRecord): Promise<AppConfigRecord> {
    this.appConfig = structuredClone(config);
    return structuredClone(this.appConfig);
  }

  async getAllowedUser(id: string): Promise<AllowedUserRecord | null> {
    const rec = this.allowedUsers.get(id);
    return rec ? structuredClone(rec) : null;
  }

  async getAllowedUserByTelegramId(telegramId: string): Promise<AllowedUserRecord | null> {
    const direct = this.allowedUsers.get(`id_${telegramId}`);
    if (direct) return structuredClone(direct);
    for (const rec of this.allowedUsers.values()) {
      if (rec.telegramId === telegramId) return structuredClone(rec);
    }
    return null;
  }

  async getAllowedUserByUsername(username: string): Promise<AllowedUserRecord | null> {
    const clean = username.replace(/^@/, '').trim().toLowerCase();
    if (!clean) return null;
    const direct = this.allowedUsers.get(`u_${clean}`);
    if (direct) return structuredClone(direct);
    for (const rec of this.allowedUsers.values()) {
      if (rec.username === clean) return structuredClone(rec);
    }
    return null;
  }

  async upsertAllowedUser(record: AllowedUserRecord): Promise<AllowedUserRecord> {
    this.allowedUsers.set(record.id, structuredClone(record));
    return structuredClone(record);
  }

  async claimTrial(record: AllowedUserRecord, extraClaimIds: string[] = []): Promise<boolean> {
    const claimKeys = [record.id, ...extraClaimIds];
    if (
      claimKeys.some((key) => this.trialClaims.has(key)) ||
      this.allowedUsers.has(record.id) ||
      [...this.allowedUsers.values()].some((entry) => entry.telegramId === record.telegramId)
    ) {
      return false;
    }
    for (const key of claimKeys) this.trialClaims.add(key);
    this.allowedUsers.set(record.id, structuredClone(record));
    return true;
  }

  async deleteAllowedUser(id: string): Promise<void> {
    this.allowedUsers.delete(id);
  }

  async listAllowedUsers(): Promise<AllowedUserRecord[]> {
    return Array.from(this.allowedUsers.values())
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((r) => structuredClone(r));
  }

  async upsertAccessRequest(req: AccessRequestRecord): Promise<AccessRequestRecord> {
    this.accessRequests.set(req.telegramId, structuredClone(req));
    return structuredClone(req);
  }

  async getAccessRequest(telegramId: string): Promise<AccessRequestRecord | null> {
    const rec = this.accessRequests.get(telegramId);
    return rec ? structuredClone(rec) : null;
  }

  async listPendingAccessRequests(): Promise<AccessRequestRecord[]> {
    return Array.from(this.accessRequests.values())
      .filter((r) => r.status === 'pending')
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
      .slice(0, 100)
      .map((r) => structuredClone(r));
  }

  async recordStarsPayment(
    payment: Omit<PaymentRecord, 'id'>,
    displayName: string
  ): Promise<AllowedUserRecord | null> {
    if (this.payments.some((record) => record.telegramPaymentChargeId === payment.telegramPaymentChargeId)) {
      return null;
    }

    const usernameRecord = payment.username ? this.allowedUsers.get(`u_${payment.username}`) : undefined;
    const existing = this.allowedUsers.get(`id_${payment.telegramId}`)
      ?? Array.from(this.allowedUsers.values()).find((record) => record.telegramId === payment.telegramId)
      ?? (usernameRecord && !usernameRecord.telegramId ? usernameRecord : undefined);
    const grant = createStarsAccessGrant(payment, displayName, existing);
    if (!grant) return null;

    this.payments.unshift({ ...payment, id: starsPaymentId(payment.telegramPaymentChargeId) });
    this.allowedUsers.set(grant.id, grant);
    if (existing && existing.id !== grant.id && existing.id.startsWith('u_')) {
      this.allowedUsers.delete(existing.id);
    }
    return structuredClone(grant);
  }

  async listPayments(limit = 30): Promise<PaymentRecord[]> {
    return this.payments.slice(0, limit).map((p) => structuredClone(p));
  }

  async listUserPayments(telegramId: string): Promise<PaymentRecord[]> {
    return (await this.listPayments(Number.MAX_SAFE_INTEGER)).filter((payment) => payment.telegramId === telegramId).slice(0, 30);
  }

  async getSandboxOrder(id: string) {
    return structuredClone(this.sandboxOrders.get(id) ?? null);
  }

  async listSandboxOrders(owner: string) {
    return [...this.sandboxOrders.values()].filter((order) => order.owner === owner).map((order) => structuredClone(order));
  }

  async changeSandboxOrder(id: string, change: (order: SandboxOrder | null) => SandboxOrder | null) {
    const order = change(structuredClone(this.sandboxOrders.get(id) ?? null));
    if (order) this.sandboxOrders.set(id, structuredClone(order));
    return order;
  }

  async recordGrowthVisit(visit: GrowthVisit) {
    if (!this.growthVisits.has(visit.id)) this.growthVisits.set(visit.id, structuredClone(visit));
  }

  async claimGrowthVisit(owner: string, id: string, since: string) {
    const user = this.users.get(owner);
    const visit = this.growthVisits.get(id);
    if (!user || user.growthVisit || !visit || visit.claimed || visit.createdAt < since || user.createdAt < visit.createdAt) return;
    user.growthVisit = id;
    visit.claimed = true;
  }

  async markGrowthConversion(owner: string, event: 'activated' | 'paid') {
    const id = this.users.get(owner)?.growthVisit;
    const visit = id && this.growthVisits.get(id);
    if (visit) visit[event] = true;
  }

  async listGrowthVisits(since: string, limit: number) {
    return [...this.growthVisits.values()].filter((visit) => visit.createdAt >= since)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit).map((visit) => structuredClone(visit));
  }

  async countTrainerInterest() {
    const counts = { 'under-100k': 0, '100k-249k': 0, '250k-plus': 0, unsure: 0 };
    for (const user of this.users.values()) if (user.trainerInterest) counts[user.trainerInterest.budget]++;
    return counts;
  }

  async recordAiUsage(event: Omit<AiUsageEvent, 'id'>): Promise<void> {
    this.aiUsageEvents.unshift({ ...structuredClone(event), id: shortId() });
    if (this.aiUsageEvents.length > 5000) this.aiUsageEvents.length = 5000;
  }

  async listAiUsageEvents(sinceIso: string, limit: number): Promise<AiUsageEvent[]> {
    return this.aiUsageEvents
      .filter((ev) => ev.createdAt >= sinceIso)
      .slice(0, limit)
      .map((ev) => structuredClone(ev));
  }

  async getAiQuota(userId: string): Promise<AiQuotaRecord | null> {
    const q = this.aiQuotas.get(userId);
    return q ? structuredClone(q) : null;
  }

  async consumeAiQuota(
    userId: string,
    change: (current: AiQuotaRecord | null) => AiQuotaRecord | null
  ): Promise<AiQuotaRecord | null> {
    const current = this.aiQuotas.get(userId) ?? null;
    const next = change(current ? structuredClone(current) : null);
    if (!next) return null;
    this.aiQuotas.set(userId, structuredClone(next));
    return structuredClone(next);
  }

  async resolveAccountId(provider: AccountProvider, providerId: string): Promise<string> {
    const link = this.accountLinks.get(accountLinkDocId(provider, providerId));
    if (link) return link.accountId;
    const fallbackId = defaultAccountId(provider, providerId);
    const user = this.users.get(fallbackId);
    if (user?.revokedProviders?.some((entry) => entry.provider === provider && entry.providerId === providerId)) {
      return `unlinked_${provider === 'telegram' ? 'tg' : 'fb'}_${Buffer.from(providerId).toString('base64url')}`;
    }
    return fallbackId;
  }

  async getAccountLink(provider: AccountProvider, providerId: string): Promise<AccountLinkRecord | null> {
    const link = this.accountLinks.get(accountLinkDocId(provider, providerId));
    return link ? structuredClone(link) : null;
  }

  async listAccountLinksForAccount(accountId: string): Promise<AccountLinkRecord[]> {
    return [...this.accountLinks.values()]
      .filter((link) => link.accountId === accountId)
      .map((link) => structuredClone(link));
  }

  async unlinkAccountProvider(accountId: string, provider: AccountProvider): Promise<boolean> {
    const existing = [...this.accountLinks.values()].filter((link) => link.accountId === accountId);
    const matching = existing.filter((link) => link.provider === provider);
    const remaining = existing.filter((link) => link.provider !== provider);
    if (!matching.length || !remaining.length) return false;
    for (const link of matching) {
      this.accountLinks.delete(link.id);
    }
    const user = this.users.get(accountId);
    if (provider === 'telegram') {
      const tgIds = new Set<string>([
        accountId,
        ...matching.map((m) => m.providerId),
        ...(user?.linkedProviders?.telegramId ? [user.linkedProviders.telegramId] : [])
      ]);
      for (const [key, session] of this.telegramBrowserSessions.entries()) {
        if (tgIds.has(session.telegramId)) this.telegramBrowserSessions.delete(key);
      }
    }
    if (user) {
      const nowIso = new Date().toISOString();
      const next = user.linkedProviders ? { ...user.linkedProviders } : undefined;
      if (next) {
        if (provider === 'telegram') {
          delete next.telegramId;
          delete next.telegramUsername;
        } else {
          delete next.firebaseUid;
          delete next.email;
          delete next.firebaseProvider;
        }
      }
      const existingTombstones = (user.revokedProviders ?? []).filter(
        (entry) => !(entry.provider === provider && matching.some((m) => m.providerId === entry.providerId))
      );
      const addedTombstones: RevokedProviderTombstone[] = matching.map((m) => ({
        provider,
        providerId: m.providerId,
        unlinkedAt: nowIso
      }));
      this.users.set(accountId, {
        ...user,
        ...(next ? { linkedProviders: next } : {}),
        revokedProviders: [...existingTombstones, ...addedTombstones],
        ...(provider === 'telegram' ? { telegramChatStarted: false } : {}),
        updatedAt: nowIso
      });
    }
    return true;
  }

  async deleteAccountData(accountId: string, preserveClaimIds: string[], rawTelegramId?: string): Promise<void> {
    for (const key of preserveClaimIds) this.trialClaims.add(key);
    this.trialClaims.add(`id_${accountId}`);
    const sessionTelegramIds = new Set<string>([accountId]);
    if (rawTelegramId) sessionTelegramIds.add(rawTelegramId);
    for (const [id, link] of this.accountLinks.entries()) {
      if (link.accountId === accountId) {
        this.trialClaims.add(`${link.provider === 'telegram' ? 'tg' : 'fb'}_${link.providerId}`);
        if (link.provider === 'telegram') sessionTelegramIds.add(link.providerId);
        this.accountLinks.delete(id);
      }
    }
    const access = await this.getAllowedUserByTelegramId(accountId);
    if (access && access.status !== 'revoked') {
      this.allowedUsers.delete(access.id);
    }
    this.aiQuotas.delete(accountId);
    for (const [key, session] of this.telegramBrowserSessions.entries()) {
      if (sessionTelegramIds.has(session.telegramId)) this.telegramBrowserSessions.delete(key);
    }
    await this.deleteUser(accountId);
  }

  async decideAccountLink(challenge: AccountLinkChallenge, decision: AccountLinkDecision): Promise<boolean> {
    if (challenge.expiresAt <= Date.now() || this.accountLinkApprovals.has(challenge.id)) return false;
    this.accountLinkApprovals.set(challenge.id, { ...decision, expiresAt: challenge.expiresAt });
    return true;
  }

  async getAccountLinkApproval(challenge: AccountLinkChallenge) {
    const approval = this.accountLinkApprovals.get(challenge.id);
    if (challenge.expiresAt <= Date.now() || approval?.used) return { status: 'expired' as const };
    if (!approval) return { status: 'pending' as const };
    if (approval.decision === 'deny') return { status: 'denied' as const };
    return { status: 'approved' as const, telegramId: approval.telegramId, username: approval.username };
  }

  async consumeAccountLinkApproval(challenge: AccountLinkChallenge) {
    const approval = this.accountLinkApprovals.get(challenge.id);
    if (!approval || approval.used || approval.decision !== 'approve' || challenge.expiresAt <= Date.now()) {
      return null;
    }
    this.accountLinkApprovals.set(challenge.id, { ...approval, used: true });
    return { telegramId: approval.telegramId, username: approval.username };
  }

  async mergeAccounts(input: AccountMergeInput): Promise<void> {
    const { canonicalAccountId, absorbedAccountId, linkedProviders, links, mergedAccess, mergedQuota, trialClaimIds } = input;
    const canonicalUser = this.users.get(canonicalAccountId);
    const absorbedUser = this.users.get(absorbedAccountId);

    const mergeMap = <T>(store: Map<string, Map<string, T>>, patchItem?: (item: T) => T) => {
      const src = store.get(absorbedAccountId);
      if (!src) return;
      const dst = store.get(canonicalAccountId) ?? new Map<string, T>();
      for (const [k, v] of src.entries()) {
        if (!dst.has(k)) dst.set(k, patchItem ? patchItem(structuredClone(v)) : structuredClone(v));
      }
      store.set(canonicalAccountId, dst);
    };

    mergeMap(this.foodLogs, (l) => ({ ...l, telegramId: canonicalAccountId }));
    mergeMap(this.activityLogs, (a) => ({ ...a, telegramId: canonicalAccountId }));
    mergeMap(this.savedMeals);
    mergeMap(this.diaryDays);
    mergeMap(this.weightLogs);
    mergeMap(this.dailyInsights);
    mergeMap(this.weeklyReviews);

    const srcRepeats = this.repeatReceipts.get(absorbedAccountId);
    if (srcRepeats) {
      const dst = this.repeatReceipts.get(canonicalAccountId) ?? new Set<string>();
      for (const id of srcRepeats) dst.add(id);
      this.repeatReceipts.set(canonicalAccountId, dst);
    }

    const srcDrafts = this.draftReceipts.get(absorbedAccountId);
    if (srcDrafts) {
      const dst = this.draftReceipts.get(canonicalAccountId) ?? new Map();
      for (const [k, v] of srcDrafts) if (!dst.has(k)) dst.set(k, v);
      this.draftReceipts.set(canonicalAccountId, dst);
    }

    const srcQuickLogs = this.quickLogReceipts.get(absorbedAccountId);
    if (srcQuickLogs) {
      const dst = this.quickLogReceipts.get(canonicalAccountId) ?? new Map<string, QuickLogRecord>();
      for (const [key, value] of srcQuickLogs) {
        if (dst.has(key)) continue;
        // Do not carry unfinished requests to another owner.
        if (value.state === 'saved' || value.state === 'removed') dst.set(key, value);
      }
      this.quickLogReceipts.set(canonicalAccountId, dst);
    }

    const srcPassive = this.passiveReceipts.get(absorbedAccountId);
    if (srcPassive) {
      const dst = this.passiveReceipts.get(canonicalAccountId) ?? new Map();
      for (const [k, v] of srcPassive) if (!dst.has(k)) dst.set(k, v);
      this.passiveReceipts.set(canonicalAccountId, dst);
      this.passiveReceipts.delete(absorbedAccountId);
    }

    for (const [id, rec] of this.iapReceipts.entries()) {
      if (rec.accountId === absorbedAccountId) this.iapReceipts.set(id, { ...rec, accountId: canonicalAccountId });
    }

    const srcMealPlans = this.mealPlans.get(absorbedAccountId);
    if (srcMealPlans?.length) {
      const dst = this.mealPlans.get(canonicalAccountId) ?? [];
      const seen = new Set(dst.map((p) => p.id));
      for (const p of srcMealPlans) if (!seen.has(p.id)) dst.push(structuredClone(p));
      dst.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      this.mealPlans.set(canonicalAccountId, dst);
    }

    const srcActPlans = this.activityPlans.get(absorbedAccountId);
    if (srcActPlans?.length) {
      const dst = this.activityPlans.get(canonicalAccountId) ?? [];
      const seen = new Set(dst.map((p) => p.id));
      for (const p of srcActPlans) if (!seen.has(p.id)) dst.push(structuredClone(p));
      dst.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      this.activityPlans.set(canonicalAccountId, dst);
    }

    const srcChat = this.chatHistory.get(absorbedAccountId);
    if (srcChat?.length) {
      const dst = this.chatHistory.get(canonicalAccountId) ?? [];
      const seen = new Set(dst.map((m) => m.id));
      for (const m of srcChat) if (!seen.has(m.id)) dst.push(structuredClone(m));
      dst.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      this.chatHistory.set(canonicalAccountId, dst);
    }

    for (const payment of this.payments) {
      if (payment.telegramId === absorbedAccountId) payment.telegramId = canonicalAccountId;
    }
    for (const [id, order] of this.sandboxOrders.entries()) {
      if (order.owner === absorbedAccountId) this.sandboxOrders.set(id, { ...order, owner: canonicalAccountId });
    }
    for (const ev of this.aiUsageEvents) {
      if (ev.userId === absorbedAccountId) ev.userId = canonicalAccountId;
    }

    const filterTombstones = (list?: RevokedProviderTombstone[]) =>
      (list ?? []).filter((entry) => !links.some((l) => l.provider === entry.provider && l.providerId === entry.providerId));

    if (canonicalUser) {
      this.users.set(canonicalAccountId, {
        ...structuredClone(canonicalUser),
        telegramId: canonicalAccountId,
        telegramChatStarted: canonicalUser.telegramChatStarted || absorbedUser?.telegramChatStarted,
        username: canonicalUser.username ?? absorbedUser?.username,
        growthVisit: canonicalUser.growthVisit ?? absorbedUser?.growthVisit,
        linkedProviders: structuredClone(linkedProviders),
        revokedProviders: filterTombstones(canonicalUser.revokedProviders),
        updatedAt: new Date().toISOString()
      });
    } else if (absorbedUser) {
      this.users.set(canonicalAccountId, {
        ...structuredClone(absorbedUser),
        telegramId: canonicalAccountId,
        linkedProviders: structuredClone(linkedProviders),
        revokedProviders: filterTombstones(absorbedUser.revokedProviders),
        updatedAt: new Date().toISOString()
      });
    }

    if (mergedAccess) this.allowedUsers.set(`id_${canonicalAccountId}`, structuredClone(mergedAccess));
    this.allowedUsers.delete(`id_${absorbedAccountId}`);
    for (const claim of trialClaimIds) this.trialClaims.add(claim);
    this.aiQuotas.set(canonicalAccountId, structuredClone(mergedQuota));
    this.aiQuotas.delete(absorbedAccountId);
    for (const link of links) this.accountLinks.set(link.id, structuredClone(link));
    await this.deleteUser(absorbedAccountId);
  }

  async syncPassiveActivity(
    accountId: string,
    receiptId: string,
    log: Omit<ActivityLog, 'id'>
  ): Promise<{ synced: boolean; log: ActivityLog }> {
    const receipts = this.passiveReceipts.get(accountId) ?? new Map<string, { kind: 'activity' | 'weight'; targetId: string }>();
    const existingReceipt = receipts.get(receiptId);
    if (existingReceipt) {
      const existingLog = this.activityLogs.get(accountId)?.get(existingReceipt.targetId);
      if (existingLog) return { synced: false, log: structuredClone(existingLog) };
    }
    const created = await this.createActivityLog(accountId, log);
    receipts.set(receiptId, { kind: 'activity', targetId: created.id });
    this.passiveReceipts.set(accountId, receipts);
    return { synced: true, log: created };
  }

  async syncPassiveWeight(
    accountId: string,
    receiptId: string,
    entry: WeightLog
  ): Promise<{ synced: boolean; entry: WeightLog }> {
    const receipts = this.passiveReceipts.get(accountId) ?? new Map<string, { kind: 'activity' | 'weight'; targetId: string }>();
    const existingReceipt = receipts.get(receiptId);
    if (existingReceipt) {
      const existingWeight = this.weightLogs.get(accountId)?.get(existingReceipt.targetId);
      if (existingWeight) return { synced: false, entry: structuredClone(existingWeight) };
    }
    const existingLogs = this.weightLogs.get(accountId);
    const latestDateKey = existingLogs ? [...existingLogs.keys()].sort().pop() : undefined;
    await this.upsertWeightLog(accountId, entry);
    const profile = this.users.get(accountId);
    if (profile && (!latestDateKey || entry.dateKey >= latestDateKey)) {
      this.users.set(accountId, { ...profile, ...weighInProfileUpdate(profile, entry), updatedAt: new Date().toISOString() });
    }
    receipts.set(receiptId, { kind: 'weight', targetId: entry.dateKey });
    this.passiveReceipts.set(accountId, receipts);
    return { synced: true, entry: structuredClone(entry) };
  }

  async getIapReceiptByTransaction(store: IapStore, transactionId: string): Promise<IapReceiptRecord | null> {
    const rec = this.iapReceipts.get(iapReceiptId(store, transactionId));
    return rec ? structuredClone(rec) : null;
  }

  async listUserIapReceipts(accountId: string): Promise<IapReceiptRecord[]> {
    return [...this.iapReceipts.values()]
      .filter((r) => r.accountId === accountId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((r) => structuredClone(r));
  }

  async upsertIapReceiptAndAccess(
    receipt: IapReceiptRecord,
    reconcile: (existingAccess: AllowedUserRecord | null, accountReceipts: IapReceiptRecord[]) => AllowedUserRecord | null
  ): Promise<{ receipt: IapReceiptRecord; access: AllowedUserRecord | null }> {
    this.iapReceipts.set(receipt.id, structuredClone(receipt));
    const accountReceipts = [...this.iapReceipts.values()].filter((r) => r.accountId === receipt.accountId);
    const existingAccess = this.allowedUsers.get(`id_${receipt.accountId}`) ?? null;
    const nextAccess = reconcile(existingAccess ? structuredClone(existingAccess) : null, accountReceipts.map((r) => structuredClone(r)));
    if (nextAccess) this.allowedUsers.set(nextAccess.id, structuredClone(nextAccess));
    return { receipt: structuredClone(receipt), access: nextAccess ? structuredClone(nextAccess) : null };
  }

  async getBarcodeProduct(code: string): Promise<BarcodeProduct | null> {
    const product = this.barcodeProducts.get(code);
    return product ? structuredClone(product) : null;
  }

  async upsertBarcodeProduct(product: BarcodeProduct): Promise<BarcodeProduct> {
    const copy = structuredClone(product);
    this.barcodeProducts.set(product.code, copy);
    return structuredClone(copy);
  }

  async getAiCacheEntry(key: string): Promise<AiCacheEntry | null> {
    const entry = this.aiCache.get(key);
    if (!entry) return null;
    if (Date.parse(entry.expireAt) <= Date.now()) {
      this.aiCache.delete(key);
      return null;
    }
    return structuredClone(entry);
  }

  async setAiCacheEntry(entry: AiCacheEntry): Promise<void> {
    this.aiCache.set(entry.key, structuredClone(entry));
  }

  async claimTelegramUpdate(updateId: number, ttlMs = 24 * 60 * 60 * 1000): Promise<boolean> {
    const now = Date.now();
    for (const [id, expiresAt] of this.telegramUpdates.entries()) {
      if (expiresAt <= now) this.telegramUpdates.delete(id);
    }
    const existing = this.telegramUpdates.get(updateId);
    if (existing !== undefined && existing > now) return false;
    this.telegramUpdates.set(updateId, now + ttlMs);
    return true;
  }

  private readonly guestDeviceQuotas = new Map<string, { key: string; uses: number; lastUid: string; createdAt: string; updatedAt: string; expiresAt: string }>();

  async consumeGuestDeviceQuota(
    keys: string[],
    uid: string,
    now: Date,
    limit = 1,
    ttlDays = 180
  ): Promise<{ allowed: boolean; blockedKey?: string }> {
    const nowMs = now.getTime();
    const nowIso = now.toISOString();
    const expiresAt = new Date(nowMs + ttlDays * 86_400_000).toISOString();
    for (const key of keys) {
      const rec = this.guestDeviceQuotas.get(key);
      if (rec && Date.parse(rec.expiresAt) > nowMs && rec.uses >= limit) {
        return { allowed: false, blockedKey: key };
      }
    }
    for (const key of keys) {
      const rec = this.guestDeviceQuotas.get(key);
      const expired = rec ? Date.parse(rec.expiresAt) <= nowMs : true;
      this.guestDeviceQuotas.set(key, {
        key,
        uses: expired ? 1 : (rec?.uses ?? 0) + 1,
        lastUid: uid,
        createdAt: expired || !rec ? nowIso : rec.createdAt,
        updatedAt: nowIso,
        expiresAt
      });
    }
    return { allowed: true };
  }

  async releaseGuestDeviceQuota(keys: string[], uid: string, now: Date): Promise<void> {
    const nowIso = now.toISOString();
    for (const key of keys) {
      const rec = this.guestDeviceQuotas.get(key);
      if (!rec || rec.lastUid !== uid) continue;
      rec.uses = Math.max(0, rec.uses - 1);
      rec.updatedAt = nowIso;
    }
  }

  async consumeGuestAiUse(userId: string, now: Date, limit = 1): Promise<{ allowed: boolean; used: number }> {
    const nowIso = now.toISOString();
    const user = this.users.get(userId);
    const used = Math.max(0, user?.guestAiUsed ?? 0);
    if (used >= limit) return { allowed: false, used };
    const nextUsed = used + 1;
    if (user) {
      this.users.set(userId, { ...user, guestAiUsed: nextUsed, lastActiveAt: nowIso, updatedAt: nowIso });
    } else {
      this.users.set(userId, {
        telegramId: userId,
        language: 'id',
        timezone: 'Asia/Jakarta',
        isGuest: true,
        tier: 'guest',
        guestAiUsed: nextUsed,
        lastActiveAt: nowIso,
        onboardingStep: 'language',
        chatMode: 'default',
        reminders: {
          enabled: false, breakfast: '07:30', lunch: '12:30', dinner: '19:00',
          eveningCheckin: '21:00', weeklyReviewDay: 0, weeklyReviewTime: '20:00', lastSent: {}
        },
        createdAt: nowIso,
        updatedAt: nowIso
      });
    }
    return { allowed: true, used: nextUsed };
  }

  async releaseGuestAiUse(userId: string, now: Date): Promise<void> {
    const user = this.users.get(userId);
    if (!user) return;
    const used = Math.max(0, user.guestAiUsed ?? 0);
    if (used <= 0) return;
    this.users.set(userId, { ...user, guestAiUsed: used - 1, updatedAt: now.toISOString() });
  }

  async touchUserLastActive(userId: string, nowIso: string): Promise<void> {
    const user = this.users.get(userId);
    if (user) this.users.set(userId, { ...user, lastActiveAt: nowIso });
  }

  async listInactiveGuestUsers(cutoffIso: string, limit = 100): Promise<UserProfile[]> {
    const cutoffMs = Date.parse(cutoffIso);
    const result: UserProfile[] = [];
    for (const user of this.users.values()) {
      if (user.isGuest === true && user.tier !== 'free' && user.tier !== 'paid') {
        const lastMs = Date.parse(user.lastActiveAt ?? user.updatedAt ?? user.createdAt);
        if (Number.isFinite(lastMs) && lastMs < cutoffMs) {
          result.push(structuredClone(user));
          if (result.length >= limit) break;
        }
      }
    }
    return result;
  }

  async mergeGuestAccountData(
    guestAccountId: string,
    targetAccountId: string,
    nowIso: string
  ): Promise<{ foodLogs: number; activityLogs: number; weightLogs: number; savedMeals: number }> {
    if (guestAccountId === targetAccountId) {
      return { foodLogs: 0, activityLogs: 0, weightLogs: 0, savedMeals: 0 };
    }
    const mergeMap = <T>(store: Map<string, Map<string, T>>, patch?: (item: T) => T) => {
      const src = store.get(guestAccountId);
      if (!src) return 0;
      const dst = store.get(targetAccountId) ?? new Map<string, T>();
      let count = 0;
      for (const [k, v] of src.entries()) {
        if (dst.has(k)) continue;
        dst.set(k, patch ? patch(structuredClone(v)) : structuredClone(v));
        count++;
      }
      store.set(targetAccountId, dst);
      return count;
    };
    const foodLogs = mergeMap(this.foodLogs, (l) => ({ ...l, telegramId: targetAccountId }));
    const activityLogs = mergeMap(this.activityLogs, (a) => ({ ...a, telegramId: targetAccountId }));
    const weightLogs = mergeMap(this.weightLogs);
    const savedMeals = mergeMap(this.savedMeals);
    mergeMap(this.diaryDays);
    for (const [id, link] of this.accountLinks.entries()) {
      if (link.accountId === guestAccountId) this.accountLinks.delete(id);
    }
    this.aiQuotas.delete(guestAccountId);
    this.allowedUsers.delete(`id_${guestAccountId}`);
    const target = this.users.get(targetAccountId);
    if (target) this.users.set(targetAccountId, { ...target, updatedAt: nowIso, lastActiveAt: nowIso });
    await this.deleteUser(guestAccountId);
    return { foodLogs, activityLogs, weightLogs, savedMeals };
  }

  async countAccountData(accountId: string): Promise<{
    foodLogsCount: number;
    activityLogsCount: number;
    weightLogsCount: number;
    savedMealsCount: number;
    paymentsCount: number;
  }> {
    return {
      foodLogsCount: this.foodLogs.get(accountId)?.size ?? 0,
      activityLogsCount: this.activityLogs.get(accountId)?.size ?? 0,
      weightLogsCount: this.weightLogs.get(accountId)?.size ?? 0,
      savedMealsCount: this.savedMeals.get(accountId)?.size ?? 0,
      paymentsCount: this.payments.filter((p) => p.telegramId === accountId).length
    };
  }
}
