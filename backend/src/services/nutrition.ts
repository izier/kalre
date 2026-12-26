import type {
  ActivityLevel,
  ActivityLog,
  ActivityTotals,
  DailyAggregation,
  DailyTargets,
  FoodItem,
  FoodLog,
  Gender,
  GoalType,
  MacroTotals,
  MealType,
  UserProfile,
  WeeklyReview,
  WeeklyStats,
  WeightLog
} from '../types/domain.js';
import { scaleMealItems } from './foodComponents.js';

export const DEFAULT_TIMEZONE = 'Asia/Jakarta';
export const MIN_COACHING_AGE = 19;
export const DEFAULT_DAILY_TARGETS: DailyTargets = {
  bmr: 1600, tdee: 2200, calories: 2000, proteinG: 120, carbsG: 220, fatG: 65, fiberG: 28
};
export const DEFAULT_QUICK_TARGETS: DailyTargets = {
  method: 'starter-2000', bmr: 1500, tdee: 2000, calories: 2000, proteinG: 100, carbsG: 225, fatG: 67, fiberG: 28
};

// 2023 Dietary Reference Intakes for Energy, adults 19+. Coefficients use cm and kg.
// https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables/equations-estimate-energy-requirement.html
const ACTIVITY_CATEGORY: Record<ActivityLevel, 0 | 1 | 2 | 3> = {
  sedentary: 0, light: 1, moderate: 1, active: 2, very_active: 3
};

const EER_COEFFICIENTS = {
  male: [[753.07, -10.83, 6.50, 14.10], [581.47, -10.83, 8.30, 14.94],
    [1004.82, -10.83, 6.52, 15.91], [-517.88, -10.83, 15.61, 19.11]],
  female: [[584.90, -7.01, 5.72, 11.71], [575.77, -7.01, 6.60, 12.14],
    [710.25, -7.01, 6.54, 12.34], [511.83, -7.01, 9.07, 12.56]]
};

export interface TargetCalcInput {
  gender: Gender;
  age: number;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  goal: GoalType;
  goalPace?: import('../types/domain.js').GoalPace;
  targetWeightKg?: number | null;
}

export function isCoachingAge(age: number | undefined): boolean {
  return typeof age === 'number' && Number.isInteger(age) && age >= MIN_COACHING_AGE && age <= 100;
}

export function isBelowCoachingAge(age: number | undefined): boolean {
  return typeof age === 'number' && Number.isInteger(age) && age >= 1 && age < MIN_COACHING_AGE;
}

export function hasFullEerProfile(user: UserProfile): user is UserProfile & TargetCalcInput {
  return isCoachingAge(user.age) && (user.gender === 'male' || user.gender === 'female') &&
    typeof user.heightCm === 'number' && user.heightCm >= 100 && user.heightCm <= 240 &&
    typeof user.weightKg === 'number' && user.weightKg >= 30 && user.weightKg <= 300 &&
    Boolean(user.activityLevel && Object.hasOwn(ACTIVITY_CATEGORY, user.activityLevel)) &&
    (user.goal === 'gain' || user.goal === 'lose' || user.goal === 'maintain');
}

export function isStarterProfile(user: UserProfile): boolean {
  if (isBelowCoachingAge(user.age)) return false;
  return Boolean(user.quickSetupSkipped || user.targets?.method === 'starter-2000');
}

export function hasCoachingProfile(user: UserProfile): user is UserProfile & { goal: GoalType } {
  return hasFullEerProfile(user) || isStarterProfile(user);
}

export function effectiveGoal(weightKg: number, heightCm: number, goal: GoalType, targetWeightKg?: number | null): GoalType {
  const heightM = heightCm / 100;
  if (goal === 'lose' && Math.min(weightKg, targetWeightKg ?? weightKg) / (heightM * heightM) < 18.5) return 'maintain';
  if (targetWeightKg != null && (goal === 'gain' ? weightKg >= targetWeightKg : weightKg <= targetWeightKg)) return 'maintain';
  return goal;
}

function startingGainCalories(tdee: number, pace: import('../types/domain.js').GoalPace = 'moderate'): number {
  const multiplier = pace === 'gentle' ? 1.03 : pace === 'faster' ? 1.08 : 1.05;
  return Math.round(tdee * multiplier);
}

export function boundGainCalories(tdee: number, calories: number): number {
  return Math.min(Math.round(tdee * 1.10), Math.max(tdee, calories));
}

