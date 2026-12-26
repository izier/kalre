import type { PersonalCoaching } from './personalCoaching.js';
import type { TrainerInterest } from './growthPilot.js';

export type Language = 'id' | 'en';
export type Gender = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type GoalType = 'lose' | 'maintain' | 'gain';
export type GoalPace = 'gentle' | 'moderate' | 'faster';
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type AccessMode = 'invite_only' | 'open';
export type ActivityIntensity = 'low' | 'moderate' | 'high';

export type ActivityPreferenceKind = 'walking' | 'running' | 'cycling' | 'strength' | 'mobility' | 'swimming';

export interface ActivityPreferences {
  preferred: ActivityPreferenceKind[];
  approved: ActivityPreferenceKind[];
  restrictions: string;
  noEquipment: boolean;
  poolAccess: boolean;
  lowImpact: boolean;
  maxMinutes: number | null;
  maxIntensity: ActivityIntensity;
}

export type OnboardingStep =
  | 'language'
  | 'gender'
  | 'age'
  | 'height'
  | 'weight'
  | 'target_weight'
  | 'activity'
  | 'goal'
  | 'preferences'
  | 'done';

export interface DailyTargets {
  method?: 'eer-2023' | 'starter-2000';
  bmr: number;
  tdee: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
}

export interface ReminderSettings {
  enabled: boolean;
  weeklyEnabled?: boolean;
  weeklyClaim?: { dateKey: string; id: string; expiresAt: number } | null;
  breakfast: string; // HH:mm
  lunch: string; // HH:mm
  dinner: string; // HH:mm
  eveningCheckin: string; // HH:mm
  weeklyReviewDay: number; // 0 (Sun) - 6 (Sat)
  weeklyReviewTime: string; // HH:mm
  lastSent: Record<string, string>; // key -> YYYY-MM-DD (or weekKey)
}

export type AccountProvider = 'telegram' | 'firebase';

export interface AccountLinkRecord {
  id: string; // "tg:<telegramId>" | "fb:<firebaseUid>"
  provider: AccountProvider;
  providerId: string;
  accountId: string;
  email?: string;
  signInProvider?: string;
  username?: string;
  linkedAt: string;
}

export interface LinkedProvidersSummary {
  telegramId?: string;
  telegramUsername?: string;
  firebaseUid?: string;
  email?: string;
  firebaseProvider?: string;
  linkedAt: string;
}

export interface RevokedProviderTombstone {
  provider: AccountProvider;
  providerId: string;
  unlinkedAt: string;
}

export interface UserProfile {
  telegramId: string;
  telegramChatStarted?: boolean;
  firstName?: string;
  username?: string;
  language: Language;
  timezone: string;
  isGuest?: boolean;
  tier?: 'guest' | 'free' | 'paid';
  guestAiUsed?: number;
  lastActiveAt?: string;
  firebaseUid?: string;
  upgradedAt?: string;
  gender?: Gender;
  age?: number;
  heightCm?: number;
  weightKg?: number;
  targetWeightKg?: number | null;
  activityLevel?: ActivityLevel;
  goal?: GoalType;
  goalPace?: GoalPace;
  dietaryPreferences?: string;
  activityPreferences?: ActivityPreferences;
  mealRegion?: string;
  foodBudget?: FoodBudget;
  personalCoaching?: PersonalCoaching;
  growthVisit?: string;
  trainerInterest?: TrainerInterest | null;
  targets?: DailyTargets;
  targetUpdatedAt?: string;
  targetReviewDismissedUntil?: string;
  diaryRevision?: number;
  reminders: ReminderSettings;
  onboardingStep: OnboardingStep;
  chatMode: 'default' | 'consult';
  pendingEdit?: { kind: 'food' | 'activity'; logId: string } | null;
  linkedProviders?: LinkedProvidersSummary;
  revokedProviders?: RevokedProviderTombstone[];
  quickSetupSkipped?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PortionBasis {
  portion: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  sugarG?: number;
  alcoholG?: number;
}

export interface FoodItem extends PortionBasis {
  name: string;
  referenceId?: number;
  evidence?: FoodEvidence;
  portionBasis?: PortionBasis;
  portionFactor?: number;
  portionUnverified?: true;
}

export type FoodEvidence =
  | { kind: 'reference'; source: 'TKPI' | 'USDA'; code: string; version: string; page?: number; preparation?: string; estimatedGrams?: number }
  | { kind: 'catalog'; source: 'TKPI' | 'USDA' | 'Kalre'; code: string; preparation?: string; estimatedGrams?: number }
  | { kind: 'barcode'; source: 'OFF' | 'BPOM-OCR' | 'Kalre'; code: string; estimatedGrams?: number }
  | { kind: 'estimate'; estimatedGrams?: number }
  | { kind: 'manual' };

export interface BarcodeProduct {
  code: string;
  name: string;
  brand?: string;
  servingLabel: string;
  servingGrams: number;
  servingsPerPack?: number;
  per100g: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fiberG: number;
    sugarG?: number;
  };
  source: 'OFF' | 'BPOM-OCR' | 'Kalre';
  updatedAt: string;
}

