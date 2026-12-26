import crypto from 'node:crypto';
import { getApps, initializeApp, cert, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { TelegramBrowserSession, TelegramLoginChallenge, TelegramLoginDecision, TelegramLoginStatus } from '../services/telegramBrowserLogin.js';
import type { AppEnv } from '../config/env.js';
import { weighInProfileUpdate } from '../services/nutrition.js';
import { mealCheckPatch, type MealCheckPortion } from '../services/mealCheck.js';
import { createStarsAccessGrant, starsPaymentId } from '../services/stars.js';
import { repeatedLog } from '../services/diary.js';
import { guardMealDay, mealRevision, type MealDayGuard } from '../services/mealAdaptation.js';
import { AI_USAGE_RETENTION_DAYS } from '../services/aiUsage.js';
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
import { pilotBudgets, type GrowthReport, type GrowthVisit } from '../types/growthPilot.js';
import type { ResumableLog, ResumableLogInput } from './repository.js';
import type { QuickLogChange, QuickLogReceipt, QuickLogRecord } from '../services/quickLog.js';
import type { MealPlanGenerationChange, MealPlanGenerationState } from '../services/mealPlanGeneration.js';
import { iapReceiptId } from '../services/pppBilling.js';

type FirestoreConfig = Pick<AppEnv, 'FIREBASE_SERVICE_ACCOUNT_JSON' | 'FIREBASE_PROJECT_ID' | 'FIRESTORE_DATABASE_ID'>;

function shortId(): string {
  return crypto.randomBytes(6).toString('hex');
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function initFirebaseApp(env: FirestoreConfig): App {
  const existing = getApps();
  if (existing.length > 0) {
    return existing[0];
  }

  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const parsed = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
    return initializeApp({
      credential: cert(parsed),
      projectId: env.FIREBASE_PROJECT_ID || parsed.project_id
    });
  }

  return initializeApp(
    env.FIREBASE_PROJECT_ID ? { projectId: env.FIREBASE_PROJECT_ID } : undefined
  );
}

export class FirestoreRepository implements KalreRepository {
  private readonly db: Firestore;

  constructor(env: FirestoreConfig) {
    const app = initFirebaseApp(env);
    this.db = env.FIRESTORE_DATABASE_ID
      ? getFirestore(app, env.FIRESTORE_DATABASE_ID)
      : getFirestore(app);
    try {
      this.db.settings({ ignoreUndefinedProperties: true });
    } catch {
      // Firestore settings already initialized on warm instance
    }
  }

  private userDoc(telegramId: string) {
    return this.db.collection('users').doc(telegramId);
  }

  async getUser(telegramId: string): Promise<UserProfile | null> {
    const snap = await this.userDoc(telegramId).get();
    if (!snap.exists) return null;
    return snap.data() as UserProfile;
  }

  async upsertUser(user: UserProfile): Promise<UserProfile> {
    await this.userDoc(user.telegramId).set(stripUndefined(user), { merge: true });
    return user;
  }

  async createWebProfile(user: UserProfile, firstWeight?: WeightLog): Promise<boolean> {
    const ref = this.userDoc(user.telegramId);
    return this.db.runTransaction(async (transaction) => {
      if ((await transaction.get(ref)).exists) return false;
      transaction.create(ref, stripUndefined(user));
      if (firstWeight) {
        transaction.create(ref.collection('weightLogs').doc(firstWeight.dateKey), stripUndefined(firstWeight));
      }
      return true;
    });
  }

  async updateUser(telegramId: string, patch: Partial<UserProfile>): Promise<UserProfile> {
    const updatedAt = new Date().toISOString();
    await this.userDoc(telegramId).set(stripUndefined({ ...patch, updatedAt }), { merge: true });
    const updated = await this.getUser(telegramId);
    if (!updated) {
      throw new Error(`User ${telegramId} not found after update`);
    }
    return updated;
  }

  async listUsersWithRemindersEnabled(): Promise<UserProfile[]> {
    const snap = await this.db
      .collection('users')
      .where('reminders.enabled', '==', true)
      .get();
    return snap.docs.map((d) => d.data() as UserProfile);
  }

  async listUsersWithWeeklyReminders(): Promise<UserProfile[]> {
    const [daily, weekly] = await Promise.all([
      this.listUsersWithRemindersEnabled(),
      this.db.collection('users').where('reminders.weeklyEnabled', '==', true).get()
    ]);
    const users = new Map(daily.map((user) => [user.telegramId, user]));
    for (const doc of weekly.docs) {
      const user = doc.data() as UserProfile;
      users.set(user.telegramId, user);
    }
    return [...users.values()].filter(({ reminders }) => reminders.weeklyEnabled ?? reminders.enabled);
  }

  async updateCoaching(telegramId: string, change: (user: UserProfile) => CoachingUpdate | null): Promise<UserProfile | null> {
    const ref = this.userDoc(telegramId);
    return this.db.runTransaction(async (transaction) => {
      const user = (await transaction.get(ref)).data() as UserProfile | undefined;
      if (!user) return null;
      const patch = change(user);
      if (!patch) return null;
      if (Object.keys(patch).length) transaction.update(ref, stripUndefined(patch));
      return { ...user, ...patch };
    });
  }

  async updateNutritionPlan(user: UserProfile, changes: NutritionPlanUpdate): Promise<boolean> {
    const ref = this.userDoc(user.telegramId);
    return this.db.runTransaction(async (transaction) => {
      const current = (await transaction.get(ref)).data() as UserProfile | undefined;
      if (!matchesNutritionPlan(current, user)) return false;
      transaction.update(ref, { ...changes, updatedAt: new Date().toISOString() });
      return true;
    });
  }

  async listAllUsers(limit = 100): Promise<UserProfile[]> {
    const snap = await this.db
      .collection('users')
      .orderBy('updatedAt', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as UserProfile);
  }

  async deleteUser(telegramId: string): Promise<void> {
    await this.db.recursiveDelete(this.userDoc(telegramId));
  }

  async countUsers(): Promise<number> {
    const agg = await this.db.collection('users').count().get();
    return agg.data().count;
  }

  async createFoodLog(telegramId: string, log: Omit<FoodLog, 'id'>, idempotencyKey?: string): Promise<FoodLog> {
    return this.createLog<FoodLog>(telegramId, 'foodLogs', log, idempotencyKey);
  }

  async getResumableLog(telegramId: string, key: string): Promise<ResumableLog | null | undefined> {
    const profile = this.userDoc(telegramId);
    const kind = (await profile.collection('draftReceipts').doc(key).get()).get('kind');
    if (!kind) return undefined;
    if (kind === 'food') {
      const draft = await this.getFoodLog(telegramId, key);
      return draft && { kind, draft };
    }
    const draft = await this.getActivityLog(telegramId, key);
    return draft && { kind: 'activity', draft };
  }

  async createResumableLog(telegramId: string, key: string, input: ResumableLogInput): Promise<ResumableLog | null> {
    const profile = this.userDoc(telegramId);
    const receipt = profile.collection('draftReceipts').doc(key);
    return this.db.runTransaction(async (tx) => {
      const [user, prior] = await tx.getAll(profile, receipt);
      if (!user.exists) return null;
      const kind = prior.get('kind') as ResumableLog['kind'] | undefined;
      const target = profile.collection((kind ?? input.kind) === 'food' ? 'foodLogs' : 'activityLogs').doc(key);
      if (kind) {
        const record = (await tx.get(target)).data();
        if (!record) return null;
        return kind === 'food' ? { kind, draft: record as FoodLog } : { kind, draft: record as ActivityLog };
      }
      const record = { ...input.draft, id: key };
      tx.create(target, stripUndefined(record));
      tx.create(receipt, { kind: input.kind, expireAt: new Date(Date.now() + 90 * 86_400_000) });
      return { ...input, draft: record } as ResumableLog;
    });
  }

  async transactQuickLog<T>(owner: string, key: string,
    update: (record: QuickLogRecord | undefined, receipt: QuickLogReceipt | null) => QuickLogChange<T>) {
    const profile = this.userDoc(owner);
    const manifest = profile.collection('quickLogReceipts').doc(key);
    const foodLogs = profile.collection('foodLogs');
    const activityLogs = profile.collection('activityLogs');
    return this.db.runTransaction(async (tx) => {
      const [user, snapshot] = await tx.getAll(profile, manifest);
      if (!user.exists) return null;
      const record = snapshot.data() as QuickLogRecord | undefined;
      let receipt: QuickLogReceipt | null = null;
      if (record?.state === 'saved') {
        const collection = record.kind === 'food' ? foodLogs : activityLogs;
        const entries = await tx.getAll(...record.ids.map((id) => collection.doc(id)));
        if (entries.every((entry) => entry.exists)) {
          receipt = record.kind === 'food'
            ? { kind: 'food', logs: entries.map((entry) => entry.data() as FoodLog) }
            : { kind: 'activity', log: entries[0].data() as ActivityLog };
        }
      }
      const change = update(record, receipt);
      if (change.create?.kind === 'food') {
        for (const log of change.create.logs) tx.create(foodLogs.doc(log.id), stripUndefined(log));
      } else if (change.create?.kind === 'activity') {
        tx.create(activityLogs.doc(change.create.log.id), stripUndefined(change.create.log));
      }
      if (change.remove && receipt?.kind === 'food') {
        for (const { id } of receipt.logs) tx.delete(foodLogs.doc(id));
      }
      if (change.record) tx.set(manifest, stripUndefined(change.record));
      return change.value;
    });
  }

  async createPlannedFoodLog(telegramId: string, log: Omit<FoodLog, 'id'> & { planned: PlannedEntry }, key: string) {
    const user = this.userDoc(telegramId);
    const ref = user.collection('foodLogs').doc(key);
    const plans = user.collection('mealPlans').orderBy('createdAt', 'desc').limit(1);
    return this.db.runTransaction(async (tx) => {
      const prior = await tx.get(ref);
      if (prior.exists) return prior.data() as FoodLog;
      const plan = (await tx.get(plans)).docs[0]?.data() as MealPlan | undefined;
      const { planId, dayIndex, itemIndex, revision } = log.planned;
      const day = plan?.days[dayIndex];
      if (plan?.id !== planId || !day?.meals[itemIndex] || mealRevision(day, itemIndex) !== revision) return null;
      const entry = { ...log, id: key };
      tx.create(ref, stripUndefined(entry));
      return entry;
    });
  }

  async getFoodLog(telegramId: string, logId: string): Promise<FoodLog | null> {
    const snap = await this.userDoc(telegramId).collection('foodLogs').doc(logId).get();
    if (!snap.exists) return null;
    return snap.data() as FoodLog;
  }

  async listMealCheckDays(telegramId: string, since: string): Promise<string[]> {
    const logs = await this.userDoc(telegramId).collection('foodLogs').where('mealCheck', '==', true).select('dateKey').get();
    return [...new Set(logs.docs.map((doc) => String(doc.get('dateKey'))).filter((dateKey) => dateKey >= since))];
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
    const ref = this.userDoc(telegramId).collection('foodLogs').doc(logId);
    return this.db.runTransaction(async (transaction) => {
      const log = (await transaction.get(ref)).data() as FoodLog | undefined;
      if (!log) return null;
      const patch = change(log);
      if (!patch) return null;
      if (!Object.keys(patch).length) return log;
      const update = stripUndefined({ ...patch, revision: (log.revision ?? 0) + 1 });
      transaction.update(ref, update);
      return { ...log, ...update };
    });
  }

  async deleteFoodLog(telegramId: string, logId: string, pendingOnly = false): Promise<void> {
    const ref = this.userDoc(telegramId).collection('foodLogs').doc(logId);
    if (!pendingOnly) { await ref.delete(); return; }
    await this.db.runTransaction(async (transaction) => {
      if ((await transaction.get(ref)).data()?.status === 'pending') transaction.delete(ref);
    });
  }

  async confirmMealCheck(telegramId: string, logId: string, portion: MealCheckPortion, dateKey: string): Promise<FoodLog | null> {
    return this.mutateFoodLog(telegramId, logId, (log) => {
      if (!log.mealCheck) return null;
      if (log.status === 'confirmed') return {};
      return log.dateKey === dateKey ? mealCheckPatch(log, portion, new Date().toISOString()) : null;
    });
  }

  async listSavedMeals(telegramId: string) {
    const result = await this.userDoc(telegramId).collection('savedMeals').orderBy('updatedAt', 'desc').get();
    return result.docs.map((doc) => doc.data() as SavedMeal);
  }

  async getSavedMeal(telegramId: string, id: string) {
    const result = await this.userDoc(telegramId).collection('savedMeals').doc(id).get();
    return (result.data() as SavedMeal | undefined) ?? null;
  }

  async putSavedMeal(telegramId: string, meal: SavedMeal, expectedUpdatedAt?: string) {
    const user = this.userDoc(telegramId);
    const ref = user.collection('savedMeals').doc(meal.id);
    return this.db.runTransaction(async (transaction) => {
      const [profile, current] = await transaction.getAll(user, ref);
      if (!profile.exists || current.data()?.updatedAt !== expectedUpdatedAt) return null;
      transaction.set(ref, stripUndefined(meal));
      return meal;
    });
  }

  async deleteSavedMeal(telegramId: string, id: string) {
    await this.userDoc(telegramId).collection('savedMeals').doc(id).delete();
  }

  async repeatMeal(telegramId: string, request: RepeatMealRequest) {
    const user = this.userDoc(telegramId);
    const receipt = user.collection('repeatReceipts').doc(request.requestId);
    const logs = user.collection('foodLogs');
    const logRef = logs.doc(`repeat-${request.requestId}`);
    const sourceRef = (request.source.kind === 'saved' ? user.collection('savedMeals') : logs).doc(request.source.id);
    return this.db.runTransaction(async (transaction) => {
      if ((await transaction.get(receipt)).exists) {
        return ((await transaction.get(logRef)).data() as FoodLog | undefined) ?? null;
      }
      const [profile, snapshot] = await transaction.getAll(user, sourceRef);
      const source = snapshot.data() as FoodLog | SavedMeal | undefined;
      if (!profile.exists || !source || ('status' in source && source.status !== 'confirmed')) return null;
      const log = repeatedLog(telegramId, request, source);
      transaction.create(logRef, stripUndefined(log));
      transaction.create(receipt, { createdAt: log.loggedAt });
      return log;
    });
  }

  async listDiaryDays(telegramId: string, start: string, end: string) {
    const result = await this.userDoc(telegramId).collection('diaryDays')
      .where('dateKey', '>=', start).where('dateKey', '<=', end).get();
    return result.docs.map((doc) => doc.data() as DiaryDay);
  }

  async saveDiaryDay(telegramId: string, day: DiaryDay) {
    const user = this.userDoc(telegramId);
    await this.db.runTransaction(async (transaction) => {
      const profile = (await transaction.get(user)).data() as UserProfile | undefined;
      if (!profile) throw new Error('Profile missing');
      transaction.set(user.collection('diaryDays').doc(day.dateKey), day);
      transaction.update(user, { diaryRevision: (profile.diaryRevision ?? 0) + 1 });
    });
    return day;
  }

  async listFoodLogsByDateRange(
    telegramId: string,
    startDateKey: string,
    endDateKey: string,
    confirmedOnly = true
  ): Promise<FoodLog[]> {
    const col = this.userDoc(telegramId).collection('foodLogs');
    const query = confirmedOnly
      ? col
          .where('status', '==', 'confirmed')
          .where('dateKey', '>=', startDateKey)
          .where('dateKey', '<=', endDateKey)
          .orderBy('dateKey', 'asc')
      : col
          .where('dateKey', '>=', startDateKey)
          .where('dateKey', '<=', endDateKey)
          .orderBy('dateKey', 'asc');
    const snap = await query.get();
    const logs = snap.docs.map((d) => d.data() as FoodLog);
    return logs.sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
  }

  async listAllFoodLogDateKeys(telegramId: string): Promise<string[]> {
    const snap = await this.userDoc(telegramId)
      .collection('foodLogs')
      .where('status', '==', 'confirmed')
      .select('dateKey')
      .get();
    return [...new Set(snap.docs.map((doc) => String(doc.get('dateKey'))).filter(Boolean))];
  }

  async upsertWeightLog(telegramId: string, log: WeightLog): Promise<WeightLog> {
    await this.userDoc(telegramId).collection('weightLogs').doc(log.dateKey).set(stripUndefined(log));
    return log;
  }

  async recordUserWeight(telegramId: string, log: WeightLog): Promise<WeightLog> {
    const user = this.userDoc(telegramId);
    await this.db.runTransaction(async (transaction) => {
      const profile = (await transaction.get(user)).data() as UserProfile | undefined;
      if (!profile) throw new Error('User not found');
      transaction.update(user, weighInProfileUpdate(profile, log));
      transaction.set(user.collection('weightLogs').doc(log.dateKey), stripUndefined(log));
    });
    return log;
  }

  async listWeightLogs(telegramId: string, limit = 30): Promise<WeightLog[]> {
    const snap = await this.userDoc(telegramId)
      .collection('weightLogs')
      .orderBy('dateKey', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as WeightLog).reverse();
  }

  async listWeightLogsByDateRange(telegramId: string, start: string, end: string): Promise<WeightLog[]> {
    const snap = await this.userDoc(telegramId).collection('weightLogs').where('dateKey', '>=', start)
      .where('dateKey', '<=', end).orderBy('dateKey', 'asc').get();
    return snap.docs.map((doc) => doc.data() as WeightLog);
  }

  async saveMealPlan(telegramId: string, plan: Omit<MealPlan, 'id'>): Promise<MealPlan> {
    const id = shortId();
    const record: MealPlan = { ...plan, id };
    await this.userDoc(telegramId).collection('mealPlans').doc(id).set(stripUndefined(record));
    return record;
  }

  async transactMealPlanGeneration<T>(owner: string, id: string, change: (state: MealPlanGenerationState) => MealPlanGenerationChange<T>): Promise<T> {
    const userRef = this.userDoc(owner);
    const quotaRef = this.db.collection('aiQuotas').doc(owner);
    const planRef = userRef.collection('mealPlans').doc(id);
    return this.db.runTransaction(async (tx) => {
      const [user, quota, plan] = await tx.getAll(userRef, quotaRef, planRef);
      const result = change({
        user: (user.data() as UserProfile | undefined) ?? null,
        quota: (quota.data() as AiQuotaRecord | undefined) ?? null,
        plan: (plan.data() as MealPlan | undefined) ?? null
      });
      if (result.quota) tx.set(quotaRef, stripUndefined(result.quota));
      if (result.plan) tx.create(planRef, stripUndefined(result.plan));
      return result.value;
    });
  }

  async getLatestMealPlan(telegramId: string): Promise<MealPlan | null> {
    const snap = await this.userDoc(telegramId)
      .collection('mealPlans')
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get();
    if (snap.empty) return null;
    return snap.docs[0].data() as MealPlan;
  }

  async createActivityLog(telegramId: string, log: Omit<ActivityLog, 'id'>, idempotencyKey?: string): Promise<ActivityLog> {
    return this.createLog<ActivityLog>(telegramId, 'activityLogs', log, idempotencyKey);
  }

  private async createLog<Log extends FoodLog | ActivityLog>(telegramId: string, collection: 'foodLogs' | 'activityLogs',
    log: Omit<Log, 'id'>, idempotencyKey?: string): Promise<Log> {
    const id = idempotencyKey ?? shortId();
    const record = { ...log, id } as Log;
    const ref = this.userDoc(telegramId).collection(collection).doc(id);
    if (!idempotencyKey) {
      await ref.set(stripUndefined(record));
      return record;
    }
    return this.db.runTransaction(async (transaction) => {
      const previous = await transaction.get(ref);
      if (previous.exists) return previous.data() as Log;
      transaction.create(ref, stripUndefined(record));
      return record;
    });
  }

  async getActivityLog(telegramId: string, logId: string): Promise<ActivityLog | null> {
    const snap = await this.userDoc(telegramId).collection('activityLogs').doc(logId).get();
    if (!snap.exists) return null;
    return snap.data() as ActivityLog;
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
    const ref = this.userDoc(telegramId).collection('activityLogs').doc(logId);
    return this.db.runTransaction(async (tx) => {
      const existing = (await tx.get(ref)).data() as ActivityLog | undefined;
      if (!existing) return null;
      const patch = change(existing);
      if (!patch) return null;
      if (!Object.keys(patch).length) return existing;
      const updated = stripUndefined({ ...patch, revision: (existing.revision ?? 0) + 1 });
      tx.update(ref, updated);
      return { ...existing, ...updated };
    });
  }

  async deleteActivityLog(telegramId: string, logId: string): Promise<void> {
    await this.userDoc(telegramId).collection('activityLogs').doc(logId).delete();
  }

  async listActivityLogsByDateRange(
    telegramId: string,
    startDateKey: string,
    endDateKey: string,
    confirmedOnly = true
  ): Promise<ActivityLog[]> {
    const snap = await this.userDoc(telegramId)
      .collection('activityLogs')
      .where('dateKey', '>=', startDateKey)
      .where('dateKey', '<=', endDateKey)
      .orderBy('dateKey', 'asc')
      .get();

    const logs = snap.docs.map((d) => d.data() as ActivityLog);
    const filtered = confirmedOnly ? logs.filter((l) => l.status === 'confirmed') : logs;
    return filtered.sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
  }

  async saveActivityPlan(telegramId: string, plan: Omit<ActivityPlan, 'id'>): Promise<ActivityPlan> {
    const id = shortId();
    const record: ActivityPlan = { ...plan, id };
    await this.userDoc(telegramId)
      .collection('activityPlans')
      .doc(id)
      .set(stripUndefined(record));
    return record;
  }

  async getLatestActivityPlan(telegramId: string): Promise<ActivityPlan | null> {
    const snap = await this.userDoc(telegramId)
      .collection('activityPlans')
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get();
    if (snap.empty) return null;
    return snap.docs[0].data() as ActivityPlan;
  }

  async listLoggedPlanEntries(telegramId: string, kind: 'meal' | 'activity', planId: string): Promise<PlannedEntry[]> {
    const docs = await this.userDoc(telegramId).collection(kind === 'meal' ? 'foodLogs' : 'activityLogs')
      .where('planned.planId', '==', planId).get();
    return docs.docs.flatMap((doc) => {
      const log = doc.data() as FoodLog | ActivityLog;
      return log.status === 'confirmed' && log.planned ? [log.planned] : [];
    });
  }

  async replaceMealPlanDay(telegramId: string, selection: PlanDaySelection, day: MealPlanDay, guard?: MealDayGuard): Promise<boolean> {
    return this.replacePlanDay(telegramId, 'mealPlans', selection, day, guard);
  }

  async replaceActivityPlanDay(telegramId: string, selection: PlanDaySelection, day: ActivityPlanDay): Promise<boolean> {
    return this.replacePlanDay(telegramId, 'activityPlans', selection, day);
  }

  private async replacePlanDay<Day extends MealPlanDay | ActivityPlanDay>(telegramId: string,
    collection: 'mealPlans' | 'activityPlans', selection: PlanDaySelection, day: Day, guard?: MealDayGuard): Promise<boolean> {
    const user = this.userDoc(telegramId);
    const query = user.collection(collection).orderBy('createdAt', 'desc').limit(1);
    return this.db.runTransaction(async (transaction) => {
      const current = (await transaction.get(query)).docs[0];
      const days = updatedPlanDays(current?.data() as { id: string; days: Day[] } | undefined, selection, day);
      if (!current || !days) return false;
      if (guard) {
        const profile = (await transaction.get(user)).data() as UserProfile | undefined;
        const logs = await transaction.get(user.collection('foodLogs').where('dateKey', '==', guard.dateKey));
        if (!guardMealDay(guard, profile, logs.docs.map((doc) => doc.data() as FoodLog))) return false;
      }
      transaction.update(current.ref, { days: stripUndefined(days) });
      return true;
    });
  }

  async saveDailyInsight(
    telegramId: string,
    dateKey: string,
    insight: DailyInsight
  ): Promise<DailyInsight> {
    await this.userDoc(telegramId)
      .collection('dailyInsights')
      .doc(dateKey)
      .set(stripUndefined(insight));
    return insight;
  }

  async getDailyInsight(telegramId: string, dateKey: string): Promise<DailyInsight | null> {
    const snap = await this.userDoc(telegramId).collection('dailyInsights').doc(dateKey).get();
    if (!snap.exists) return null;
    return snap.data() as DailyInsight;
  }

  async saveWeeklyReview(telegramId: string, review: WeeklyReview): Promise<WeeklyReview> {
    await this.userDoc(telegramId).collection('weeklyReviews').doc(review.id).set(stripUndefined(review));
    return review;
  }

  async listWeeklyReviews(telegramId: string, limit = 8): Promise<WeeklyReview[]> {
    const snap = await this.userDoc(telegramId)
      .collection('weeklyReviews')
      .orderBy('weekEnd', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as WeeklyReview);
  }

  async appendChatMessage(
    telegramId: string,
    message: Omit<ChatMessage, 'id'>
  ): Promise<ChatMessage> {
    const id = `${Date.now()}_${shortId()}`;
    const record: ChatMessage = { ...message, id };
    await this.userDoc(telegramId).collection('chatHistory').doc(id).set(stripUndefined(record));
    return record;
  }

  async getRecentChatHistory(telegramId: string, limit = 10): Promise<ChatMessage[]> {
    const snap = await this.userDoc(telegramId)
      .collection('chatHistory')
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as ChatMessage).reverse();
  }

  async getAppConfig(): Promise<AppConfigRecord | null> {
    const snap = await this.db.collection('appConfig').doc('settings').get();
    if (!snap.exists) return null;
    return snap.data() as AppConfigRecord;
  }

  async setAppConfig(config: AppConfigRecord): Promise<AppConfigRecord> {
    await this.db.collection('appConfig').doc('settings').set(stripUndefined(config));
    return config;
  }

  async getAllowedUser(id: string): Promise<AllowedUserRecord | null> {
    const snap = await this.db.collection('allowedUsers').doc(id).get();
    if (!snap.exists) return null;
    return snap.data() as AllowedUserRecord;
  }

  async getAllowedUserByTelegramId(telegramId: string): Promise<AllowedUserRecord | null> {
    const direct = await this.getAllowedUser(`id_${telegramId}`);
    if (direct) return direct;
    const snap = await this.db
      .collection('allowedUsers')
      .where('telegramId', '==', telegramId)
      .limit(1)
      .get();
    if (snap.empty) return null;
    return snap.docs[0].data() as AllowedUserRecord;
  }

  async getAllowedUserByUsername(username: string): Promise<AllowedUserRecord | null> {
    const clean = username.replace(/^@/, '').trim().toLowerCase();
    if (!clean) return null;
    const direct = await this.getAllowedUser(`u_${clean}`);
    if (direct) return direct;
    const snap = await this.db
      .collection('allowedUsers')
      .where('username', '==', clean)
      .limit(1)
      .get();
    if (snap.empty) return null;
    return snap.docs[0].data() as AllowedUserRecord;
  }

  async upsertAllowedUser(record: AllowedUserRecord): Promise<AllowedUserRecord> {
    await this.db
      .collection('allowedUsers')
      .doc(record.id)
      .set(stripUndefined(record), { merge: true });
    return record;
  }

  async claimTrial(record: AllowedUserRecord, extraClaimIds: string[] = []): Promise<boolean> {
    const allowed = this.db.collection('allowedUsers');
    const access = allowed.doc(record.id);
    const claimKeys = [...new Set([record.id, ...extraClaimIds])];
    const claimRefs = claimKeys.map((key) => this.db.collection('trialClaims').doc(key));
    return this.db.runTransaction(async (transaction) => {
      const [accessSnap, existing, ...claimSnaps] = await Promise.all([
        transaction.get(access),
        transaction.get(allowed.where('telegramId', '==', record.telegramId).limit(1)),
        ...claimRefs.map((ref) => transaction.get(ref))
      ]);
      if (accessSnap.exists || !existing.empty || claimSnaps.some((snap) => snap.exists)) return false;
      for (const ref of claimRefs) transaction.create(ref, { claimedAt: record.createdAt });
      transaction.create(access, stripUndefined(record));
      return true;
    });
  }

  async deleteAllowedUser(id: string): Promise<void> {
    await this.db.collection('allowedUsers').doc(id).delete();
  }

  async listAllowedUsers(): Promise<AllowedUserRecord[]> {
    const snap = await this.db
      .collection('allowedUsers')
      .orderBy('updatedAt', 'desc')
      .limit(200)
      .get();
    return snap.docs.map((d) => d.data() as AllowedUserRecord);
  }

  async upsertAccessRequest(req: AccessRequestRecord): Promise<AccessRequestRecord> {
    await this.db
      .collection('accessRequests')
      .doc(req.telegramId)
      .set(stripUndefined(req), { merge: true });
    return req;
  }

  async getAccessRequest(telegramId: string): Promise<AccessRequestRecord | null> {
    const snap = await this.db.collection('accessRequests').doc(telegramId).get();
    if (!snap.exists) return null;
    return snap.data() as AccessRequestRecord;
  }

  async listPendingAccessRequests(): Promise<AccessRequestRecord[]> {
    const snap = await this.db.collection('accessRequests')
      .where('status', '==', 'pending')
      .orderBy('requestedAt', 'desc')
      .limit(100)
      .get();
    return snap.docs.map((d) => d.data() as AccessRequestRecord);
  }

  async recordStarsPayment(
    payment: Omit<PaymentRecord, 'id'>,
    displayName: string
  ): Promise<AllowedUserRecord | null> {
    const payments = this.db.collection('payments');
    const paymentRef = payments.doc(starsPaymentId(payment.telegramPaymentChargeId));
    const allowed = this.db.collection('allowedUsers');
    const accessRef = allowed.doc(`id_${payment.telegramId}`);

    return this.db.runTransaction(async (transaction) => {
      if ((await transaction.get(paymentRef)).exists) return null;

      // Receipts written before charge-based IDs are stored under random IDs.
      const legacyPayment = await transaction.get(
        payments.where('telegramPaymentChargeId', '==', payment.telegramPaymentChargeId).limit(1)
      );
      if (!legacyPayment.empty) return null;

      let existing = (await transaction.get(accessRef)).data() as AllowedUserRecord | undefined;
      if (!existing) {
        const byId = await transaction.get(allowed.where('telegramId', '==', payment.telegramId).limit(1));
        existing = byId.docs[0]?.data() as AllowedUserRecord | undefined;
      }
      if (!existing && payment.username) {
        const byUsername = (await transaction.get(allowed.doc(`u_${payment.username}`))).data() as AllowedUserRecord | undefined;
        if (byUsername && (!byUsername.telegramId || byUsername.telegramId === payment.telegramId)) {
          existing = byUsername;
        }
      }

      const grant = createStarsAccessGrant(payment, displayName, existing);
      if (!grant) return null;
      transaction.create(paymentRef, stripUndefined({ ...payment, id: paymentRef.id }));
      transaction.set(accessRef, stripUndefined(grant), { merge: true });
      if (existing && existing.id !== accessRef.id && existing.id.startsWith('u_')) {
        transaction.delete(allowed.doc(existing.id));
      }
      return grant;
    });
  }

  async listPayments(limit = 30): Promise<PaymentRecord[]> {
    const snap = await this.db
      .collection('payments')
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as PaymentRecord);
  }

  async listUserPayments(telegramId: string): Promise<PaymentRecord[]> {
    const snap = await this.db.collection('payments').where('telegramId', '==', telegramId).get();
    return snap.docs.map((doc) => doc.data() as PaymentRecord)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30);
  }

  async getSandboxOrder(id: string) {
    return (await this.db.collection('sandboxOrders').doc(id).get()).data() as SandboxOrder | undefined ?? null;
  }

  async listSandboxOrders(owner: string) {
    const snap = await this.db.collection('sandboxOrders').where('owner', '==', owner).get();
    return snap.docs.map((doc) => doc.data() as SandboxOrder);
  }

  async changeSandboxOrder(id: string, change: (order: SandboxOrder | null) => SandboxOrder | null) {
    const ref = this.db.collection('sandboxOrders').doc(id);
    return this.db.runTransaction(async (tx) => {
      const existing = (await tx.get(ref)).data() as SandboxOrder | undefined;
      const updated = change(existing ?? null);
      if (updated) tx.set(ref, stripUndefined(updated));
      return updated;
    });
  }

  async recordGrowthVisit(visit: GrowthVisit) {
    const ref = this.db.collection('growthVisits').doc(visit.id);
    try { await ref.create({ ...visit, expireAt: new Date(Date.parse(visit.createdAt) + 90 * 86_400_000) }); }
    catch (error) {
      if ((error as { code?: number }).code !== 6) throw error;
    }
  }

  async claimGrowthVisit(owner: string, id: string, since: string) {
    const user = this.userDoc(owner);
    const visit = this.db.collection('growthVisits').doc(id);
    await this.db.runTransaction(async (tx) => {
      const [profile, snapshot] = await tx.getAll(user, visit);
      const record = snapshot.data() as GrowthVisit | undefined;
      if (!profile.exists || profile.get('growthVisit') || !record || record.claimed || record.createdAt < since ||
        profile.get('createdAt') < record.createdAt) return;
      tx.update(user, { growthVisit: id });
      tx.update(visit, { claimed: true });
    });
  }

  async markGrowthConversion(owner: string, event: 'activated' | 'paid') {
    const user = await this.getUser(owner);
    if (!user?.growthVisit) return;
    const visit = this.db.collection('growthVisits').doc(user.growthVisit);
    await this.db.runTransaction(async (tx) => {
      const existing = await tx.get(visit);
      if (existing.exists && !existing.get(event)) tx.update(visit, { [event]: true });
    });
  }

  async listGrowthVisits(since: string, limit: number) {
    const snap = await this.db.collection('growthVisits').where('createdAt', '>=', since)
      .orderBy('createdAt', 'desc').limit(limit).get();
    return snap.docs.map((doc) => doc.data() as GrowthVisit);
  }

  async countTrainerInterest() {
    const counts = await Promise.all(pilotBudgets.map(async (budget) => {
      const result = await this.db.collection('users').where('trainerInterest.budget', '==', budget).count().get();
      return [budget, result.data().count] as const;
    }));
    return Object.fromEntries(counts) as GrowthReport['trainerInterest'];
  }

  async decideTelegramLogin(challenge: TelegramLoginChallenge, decision: TelegramLoginDecision): Promise<boolean> {
    const ref = this.db.collection('telegramLoginApprovals').doc(challenge.id);
    return this.db.runTransaction(async (transaction) => {
      if ((await transaction.get(ref)).exists || challenge.expiresAt <= Date.now()) return false;
      transaction.create(ref, { ...decision, expireAt: new Date(challenge.expiresAt) });
      return true;
    });
  }

  async redeemTelegramLogin(challenge: TelegramLoginChallenge, sessionKey: string, sessionExpiresAt: number): Promise<TelegramLoginStatus> {
    const ref = this.db.collection('telegramLoginApprovals').doc(challenge.id);
    if (challenge.expiresAt <= Date.now()) return 'expired';
    const initial = (await ref.get()).data() as (TelegramLoginDecision & { used?: boolean }) | undefined;
    if (!initial) return 'pending';
    if (initial.decision === 'deny') return 'denied';
    if (initial.used) return 'expired';
    return this.db.runTransaction(async (transaction) => {
      const approval = (await transaction.get(ref)).data() as (TelegramLoginDecision & { used?: boolean }) | undefined;
      if (!approval || approval.used || challenge.expiresAt <= Date.now()) return 'expired';
      if (approval.decision === 'deny') return 'denied';
      const session = this.db.collection('telegramBrowserSessions').doc(sessionKey);
      transaction.create(session, { telegramId: approval.telegramId, expiresAt: sessionExpiresAt, expireAt: new Date(sessionExpiresAt) });
      transaction.update(ref, { used: true });
      return 'signed_in';
    });
  }

  async getTelegramBrowserSession(sessionKey: string): Promise<TelegramBrowserSession | null> {
    const session = (await this.db.collection('telegramBrowserSessions').doc(sessionKey).get()).data() as TelegramBrowserSession | undefined;
    return session && session.expiresAt > Date.now() ? { telegramId: session.telegramId, expiresAt: session.expiresAt } : null;
  }

  async deleteTelegramBrowserSession(sessionKey: string): Promise<void> {
    await this.db.collection('telegramBrowserSessions').doc(sessionKey).delete();
  }

  async recordAiUsage(event: Omit<AiUsageEvent, 'id'>): Promise<void> {
    const ref = this.db.collection('aiUsage').doc();
    const expireAt = new Date(Date.parse(event.createdAt) + AI_USAGE_RETENTION_DAYS * 86_400_000);
    await ref.create(stripUndefined({ ...event, id: ref.id, expireAt }));
  }

  async listAiUsageEvents(sinceIso: string, limit: number): Promise<AiUsageEvent[]> {
    const snap = await this.db
      .collection('aiUsage')
      .where('createdAt', '>=', sinceIso)
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((doc) => doc.data() as AiUsageEvent);
  }

  async getAiQuota(userId: string): Promise<AiQuotaRecord | null> {
    const snap = await this.db.collection('aiQuotas').doc(userId).get();
    return snap.exists ? (snap.data() as AiQuotaRecord) : null;
  }

  async consumeAiQuota(
    userId: string,
    change: (current: AiQuotaRecord | null) => AiQuotaRecord | null
  ): Promise<AiQuotaRecord | null> {
    const ref = this.db.collection('aiQuotas').doc(userId);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const current = snap.exists ? (snap.data() as AiQuotaRecord) : null;
      const next = change(current);
      if (!next) return null;
      tx.set(ref, stripUndefined(next));
      return next;
    });
  }

  async resolveAccountId(provider: AccountProvider, providerId: string): Promise<string> {
    const link = await this.getAccountLink(provider, providerId);
    if (link) return link.accountId;
    const fallbackId = defaultAccountId(provider, providerId);
    const user = await this.getUser(fallbackId);
    if (user?.revokedProviders?.some((entry) => entry.provider === provider && entry.providerId === providerId)) {
      return `unlinked_${provider === 'telegram' ? 'tg' : 'fb'}_${Buffer.from(providerId).toString('base64url')}`;
    }
    return fallbackId;
  }

  async getAccountLink(provider: AccountProvider, providerId: string): Promise<AccountLinkRecord | null> {
    const snap = await this.db.collection('accountLinks').doc(accountLinkDocId(provider, providerId)).get();
    return snap.exists ? (snap.data() as AccountLinkRecord) : null;
  }

  async listAccountLinksForAccount(accountId: string): Promise<AccountLinkRecord[]> {
    const snap = await this.db.collection('accountLinks').where('accountId', '==', accountId).get();
    return snap.docs.map((doc) => doc.data() as AccountLinkRecord);
  }

  async unlinkAccountProvider(accountId: string, provider: AccountProvider): Promise<boolean> {
    const userRef = this.userDoc(accountId);
    const linksQuery = this.db.collection('accountLinks').where('accountId', '==', accountId);
    return this.db.runTransaction(async (tx) => {
      const [linksSnap, userSnap] = await Promise.all([tx.get(linksQuery), tx.get(userRef)]);
      const links = linksSnap.docs.map((doc) => doc.data() as AccountLinkRecord);
      const matching = links.filter((link) => link.provider === provider);
      const remaining = links.filter((link) => link.provider !== provider);
      if (!matching.length || !remaining.length) return false;

      const user = userSnap.exists ? (userSnap.data() as UserProfile) : undefined;
      const tgIds = provider === 'telegram'
        ? [...new Set([accountId, ...matching.map((m) => m.providerId), ...(user?.linkedProviders?.telegramId ? [user.linkedProviders.telegramId] : [])])]
        : [];
      const sessionSnaps = await Promise.all(
        tgIds.map((tgId) => tx.get(this.db.collection('telegramBrowserSessions').where('telegramId', '==', tgId)))
      );

      for (const link of matching) {
        tx.delete(this.db.collection('accountLinks').doc(link.id));
      }
      for (const snap of sessionSnaps) {
        for (const doc of snap.docs) tx.delete(doc.ref);
      }

      if (user) {
        const nowIso = new Date().toISOString();
        const next = { ...(user.linkedProviders ?? {}) };
        if (provider === 'telegram') {
          delete next.telegramId;
          delete next.telegramUsername;
        } else {
          delete next.firebaseUid;
          delete next.email;
          delete next.firebaseProvider;
        }
        const existingTombstones = (user.revokedProviders ?? []).filter(
          (entry) => !(entry.provider === provider && matching.some((m) => m.providerId === entry.providerId))
        );
        const addedTombstones: RevokedProviderTombstone[] = matching.map((m) => ({
          provider,
          providerId: m.providerId,
          unlinkedAt: nowIso
        }));
        tx.update(userRef, {
          linkedProviders: stripUndefined(next),
          revokedProviders: [...existingTombstones, ...addedTombstones],
          ...(provider === 'telegram' ? { telegramChatStarted: false } : {}),
          updatedAt: nowIso
        });
      }
      return true;
    });
  }

  async deleteAccountData(accountId: string, preserveClaimIds: string[], rawTelegramId?: string): Promise<void> {
    const nowIso = new Date().toISOString();
    const linksSnap = await this.db.collection('accountLinks').where('accountId', '==', accountId).get();
    const claimIds = new Set<string>([`id_${accountId}`, ...preserveClaimIds]);
    const sessionTelegramIds = new Set<string>([accountId]);
    if (rawTelegramId) sessionTelegramIds.add(rawTelegramId);
    for (const doc of linksSnap.docs) {
      const link = doc.data() as AccountLinkRecord;
      claimIds.add(`${link.provider === 'telegram' ? 'tg' : 'fb'}_${link.providerId}`);
      if (link.provider === 'telegram') sessionTelegramIds.add(link.providerId);
    }

    const [accessSnap, ...sessionSnaps] = await Promise.all([
      this.db.collection('allowedUsers').where('telegramId', '==', accountId).get(),
      ...[...sessionTelegramIds].map((tgId) =>
        this.db.collection('telegramBrowserSessions').where('telegramId', '==', tgId).get()
      )
    ]);

    const ops: Array<(batch: FirebaseFirestore.WriteBatch) => void> = [];
    for (const key of claimIds) {
      ops.push((batch) => batch.set(this.db.collection('trialClaims').doc(key), { claimedAt: nowIso }, { merge: true }));
    }
    for (const doc of linksSnap.docs) ops.push((batch) => batch.delete(doc.ref));
    for (const doc of accessSnap.docs) {
      const rec = doc.data() as AllowedUserRecord;
      if (rec.status !== 'revoked') ops.push((batch) => batch.delete(doc.ref));
    }
    const seenSessionIds = new Set<string>();
    for (const snap of sessionSnaps) {
      for (const doc of snap.docs) {
        if (seenSessionIds.has(doc.id)) continue;
        seenSessionIds.add(doc.id);
        ops.push((batch) => batch.delete(doc.ref));
      }
    }
    ops.push((batch) => batch.delete(this.db.collection('aiQuotas').doc(accountId)));

    for (let i = 0; i < ops.length; i += 400) {
      const batch = this.db.batch();
      for (const apply of ops.slice(i, i + 400)) apply(batch);
      await batch.commit();
    }

    await this.db.recursiveDelete(this.userDoc(accountId));
  }

  async decideAccountLink(challenge: AccountLinkChallenge, decision: AccountLinkDecision): Promise<boolean> {
    const ref = this.db.collection('accountLinkApprovals').doc(challenge.id);
    return this.db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists || challenge.expiresAt <= Date.now()) return false;
      tx.create(ref, stripUndefined({ ...decision, expireAt: new Date(challenge.expiresAt) }));
      return true;
    });
  }

  async getAccountLinkApproval(challenge: AccountLinkChallenge) {
    if (challenge.expiresAt <= Date.now()) return { status: 'expired' as const };
    const snap = await this.db.collection('accountLinkApprovals').doc(challenge.id).get();
    const approval = snap.data() as (AccountLinkDecision & { used?: boolean }) | undefined;
    if (!approval) return { status: 'pending' as const };
    if (approval.decision === 'deny') return { status: 'denied' as const };
    if (approval.used) return { status: 'expired' as const };
    return { status: 'approved' as const, telegramId: approval.telegramId, username: approval.username };
  }

  async consumeAccountLinkApproval(challenge: AccountLinkChallenge) {
    if (challenge.expiresAt <= Date.now()) return null;
    const ref = this.db.collection('accountLinkApprovals').doc(challenge.id);
    return this.db.runTransaction(async (tx) => {
      const approval = (await tx.get(ref)).data() as (AccountLinkDecision & { used?: boolean }) | undefined;
      if (!approval || approval.used || approval.decision !== 'approve' || challenge.expiresAt <= Date.now()) {
        return null;
      }
      tx.update(ref, { used: true });
      return { telegramId: approval.telegramId, username: approval.username };
    });
  }

  async mergeAccounts(input: AccountMergeInput): Promise<void> {
    const { canonicalAccountId, absorbedAccountId, linkedProviders, links, mergedAccess, mergedQuota, trialClaimIds } = input;
    const canonicalUserRef = this.userDoc(canonicalAccountId);
    const absorbedUserRef = this.userDoc(absorbedAccountId);

    const subcollections = [
      'foodLogs', 'savedMeals', 'diaryDays', 'repeatReceipts', 'draftReceipts', 'quickLogReceipts',
      'passiveSyncReceipts', 'weightLogs', 'mealPlans', 'activityLogs', 'activityPlans',
      'dailyInsights', 'weeklyReviews', 'chatHistory'
    ] as const;

    const subResults = await Promise.all(
      subcollections.map(async (sub) => {
        const srcSnap = await absorbedUserRef.collection(sub).get();
        if (srcSnap.empty) return { sub, docs: [], existingIds: new Set<string>() };
        const existingSnap = await canonicalUserRef.collection(sub).select().get();
        return {
          sub,
          docs: srcSnap.docs,
          existingIds: new Set(existingSnap.docs.map((d) => d.id))
        };
      })
    );

    const writeOps: Array<(batch: FirebaseFirestore.WriteBatch) => void> = [];
    for (const { sub, docs, existingIds } of subResults) {
      for (const doc of docs) {
        if (existingIds.has(doc.id)) continue;
        const data = doc.data();
        if (sub === 'quickLogReceipts' && data.state !== 'saved' && data.state !== 'removed') continue;
        const patched = 'telegramId' in data ? { ...data, telegramId: canonicalAccountId } : data;
        const destRef = canonicalUserRef.collection(sub).doc(doc.id);
        writeOps.push((batch) => batch.set(destRef, stripUndefined(patched)));
      }
    }

    const [paymentsSnap, sandboxSnap, usageSnap, iapSnap] = await Promise.all([
      this.db.collection('payments').where('telegramId', '==', absorbedAccountId).get(),
      this.db.collection('sandboxOrders').where('owner', '==', absorbedAccountId).get(),
      this.db.collection('aiUsage').where('userId', '==', absorbedAccountId).limit(500).get(),
      this.db.collection('iapReceipts').where('accountId', '==', absorbedAccountId).get()
    ]);

    for (const doc of paymentsSnap.docs) writeOps.push((batch) => batch.update(doc.ref, { telegramId: canonicalAccountId }));
    for (const doc of sandboxSnap.docs) writeOps.push((batch) => batch.update(doc.ref, { owner: canonicalAccountId }));
    for (const doc of usageSnap.docs) writeOps.push((batch) => batch.update(doc.ref, { userId: canonicalAccountId }));
    for (const doc of iapSnap.docs) writeOps.push((batch) => batch.update(doc.ref, { accountId: canonicalAccountId }));

    for (let i = 0; i < writeOps.length; i += 400) {
      const batch = this.db.batch();
      for (const apply of writeOps.slice(i, i + 400)) apply(batch);
      await batch.commit();
    }

    await this.db.runTransaction(async (tx) => {
      const [canonSnap, absSnap] = await Promise.all([tx.get(canonicalUserRef), tx.get(absorbedUserRef)]);
      const canonUser = canonSnap.data() as UserProfile | undefined;
      const absUser = absSnap.data() as UserProfile | undefined;
      const nowIso = new Date().toISOString();
      const filterTombstones = (list?: RevokedProviderTombstone[]) =>
        (list ?? []).filter((entry) => !links.some((l) => l.provider === entry.provider && l.providerId === entry.providerId));

      if (canonUser) {
        tx.set(canonicalUserRef, stripUndefined({
          ...canonUser,
          telegramId: canonicalAccountId,
          telegramChatStarted: canonUser.telegramChatStarted || absUser?.telegramChatStarted,
          username: canonUser.username ?? absUser?.username,
          growthVisit: canonUser.growthVisit ?? absUser?.growthVisit,
          linkedProviders,
          revokedProviders: filterTombstones(canonUser.revokedProviders),
          updatedAt: nowIso
        }), { merge: true });
      } else if (absUser) {
        tx.set(canonicalUserRef, stripUndefined({
          ...absUser,
          telegramId: canonicalAccountId,
          linkedProviders,
          revokedProviders: filterTombstones(absUser.revokedProviders),
          updatedAt: nowIso
        }), { merge: true });
      }

      if (mergedAccess) {
        tx.set(this.db.collection('allowedUsers').doc(`id_${canonicalAccountId}`), stripUndefined(mergedAccess), { merge: true });
      }
      tx.delete(this.db.collection('allowedUsers').doc(`id_${absorbedAccountId}`));
      for (const claimId of trialClaimIds) {
        tx.set(this.db.collection('trialClaims').doc(claimId), { claimedAt: nowIso }, { merge: true });
      }
      tx.set(this.db.collection('aiQuotas').doc(canonicalAccountId), stripUndefined(mergedQuota));
      tx.delete(this.db.collection('aiQuotas').doc(absorbedAccountId));
      for (const link of links) {
        tx.set(this.db.collection('accountLinks').doc(link.id), stripUndefined(link));
      }
    });

    await this.db.recursiveDelete(absorbedUserRef);
  }

  async syncPassiveActivity(
    accountId: string,
    receiptId: string,
    log: Omit<ActivityLog, 'id'>
  ): Promise<{ synced: boolean; log: ActivityLog }> {
    const user = this.userDoc(accountId);
    const passiveRef = user.collection('passiveSyncReceipts').doc(receiptId);
    return this.db.runTransaction(async (tx) => {
      const receiptSnap = await tx.get(passiveRef);
      if (receiptSnap.exists) {
        const targetId = receiptSnap.get('targetId') as string | undefined;
        if (targetId) {
          const existing = await tx.get(user.collection('activityLogs').doc(targetId));
          if (existing.exists) return { synced: false, log: existing.data() as ActivityLog };
        }
      }
      const id = shortId();
      const record: ActivityLog = { ...log, id };
      tx.set(user.collection('activityLogs').doc(id), stripUndefined(record));
      tx.set(passiveRef, { kind: 'activity', targetId: id, syncedAt: record.loggedAt });
      return { synced: true, log: record };
    });
  }

  async syncPassiveWeight(
    accountId: string,
    receiptId: string,
    entry: WeightLog
  ): Promise<{ synced: boolean; entry: WeightLog }> {
    const user = this.userDoc(accountId);
    const passiveRef = user.collection('passiveSyncReceipts').doc(receiptId);
    const weightRef = user.collection('weightLogs').doc(entry.dateKey);
    const latestQuery = user.collection('weightLogs').orderBy('dateKey', 'desc').limit(1);
    return this.db.runTransaction(async (tx) => {
      const [receiptSnap, userSnap, latestSnap] = await Promise.all([
        tx.get(passiveRef),
        tx.get(user),
        tx.get(latestQuery)
      ]);
      if (receiptSnap.exists) {
        const targetId = receiptSnap.get('targetId') as string | undefined;
        const existingWeight = targetId ? await tx.get(user.collection('weightLogs').doc(targetId)) : null;
        if (existingWeight?.exists) return { synced: false, entry: existingWeight.data() as WeightLog };
      }
      const profile = userSnap.data() as UserProfile | undefined;
      const latestDateKey = latestSnap.docs[0]?.get('dateKey') as string | undefined;
      tx.set(weightRef, stripUndefined(entry));
      if (profile && (!latestDateKey || entry.dateKey >= latestDateKey)) {
        tx.update(user, weighInProfileUpdate(profile, entry));
      }
      tx.set(passiveRef, { kind: 'weight', targetId: entry.dateKey, syncedAt: entry.loggedAt });
      return { synced: true, entry };
    });
  }

  async getIapReceiptByTransaction(store: IapStore, transactionId: string): Promise<IapReceiptRecord | null> {
    const snap = await this.db.collection('iapReceipts').doc(iapReceiptId(store, transactionId)).get();
    return snap.exists ? (snap.data() as IapReceiptRecord) : null;
  }

  async listUserIapReceipts(accountId: string): Promise<IapReceiptRecord[]> {
    const snap = await this.db.collection('iapReceipts').where('accountId', '==', accountId).get();
    return snap.docs.map((doc) => doc.data() as IapReceiptRecord).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async upsertIapReceiptAndAccess(
    receipt: IapReceiptRecord,
    reconcile: (existingAccess: AllowedUserRecord | null, accountReceipts: IapReceiptRecord[]) => AllowedUserRecord | null
  ): Promise<{ receipt: IapReceiptRecord; access: AllowedUserRecord | null }> {
    const receiptRef = this.db.collection('iapReceipts').doc(receipt.id);
    const accessRef = this.db.collection('allowedUsers').doc(`id_${receipt.accountId}`);
    const allQuery = this.db.collection('iapReceipts').where('accountId', '==', receipt.accountId);
    return this.db.runTransaction(async (tx) => {
      const [accessSnap, allSnap] = await Promise.all([tx.get(accessRef), tx.get(allQuery)]);
      const existingAccess = accessSnap.exists ? (accessSnap.data() as AllowedUserRecord) : null;
      const receipts = allSnap.docs.map((d) => d.data() as IapReceiptRecord).filter((r) => r.id !== receipt.id);
      receipts.push(receipt);
      const nextAccess = reconcile(existingAccess, receipts);
      tx.set(receiptRef, stripUndefined(receipt));
      if (nextAccess) tx.set(accessRef, stripUndefined(nextAccess));
      return { receipt, access: nextAccess };
    });
  }

  async getBarcodeProduct(code: string): Promise<BarcodeProduct | null> {
    const snap = await this.db.collection('barcodeProducts').doc(code).get();
    return snap.exists ? (snap.data() as BarcodeProduct) : null;
  }

  async upsertBarcodeProduct(product: BarcodeProduct): Promise<BarcodeProduct> {
    await this.db.collection('barcodeProducts').doc(product.code).set(stripUndefined(product), { merge: true });
    return product;
  }

  async getAiCacheEntry(key: string): Promise<AiCacheEntry | null> {
    const snap = await this.db.collection('aiCache').doc(key).get();
    if (!snap.exists) return null;
    const raw = snap.data() as Record<string, unknown>;
    const rawExpire = raw.expireAt as { toDate?: () => Date } | string | undefined;
    const expireAt = typeof rawExpire === 'object' && rawExpire && typeof rawExpire.toDate === 'function'
      ? rawExpire.toDate().toISOString()
      : String(rawExpire ?? '');
    if (!expireAt || Date.parse(expireAt) <= Date.now()) return null;
    return {
      key: String(raw.key ?? key),
      promptVersion: String(raw.promptVersion ?? ''),
      feature: raw.feature as AiCacheEntry['feature'],
      language: raw.language as AiCacheEntry['language'],
      value: raw.value,
      createdAt: String(raw.createdAt ?? ''),
      expireAt
    };
  }

  async setAiCacheEntry(entry: AiCacheEntry): Promise<void> {
    const expireMs = Date.parse(entry.expireAt);
    const expireAt = new Date(Number.isFinite(expireMs) ? expireMs : Date.now() + 7 * 86_400_000);
    await this.db.collection('aiCache').doc(entry.key).set(stripUndefined({ ...entry, expireAt }));
  }

  async claimTelegramUpdate(updateId: number, ttlMs = 24 * 60 * 60 * 1000): Promise<boolean> {
    const ref = this.db.collection('telegramUpdates').doc(String(updateId));
    try {
      await ref.create({
        updateId,
        claimedAt: new Date().toISOString(),
        expireAt: new Date(Date.now() + ttlMs)
      });
      return true;
    } catch (error) {
      const code = (error as { code?: number | string }).code;
      if (code === 6 || code === 'already-exists') return false;
      throw error;
    }
  }

  async countAccountData(accountId: string): Promise<{
    foodLogsCount: number;
    activityLogsCount: number;
    weightLogsCount: number;
    savedMealsCount: number;
    paymentsCount: number;
  }> {
    const user = this.userDoc(accountId);
    const [foodsSnap, activitiesSnap, weightsSnap, savedSnap, paymentsSnap] = await Promise.all([
      user.collection('foodLogs').count().get(),
      user.collection('activityLogs').count().get(),
      user.collection('weightLogs').count().get(),
      user.collection('savedMeals').count().get(),
      this.db.collection('payments').where('telegramId', '==', accountId).count().get()
    ]);
    return {
      foodLogsCount: foodsSnap.data().count,
      activityLogsCount: activitiesSnap.data().count,
      weightLogsCount: weightsSnap.data().count,
      savedMealsCount: savedSnap.data().count,
      paymentsCount: paymentsSnap.data().count
    };
  }

  async consumeGuestDeviceQuota(
    keys: string[],
    uid: string,
    now: Date,
    limit = 1,
    ttlDays = 180
  ): Promise<{ allowed: boolean; blockedKey?: string }> {
    if (!keys.length) return { allowed: true };
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + ttlDays * 86_400_000).toISOString();
    const refs = keys.map((key) => this.db.collection('guest_device_quotas').doc(key));
    return this.db.runTransaction(async (tx) => {
      const snaps = await Promise.all(refs.map((ref) => tx.get(ref)));
      for (let i = 0; i < snaps.length; i++) {
        const snap = snaps[i]!;
        if (!snap.exists) continue;
        const data = snap.data() as { uses?: number; expiresAt?: string } | undefined;
        const expired = data?.expiresAt ? Date.parse(data.expiresAt) <= now.getTime() : false;
        if (!expired && (data?.uses ?? 0) >= limit) {
          return { allowed: false, blockedKey: keys[i] };
        }
      }
      for (let i = 0; i < refs.length; i++) {
        const snap = snaps[i]!;
        const data = snap.exists ? (snap.data() as { uses?: number; expiresAt?: string; createdAt?: string }) : undefined;
        const expired = data?.expiresAt ? Date.parse(data.expiresAt) <= now.getTime() : false;
        const nextUses = expired ? 1 : (data?.uses ?? 0) + 1;
        tx.set(refs[i]!, {
          key: keys[i],
          uses: nextUses,
          lastUid: uid,
          createdAt: expired || !data?.createdAt ? nowIso : data.createdAt,
          updatedAt: nowIso,
          expiresAt
        });
      }
      return { allowed: true };
    });
  }

  async releaseGuestDeviceQuota(keys: string[], uid: string, now: Date): Promise<void> {
    if (!keys.length) return;
    const nowIso = now.toISOString();
    const refs = keys.map((key) => this.db.collection('guest_device_quotas').doc(key));
    await this.db.runTransaction(async (tx) => {
      const snaps = await Promise.all(refs.map((ref) => tx.get(ref)));
      for (let i = 0; i < refs.length; i++) {
        const snap = snaps[i]!;
        if (!snap.exists) continue;
        const data = snap.data() as { uses?: number; lastUid?: string } | undefined;
        if (data?.lastUid !== uid) continue;
        const nextUses = Math.max(0, (data?.uses ?? 0) - 1);
        tx.update(refs[i]!, { uses: nextUses, updatedAt: nowIso });
      }
    });
  }

  async consumeGuestAiUse(userId: string, now: Date, limit = 1): Promise<{ allowed: boolean; used: number }> {
    const userRef = this.userDoc(userId);
    const nowIso = now.toISOString();
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(userRef);
      const data = snap.exists ? (snap.data() as UserProfile) : undefined;
      const used = Math.max(0, data?.guestAiUsed ?? 0);
      if (used >= limit) {
        return { allowed: false, used };
      }
      const nextUsed = used + 1;
      if (snap.exists) {
        tx.update(userRef, { guestAiUsed: nextUsed, lastActiveAt: nowIso, updatedAt: nowIso });
      } else {
        tx.set(userRef, {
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
    });
  }

  async releaseGuestAiUse(userId: string, now: Date): Promise<void> {
    const userRef = this.userDoc(userId);
    const nowIso = now.toISOString();
    await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists) return;
      const data = snap.data() as UserProfile;
      const used = Math.max(0, data.guestAiUsed ?? 0);
      if (used <= 0) return;
      tx.update(userRef, { guestAiUsed: used - 1, updatedAt: nowIso });
    });
  }

  async touchUserLastActive(userId: string, nowIso: string): Promise<void> {
    const userRef = this.userDoc(userId);
    await userRef.set({ lastActiveAt: nowIso }, { merge: true });
  }

  async listInactiveGuestUsers(cutoffIso: string, limit = 100): Promise<UserProfile[]> {
    const snap = await this.db
      .collection('users')
      .where('isGuest', '==', true)
      .where('lastActiveAt', '<', cutoffIso)
      .limit(limit)
      .get();
    return snap.docs
      .map((doc) => doc.data() as UserProfile)
      .filter((u) => u.isGuest === true && u.tier !== 'free' && u.tier !== 'paid');
  }

  async mergeGuestAccountData(
    guestAccountId: string,
    targetAccountId: string,
    nowIso: string
  ): Promise<{ foodLogs: number; activityLogs: number; weightLogs: number; savedMeals: number }> {
    if (guestAccountId === targetAccountId) {
      return { foodLogs: 0, activityLogs: 0, weightLogs: 0, savedMeals: 0 };
    }
    const srcRef = this.userDoc(guestAccountId);
    const dstRef = this.userDoc(targetAccountId);
    const counts = { foodLogs: 0, activityLogs: 0, weightLogs: 0, savedMeals: 0 };

    const copyCollection = async (
      name: 'foodLogs' | 'activityLogs' | 'weightLogs' | 'savedMeals' | 'diaryDays',
      patch?: (data: Record<string, unknown>) => Record<string, unknown>
    ) => {
      const snap = await srcRef.collection(name).get();
      if (snap.empty) return 0;
      let copied = 0;
      const batch = this.db.batch();
      for (const doc of snap.docs) {
        const targetDoc = dstRef.collection(name).doc(doc.id);
        const existing = await targetDoc.get();
        if (existing.exists) continue;
        const payload = patch ? patch(doc.data() as Record<string, unknown>) : doc.data();
        batch.set(targetDoc, stripUndefined(payload));
        copied++;
      }
      if (copied > 0) await batch.commit();
      return copied;
    };

    counts.foodLogs = await copyCollection('foodLogs', (d) => ({ ...d, telegramId: targetAccountId }));
    counts.activityLogs = await copyCollection('activityLogs', (d) => ({ ...d, telegramId: targetAccountId }));
    counts.weightLogs = await copyCollection('weightLogs');
    counts.savedMeals = await copyCollection('savedMeals');
    await copyCollection('diaryDays');

    const linksSnap = await this.db.collection('accountLinks').where('accountId', '==', guestAccountId).get();
    if (!linksSnap.empty) {
      const batch = this.db.batch();
      for (const doc of linksSnap.docs) batch.delete(doc.ref);
      await batch.commit();
    }
    await this.db.collection('aiQuotas').doc(guestAccountId).delete().catch(() => {});
    await this.db.collection('allowedUsers').doc(`id_${guestAccountId}`).delete().catch(() => {});
    await dstRef.set({ updatedAt: nowIso, lastActiveAt: nowIso }, { merge: true });
    await this.db.recursiveDelete(srcRef);
    return counts;
  }
}