export function calculateDailyTargets(input: TargetCalcInput): DailyTargets {
  if (!isCoachingAge(input.age)) throw new RangeError('Adult energy equations require age 19–100');
  const bmrRaw =
    10 * input.weightKg +
    6.25 * input.heightCm -
    5 * input.age +
    (input.gender === 'male' ? 5 : -161);

  const bmr = Math.round(bmrRaw);
  const [constant, age, height, weight] = EER_COEFFICIENTS[input.gender][ACTIVITY_CATEGORY[input.activityLevel]];
  const tdee = Math.round(constant + age * input.age + height * input.heightCm + weight * input.weightKg);

  const floor = input.gender === 'male' ? 1500 : 1200;
  const goal = effectiveGoal(input.weightKg, input.heightCm, input.goal, input.targetWeightKg);
  const pace = input.goalPace ?? 'moderate';
  let calories = tdee;
  if (goal === 'lose') {
    const deficit = pace === 'gentle'
      ? Math.min(275, tdee * 0.12)
      : pace === 'faster'
        ? Math.min(750, tdee * 0.25)
        : Math.min(500, tdee * 0.2);
    calories = Math.min(tdee, Math.max(floor, tdee - deficit));
  } else if (goal === 'gain') {
    const multiplier = pace === 'gentle' ? 1.03 : pace === 'faster' ? 1.08 : 1.05;
    calories = Math.round(tdee * multiplier);
  }
  return targetsForCalories(bmr, tdee, input.weightKg, Math.round(calories), goal);
}

function starterTargetsForGoal(goal: GoalType, gender?: Gender): DailyTargets {
  if (goal === 'maintain') return { ...DEFAULT_QUICK_TARGETS };
  const floor = gender === 'male' ? 1500 : 1200;
  const calories = goal === 'lose' ? Math.max(floor, 1700) : 2200;
  const proteinG = goal === 'gain' ? 110 : 100;
  const fatG = Math.round((calories * 0.30) / 9);
  const carbsG = Math.max(0, Math.round((calories - proteinG * 4 - fatG * 9) / 4));
  const fiberG = Math.round((calories / 1000) * 14);
  return { method: 'starter-2000', bmr: 1500, tdee: 2000, calories, proteinG, carbsG, fatG, fiberG };
}

export function calculateProfileTargets(
  user: UserProfile,
  goal: GoalType = user.goal ?? 'maintain',
  targetWeightKg = user.targetWeightKg,
  goalPace = user.goalPace
): DailyTargets {
  const profile = { ...user, goal, targetWeightKg, goalPace };
  if (hasFullEerProfile(profile)) return calculateDailyTargets(profile);
  if (isStarterProfile(profile)) return starterTargetsForGoal(goal, profile.gender);
  throw new RangeError('Complete the adult nutrition profile first');
}

export function weighInProfileUpdate(user: UserProfile, log: WeightLog) {
  const update = { weightKg: log.weightKg, updatedAt: log.loggedAt };
  const profile = { ...user, ...update };
  if (profile.onboardingStep !== 'done' || !hasFullEerProfile(profile)) return update;

  const { heightCm, goal, targetWeightKg, weightKg } = profile;
  const previous = user.targets;
  const previousGoal = hasFullEerProfile(user)
    ? effectiveGoal(user.weightKg, heightCm, goal, targetWeightKg)
    : undefined;
  const currentGoal = effectiveGoal(weightKg, heightCm, goal, targetWeightKg);
  let targets = calculateDailyTargets(profile);

  // A gain review can adjust the starting surplus. Carry that adjustment to the new maintenance estimate.
  if (currentGoal === 'gain' && previousGoal === 'gain' && previous?.method === 'eer-2023' &&
      previous.tdee > 0 && boundGainCalories(previous.tdee, previous.calories) === previous.calories) {
    const adjustment = previous.calories - startingGainCalories(previous.tdee, profile.goalPace);
    targets = targetsForCalories(targets.bmr, targets.tdee, weightKg, boundGainCalories(targets.tdee, targets.calories + adjustment), 'gain');
  }

  // A new weigh-in does not restart the review period for the same nutrition goal.
  return {
    ...update, targets,
    ...(previous?.method !== targets.method || previousGoal !== currentGoal ? { targetUpdatedAt: log.loggedAt } : {})
  };
}