export interface AiCacheEntry {
  key: string;
  promptVersion: string;
  feature: AiFeature;
  language: Language;
  value: unknown;
  createdAt: string;
  expireAt: string;
}

export interface MacroTotals {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sugarG?: number;
}

export interface NutritionOverride {
  originalTotals: MacroTotals;
}

export interface DiaryEditReceipt {
  requestId: string;
  fingerprint: string;
}

export interface FoodLog {
  id: string;
  telegramId: string;
  dateKey: string; // YYYY-MM-DD in user's timezone
  loggedAt: string; // ISO timestamp
  source: 'photo' | 'text' | 'webapp' | 'plan';
  planned?: PlannedEntry;
  mealCheck?: true;
  servingConfirmation?: string;
  repeated?: true;
  paidIdr?: number | null;
  revision?: number;
  editReceipt?: DiaryEditReceipt;
  mealType: MealType;
  rawInput: string;
  items: FoodItem[];
  totals: MacroTotals;
  nutritionOverride?: NutritionOverride | null;
  multiplier: number;
  aiNote?: string;
  clarification?: string | null;
  confidence?: 'high' | 'medium' | 'low';
  status: 'pending' | 'confirmed';
  messageId?: number;
}

export interface SavedMeal {
  id: string;
  name: string;
  vendor: string;
  mealType: MealType;
  items: FoodItem[];
  totals: MacroTotals;
  nutritionOverride?: NutritionOverride | null;
  updatedAt: string;
}

export type RepeatSource = { kind: 'saved' | 'log'; id: string };
export interface RepeatMealRequest {
  source: RepeatSource;
  dateKey: string;
  requestId: string;
  mealType?: MealType;
}

export interface DiaryDay {
  dateKey: string;
  status: 'complete' | 'partial' | 'unsure';
  skipped: MealType[];
}

export interface DiaryCoverage {
  complete: number;
  partial: number;
  unsure: number;
  skipped: number;
}

export interface WeightLog {
  dateKey: string; // YYYY-MM-DD
  weightKg: number;
  note?: string;
  loggedAt: string;
}

export interface IntakeProgress {
  caloriesEaten: number;
  caloriesTarget: number;
  caloriesRemaining: number;
  proteinEatenG: number;
  proteinTargetG: number;
  proteinRemainingG: number;
}

export interface WeightTrend {
  averageKg: number | null;
  weeklyChangeKg: number | null;
}

export interface TargetSuggestion {
  currentCalories: number;
  proposedCalories: number;
  weeklyChangeKg: number;
}

export interface MealSuggestion {
  title: string;
  description: string;
  calories: number;
  proteinG: number;
}

export interface MealPlanItem {
  mealType: MealType;
  title: string;
  description: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  ingredients?: FoodItem[];
  revision?: number;
  quotedPriceIdr?: number;
  prepMinutes?: number;
}

export interface MealPlanDay {
  dayLabel: string;
  revision?: number;
  meals: MealPlanItem[];
  totalCalories: number;
  adaptation?: { dateKey: string; previous: { itemIndex: number; meal: MealPlanItem }[] };
}

export interface MealPlan {
  id: string;
  period: 'daily' | 'weekly';
  startDateKey?: string;
  createdAt: string;
  days: MealPlanDay[];
  summaryNote: string;
  targetCaloriesSnapshot?: number;
  checked?: true;
  goalSnapshot?: GoalType;
  dietaryPreferencesSnapshot?: string;
  mealRegionSnapshot?: string;
  planningMethod?: 'ingredient-catalog' | 'gemini-checked';
  isStale?: boolean;
}