export function targetsForCalories(bmr: number, tdee: number, weightKg: number, calories: number, goal: GoalType): DailyTargets {
  const minProteinG = Math.ceil((calories * 0.1) / 4);
  const maxProteinG = Math.floor((calories * 0.30) / 4);
  const targetProteinByWeight = Math.round(
    weightKg * (goal === 'gain' ? 1.6 : goal === 'lose' ? 1.2 : 1.0)
  );
  const proteinG = Math.max(minProteinG, Math.min(maxProteinG, targetProteinByWeight));

  const fatG = Math.round((calories * 0.25) / 9);
  const remainingKcal = Math.max(0, calories - proteinG * 4 - fatG * 9);
  const carbsG = Math.round(remainingKcal / 4);
  const fiberG = Math.round((calories / 1000) * 14);

  return { method: 'eer-2023', bmr, tdee, calories, proteinG, carbsG, fatG, fiberG };
}

export function roundMacro(val: number): number {
  return Math.round(val * 10) / 10;
}

export function scaleFoodLog(
  items: FoodItem[],
  multiplier: number
): { items: FoodItem[]; totals: MacroTotals } {
  return scaleMealItems(items, multiplier);
}

export function sumMacros(logs: FoodLog[]): MacroTotals {
  const hasSugar = logs.some((log) => log.totals.sugarG !== undefined);
  return logs.reduce<MacroTotals>(
    (acc, log) => ({
      calories: acc.calories + log.totals.calories,
      proteinG: roundMacro(acc.proteinG + log.totals.proteinG),
      carbsG: roundMacro(acc.carbsG + log.totals.carbsG),
      fatG: roundMacro(acc.fatG + log.totals.fatG),
      fiberG: roundMacro(acc.fiberG + (log.totals.fiberG ?? 0)),
      ...(hasSugar ? { sugarG: roundMacro((acc.sugarG ?? 0) + (log.totals.sugarG ?? 0)) } : {})
    }),
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 }
  );
}

export function sumActivityTotals(activities: ActivityLog[]): ActivityTotals {
  const durationSeconds = activities.reduce((total, act) => total + (act.reportedDurationSeconds ?? act.durationMin * 60), 0);
  return {
    caloriesBurned: activities.reduce((total, act) => total + act.caloriesBurned, 0),
    durationMin: Math.round(durationSeconds / 60),
    ...(activities.some((act) => act.reportedDurationSeconds !== undefined) ? { durationSeconds } : {}),
    sessionsCount: activities.length
  };
}

export function scaleActivityLog(
  log: Pick<ActivityLog, 'durationMin' | 'caloriesBurned'>,
  factor: number
): { durationMin: number; caloriesBurned: number } {
  return {
    durationMin: Math.max(1, Math.round(log.durationMin * factor)),
    caloriesBurned: Math.max(1, Math.round(log.caloriesBurned * factor))
  };
}

export function adjustActivityDuration(
  log: Pick<ActivityLog, 'durationMin' | 'caloriesBurned'>,
  deltaMin: number
): { durationMin: number; caloriesBurned: number } {
  const prevDuration = Math.max(1, log.durationMin);
  const nextDuration = Math.max(5, prevDuration + deltaMin);
  const ratio = nextDuration / prevDuration;
  return {
    durationMin: nextDuration,
    caloriesBurned: Math.max(1, Math.round(log.caloriesBurned * ratio))
  };
}

export function getLocalDateParts(
  date: Date = new Date(),
  timeZone: string = DEFAULT_TIMEZONE
): { dateKey: string; hour: number; minute: number; hhmm: string; dayOfWeek: number } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short'
  });

  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '';

  const year = get('year');
  const month = get('month');
  const day = get('day');
  let hour = Number.parseInt(get('hour'), 10);
  if (hour === 24) hour = 0;
  const minute = Number.parseInt(get('minute'), 10);

  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6
  };
  const dayOfWeek = weekdayMap[get('weekday')] ?? 0;

  return {
    dateKey: `${year}-${month}-${day}`,
    hour,
    minute,
    hhmm: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    dayOfWeek
  };
}

export function getLocalDateKey(date: Date = new Date(), timeZone: string = DEFAULT_TIMEZONE): string {
  return getLocalDateParts(date, timeZone).dateKey;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return utc.toISOString().slice(0, 10);
}

export function getPastDateKeys(endDateKey: string, days: number): string[] {
  const result: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    result.push(shiftDateKey(endDateKey, -i));
  }
  return result;
}

export function computeStreak(dateKeysWithLogs: Iterable<string>, todayKey: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(todayKey)) return 0;
  const loggedSet = new Set(dateKeysWithLogs);
  if (loggedSet.size === 0) return 0;

  let cursor = loggedSet.has(todayKey) ? todayKey : shiftDateKey(todayKey, -1);
  if (!loggedSet.has(cursor)) return 0;

  let streak = 0;
  while (loggedSet.has(cursor)) {
    streak += 1;
    cursor = shiftDateKey(cursor, -1);
  }
  return streak;
}

export function aggregateDailySeries(
  logs: FoodLog[],
  dateKeys: string[],
  targetCalories: number,
  activities: ActivityLog[] = []
): DailyAggregation[] {
  const byDate = new Map<string, FoodLog[]>();
  for (const log of logs) {
    const arr = byDate.get(log.dateKey) ?? [];
    arr.push(log);
    byDate.set(log.dateKey, arr);
  }

  const actsByDate = new Map<string, ActivityLog[]>();
  for (const act of activities) {
    const arr = actsByDate.get(act.dateKey) ?? [];
    arr.push(act);
    actsByDate.set(act.dateKey, arr);
  }

  return dateKeys.map((dateKey) => {
    const dayLogs = byDate.get(dateKey) ?? [];
    const totals = sumMacros(dayLogs);
    const actTotals = sumActivityTotals(actsByDate.get(dateKey) ?? []);
    return {
      dateKey,
      calories: totals.calories,
      proteinG: totals.proteinG,
      carbsG: totals.carbsG,
      fatG: totals.fatG,
      fiberG: totals.fiberG,
      targetCalories,
      mealsCount: dayLogs.length,
      caloriesBurned: actTotals.caloriesBurned,
      activeMinutes: actTotals.durationMin
    };
  });
}

export function computeWeeklyStats(
  logs: FoodLog[],
  weights: WeightLog[],
  targets: DailyTargets,
  weekStart: string,
  weekEnd: string,
  activities: ActivityLog[] = []
): WeeklyStats {
  const dateKeys = getPastDateKeys(weekEnd, 7);
  const series = aggregateDailySeries(logs, dateKeys, targets.calories, activities);
  const activeDays = series.filter((d) => d.mealsCount > 0);
  const daysLogged = activeDays.length;
  const consistencyPct = Math.round((daysLogged / 7) * 100);

  const avgCalories =
    daysLogged > 0
      ? Math.round(activeDays.reduce((s, d) => s + d.calories, 0) / daysLogged)
      : 0;
  const avgProteinG =
    daysLogged > 0
      ? roundMacro(activeDays.reduce((s, d) => s + d.proteinG, 0) / daysLogged)
      : 0;
  const avgCarbsG =
    daysLogged > 0
      ? roundMacro(activeDays.reduce((s, d) => s + d.carbsG, 0) / daysLogged)
      : 0;
  const avgFatG =
    daysLogged > 0
      ? roundMacro(activeDays.reduce((s, d) => s + d.fatG, 0) / daysLogged)
      : 0;

  const sortedWeights = [...weights]
    .filter((w) => w.dateKey >= weekStart && w.dateKey <= weekEnd)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const startWeightKg = sortedWeights[0]?.weightKg;
  const endWeightKg = sortedWeights[sortedWeights.length - 1]?.weightKg;
  const weightDeltaKg =
    startWeightKg !== undefined && endWeightKg !== undefined && sortedWeights.length >= 2
      ? roundMacro(endWeightKg - startWeightKg)
      : undefined;

  const actTotals = sumActivityTotals(activities);

  return {
    weekStart,
    weekEnd,
    daysLogged,
    consistencyPct,
    avgCalories,
    targetCalories: targets.calories,
    avgProteinG,
    avgCarbsG,
    avgFatG,
    startWeightKg,
    endWeightKg,
    weightDeltaKg,
    totalMealsLogged: logs.length,
    totalCaloriesBurned: actTotals.caloriesBurned,
    totalActiveMinutes: actTotals.durationMin,
    workoutSessions: actTotals.sessionsCount
  };
}

export function inferMealTypeByHour(hour: number): MealType {
  if (hour >= 5 && hour <= 10) return 'breakfast';
  if (hour >= 11 && hour <= 15) return 'lunch';
  if (hour >= 17 && hour <= 21) return 'dinner';
  return 'snack';
}

export function computeDailySignature(
  dateKey: string,
  logs: FoodLog[],
  activities: ActivityLog[],
  targets?: DailyTargets
): string {
  const foodPart = logs
    .map((l) => `${l.id}:${l.mealType}:${l.totals.calories}:${l.totals.proteinG}:${l.multiplier}:${l.items.length}`)
    .sort()
    .join('|');
  const actPart = activities
    .map((a) => `${a.id}:${a.name}:${a.durationMin}:${a.intensity}:${a.caloriesBurned}`)
    .sort()
    .join('|');
  return `logged-intake-v1#${dateKey}#${targets?.calories ?? DEFAULT_DAILY_TARGETS.calories}:${targets?.proteinG ?? DEFAULT_DAILY_TARGETS.proteinG}#${foodPart}#${actPart}`;
}