export interface WeeklyStats {
  weekStart: string;
  weekEnd: string;
  daysLogged: number;
  consistencyPct: number;
  avgCalories: number;
  targetCalories: number;
  avgProteinG: number;
  avgCarbsG: number;
  avgFatG: number;
  startWeightKg?: number;
  endWeightKg?: number;
  weightDeltaKg?: number;
  weightTrend?: WeightTrend;
  totalMealsLogged: number;
  totalCaloriesBurned: number;
  totalActiveMinutes: number;
  workoutSessions: number;
}

export type PassiveSyncSource = 'health_connect' | 'healthkit';

export interface ActivityLog {
  id: string;
  telegramId: string;
  dateKey: string;
  loggedAt: string;
  source: 'photo' | 'text' | 'plan' | 'webapp' | PassiveSyncSource;
  planned?: PlannedEntry;
  name: string;
  durationMin: number;
  intensity: ActivityIntensity | null;
  caloriesBurned: number;
  reportedDurationSeconds?: number;
  activityReference?: ActivityReference | null;
  multiplier: number;
  revision?: number;
  editReceipt?: DiaryEditReceipt;
  aiNote?: string;
  status: 'pending' | 'confirmed';
  messageId?: number;
}

export interface ActivityReference {
  code: string;
  met: number;
  compendium: 'adult-2024' | 'older-adult-2024';
}