export function isWeeklyReviewStale(
  review: WeeklyReview,
  logs: FoodLog[],
  weights: WeightLog[],
  targets: DailyTargets,
  activities: ActivityLog[]
): boolean {
  if (review.summaryMethod !== 'logged-intake-v1' && review.summaryMethod !== 'observed-v2' && review.summaryMethod !== 'ai-coaching-v3') return true;
  const weekLogs = logs.filter(
    (l) => l.dateKey >= review.weekStart && l.dateKey <= review.weekEnd
  );
  const weekActs = activities.filter(
    (a) => a.dateKey >= review.weekStart && a.dateKey <= review.weekEnd
  );
  const live = computeWeeklyStats(
    weekLogs,
    weights,
    targets,
    review.weekStart,
    review.weekEnd,
    weekActs
  );
  return (
    live.totalMealsLogged !== review.stats.totalMealsLogged ||
    live.avgCalories !== review.stats.avgCalories ||
    live.targetCalories !== review.stats.targetCalories ||
    live.avgProteinG !== review.stats.avgProteinG ||
    live.avgCarbsG !== review.stats.avgCarbsG ||
    live.avgFatG !== review.stats.avgFatG ||
    live.daysLogged !== review.stats.daysLogged ||
    live.workoutSessions !== (review.stats.workoutSessions ?? 0) ||
    live.totalCaloriesBurned !== (review.stats.totalCaloriesBurned ?? 0) ||
    live.weightDeltaKg !== review.stats.weightDeltaKg
  );
}

export interface GoalProjection {
  currentKg: number;
  targetKg: number;
  deltaKg: number;
  weeklyPaceKg: number;
  estimatedWeeks: number;
  estimatedDateKey: string;
  rangeWeeks: [number, number];
  milestones: string[];
}

export function projectGoalTimeline(params: {
  currentKg?: number | null;
  targetWeightKg?: number | null;
  targets?: Pick<DailyTargets, 'calories' | 'tdee'>;
  goal?: GoalType;
  todayKey: string;
  lang: 'id' | 'en';
}): GoalProjection | null {
  const { currentKg, targetWeightKg, targets, goal, todayKey, lang } = params;
  if (!currentKg || !targetWeightKg || !targets || goal === 'maintain') return null;
  const deltaKg = Math.round((targetWeightKg - currentKg) * 10) / 10;
  if (Math.abs(deltaKg) < 0.3) return null;

  const dailyDelta = targets.calories - targets.tdee;
  if (Math.abs(dailyDelta) < 50) return null;
  if ((deltaKg < 0 && dailyDelta > 0) || (deltaKg > 0 && dailyDelta < 0)) return null;

  const weeklyPaceKg = Math.round(((dailyDelta * 7) / 7700) * 100) / 100;
  if (Math.abs(weeklyPaceKg) < 0.05) return null;

  const estimatedWeeks = Math.max(1, Math.min(104, Math.round(Math.abs(deltaKg) / Math.abs(weeklyPaceKg))));
  const estimatedDateKey = shiftDateKey(todayKey, estimatedWeeks * 7);
  const rangeWeeks: [number, number] = [
    Math.max(1, Math.round(estimatedWeeks * 0.85)),
    Math.max(estimatedWeeks + 1, Math.round(estimatedWeeks * 1.15))
  ];
  const monthlyKg = Math.round(Math.abs(weeklyPaceKg) * 4 * 10) / 10;
  const id = lang === 'id';
  const dirLabel = deltaKg < 0 ? (id ? 'turun' : 'lose') : (id ? 'naik' : 'gain');

  const milestones = id
    ? [
        'Ritme dan perubahan awal biasanya mulai terasa dalam 2–3 minggu.',
        `Estimasi progres bulan pertama sekitar ${dirLabel} ${monthlyKg} kg bila konsisten.`,
        `Perkiraan mencapai ${targetWeightKg} kg dalam ${rangeWeeks[0]}–${rangeWeeks[1]} minggu.`
      ]
    : [
        'Initial momentum and routine shifts typically show in 2–3 weeks.',
        `Estimated first-month pace: ${dirLabel} ~${monthlyKg} kg with steady logging.`,
        `Projected to reach ${targetWeightKg} kg in roughly ${rangeWeeks[0]}–${rangeWeeks[1]} weeks.`
      ];

  return {
    currentKg,
    targetKg: targetWeightKg,
    deltaKg,
    weeklyPaceKg,
    estimatedWeeks,
    estimatedDateKey,
    rangeWeeks,
    milestones
  };
}