export interface ActivityPlanItem {
  title: string;
  category: string;
  durationMin: number;
  intensity: ActivityIntensity;
  estimatedCalories: number;
  activityReference?: ActivityReference;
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
  targetCaloriesSnapshot?: number;
  checked?: true;
  goalSnapshot?: GoalType;
  profileKey?: string;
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

export interface ActivityTotals {
  caloriesBurned: number;
  durationMin: number;
  durationSeconds?: number;
  sessionsCount: number;
}

export interface WeeklyReview {
  id: string; // YYYY-Www or weekEnd dateKey
  weekStart: string;
  weekEnd: string;
  createdAt: string;
  stats: WeeklyStats;
  summary: string;
  summaryMethod?: 'logged-intake-v1' | 'observed-v2' | 'ai-coaching-v3';
  language?: Language;
  coverage?: DiaryCoverage;
  completeMealDays?: number;
  adviceBasis?: string;
  highlights: string[];
  improvements: string[];
  nextWeekFocus: string;
  isStale?: boolean;
  lastForcedAt?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  personalMemoryRevision?: string;
}

export interface DailyAggregation {
  dateKey: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  targetCalories: number;
  mealsCount: number;
  caloriesBurned: number;
  activeMinutes: number;
}

export interface DailyInsight {
  headline: string;
  feedback: string;
  suggestions: string[];
  dateKey?: string;
  historical?: boolean;
  signature?: string;
  generatedAt?: string;
  lastForcedAt?: string;
  language?: Language;
}

export interface AllowedUserRecord {
  id: string; // id_<telegramId> or u_<username>
  telegramId?: string;
  username?: string; // lowercase without @
  displayName?: string;
  status: 'active' | 'revoked';
  source: 'manual' | 'request' | 'stars' | 'trial' | 'iap';
  expiresAt: string | null; // null = lifetime
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AccessRequestRecord {
  telegramId: string;
  username?: string;
  firstName?: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
  resolvedAt?: string;
}

export interface PaymentRecord {
  id: string;
  telegramId: string;
  username?: string;
  currency: 'XTR';
  amount: number;
  daysGranted: number;
  telegramPaymentChargeId: string;
  createdAt: string;
}

export interface AppConfigRecord {
  accessMode: AccessMode;
  updatedAt: string;
}

export interface RegisteredUserSummary {
  telegramId: string;
  firstName?: string;
  username?: string;
  language: Language;
  onboardingStep: OnboardingStep;
  targetCalories?: number;
  goal?: GoalType;
  updatedAt: string;
  accessStatus: 'admin' | 'active' | 'expired' | 'revoked' | 'not_allowed';
  accessExpiresAt: string | null;
}

export interface AdminOverviewPayload {
  accessMode: AccessMode;
  totalUsers: number;
  registeredUsers: RegisteredUserSummary[];
  allowedUsers: AllowedUserRecord[];
  pendingRequests: AccessRequestRecord[];
  recentPayments: PaymentRecord[];
}

export interface DashboardPayload {
  user: Omit<UserProfile, 'personalCoaching'> & {
    personalCoaching?: Pick<PersonalCoaching, 'mode' | 'weeklyGoal' | 'challengeStarted'>;
  };
  todayKey: string;
  todayTotals: MacroTotals;
  todayLogs: FoodLog[];
  todayActivities: ActivityLog[];
  todayActivityTotals: ActivityTotals;
  todaySignature: string;
  selectedDateKey: string;
  diaryDay: DiaryDay;
  selectedDateTotals: MacroTotals;
  selectedDateProgress: IntakeProgress;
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
  loggedPlanEntries: { meal: PlannedEntry[]; activity: PlannedEntry[] };
  unloggedPlanCounts: { meal: number; activity: number };
  reviews: WeeklyReview[];
  isAdmin: boolean;
  accessExpiresAt: string | null;
  aiQuota?: AiQuotaStatus;
}
export type AiChannel = 'web' | 'telegram' | 'benchmark' | 'unknown';
export type AiEntitlementTier = 'trial' | 'paid' | 'admin' | 'unknown';
export type AiFeature =
  | 'food_text'
  | 'food_photo'
  | 'meal_check_text'
  | 'meal_check_photo'
  | 'meal_compare'
  | 'food_refine'
  | 'text_intent'
  | 'activity_text'
  | 'activity_plan'
  | 'meal_plan'
  | 'meal_adapt'
  | 'meal_suggest'
  | 'consult'
  | 'daily_insight'
  | 'weekly_review';

export interface AiUsageEvent {
  id: string;
  userId: string;
  channel: AiChannel;
  feature: AiFeature;
  entitlement?: AiEntitlementTier;
  model: string;
  promptTokens: number;
  outputTokens: number;
  thoughtsTokens: number;
  cachedTokens: number;
  usageMissing: boolean;
  costUsd: number | null;
  latencyMs: number;
  cacheHit: boolean;
  createdAt: string;
}

export interface AiQuotaRecord {
  userId: string;
  trialUsed: number;
  dayKey: string;
  dayUsed: number;
  dayFeatures: Partial<Record<AiFeature, number>>;
  monthKey: string;
  monthUsed: number;
  monthFeatures: Partial<Record<AiFeature, number>>;
  burstWindowStartMs: number;
  burstCount: number;
  reservations?: Record<string, AiQuotaReservation>;
  updatedAt: string;
}

export interface AiQuotaReservation {
  attempt: string;
  feature: AiFeature;
  expiresAt: number;
  dayKey: string;
  monthKey: string;
  trial: boolean;
  purpose?: string;
}

export interface AiQuotaStatus {
  isTrial: boolean;
  isAdmin: boolean;
  isGuest?: boolean;
  guestLimit?: number;
  used: number;
  limit: number | null;
  remaining: number | null;
  pending?: number;
  monthlyUsed?: number;
  monthlyLimit?: number;
}

export interface GuestDeviceQuotaRecord {
  key: string;
  uses: number;
  lastUid: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface AiUsageSummary {
  windowDays: number;
  totalCalls: number;
  cacheHits: number;
  missingUsageCount: number;
  totalCostUsd: number;
  totalCostIdr: number;
  avgLatencyMs: number;
  activeUsersWithAi: number;
  medianUserCostUsd: number | null;
  p90UserCostUsd: number | null;
  p99UserCostUsd?: number | null;
  medianUserCostIdr: number | null;
  p90UserCostIdr: number | null;
  p99UserCostIdr?: number | null;
  medianTrialCostUsd: number | null;
  p90TrialCostUsd: number | null;
  medianPaidCostUsd?: number | null;
  p90PaidCostUsd?: number | null;
  byFeature: Record<string, { calls: number; cacheHits: number; costUsd: number }>;
  byModel: Record<string, { calls: number; costUsd: number }>;
  byChannel: Record<string, { calls: number; costUsd: number }>;
}

import type { FoodBudget } from '../services/mealDecisions.js';

