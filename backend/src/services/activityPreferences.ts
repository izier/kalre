import { z } from 'zod';
import { createHash } from 'node:crypto';
import type { ActivityPlan, ActivityPreferenceKind, UserProfile } from '../types/domain.js';
import { activityChoices, EvidenceInputError, referenceActivity } from './evidence.js';
import type { PlanningProgress } from './planningProgress.js';

const categories = z.enum(['walking', 'running', 'cycling', 'strength', 'mobility', 'swimming']);
export const activityPreferencesInput = z.object({
  preferred: z.array(categories).max(6).transform((values) => [...new Set(values)]),
  approved: z.array(categories).max(6).transform((values) => [...new Set(values)]),
  restrictions: z.string().trim().max(500), noEquipment: z.boolean(), poolAccess: z.boolean(), lowImpact: z.boolean(),
  maxMinutes: z.number().int().min(1).max(120).nullable(), maxIntensity: z.enum(['low', 'moderate', 'high'])
});

const activityKinds: Record<string, ActivityPreferenceKind> = {
  walk_easy: 'walking', walk_moderate: 'walking', walk_brisk: 'walking', jog: 'running', run: 'running',
  cycle_easy: 'cycling', cycle: 'cycling', stationary_cycle: 'cycling', strength: 'strength', strength_vigorous: 'strength',
  bodyweight: 'strength', yoga: 'mobility', stretch: 'mobility', swim: 'swimming', swim_laps: 'swimming'
};

const intensityRank = { low: 0, moderate: 1, high: 2 };
const tools = new Set(['cycle_easy', 'cycle', 'stationary_cycle', 'strength', 'strength_vigorous']);
const impact = new Set(['jog', 'run', 'bodyweight', 'strength_vigorous']);

const activityTitlesId: Record<string, string> = {
  walk_easy: 'Jalan santai di permukaan datar', walk_moderate: 'Jalan sedang di permukaan datar', walk_brisk: 'Jalan cepat di permukaan datar',
  jog: 'Joging', run: 'Lari', cycle_easy: 'Bersepeda santai', cycle: 'Bersepeda', stationary_cycle: 'Sepeda statis',
  strength: 'Latihan beban', strength_vigorous: 'Latihan beban berat', bodyweight: 'Latihan beban tubuh', yoga: 'Yoga umum',
  stretch: 'Peregangan ringan', swim: 'Berenang santai', swim_laps: 'Renang gaya bebas santai'
};

export function referencePlanCopy(key: string, language: UserProfile['language'], label: string) {
  return { title: language === 'id' ? activityTitlesId[key] ?? label : label, category: activityKinds[key], description: '' };
}

export function activityPlanLimits(user: UserProfile, progress?: PlanningProgress) {
  const prefs = user.activityPreferences;
  const lang = user.language;
  const restricted = Boolean(prefs?.restrictions);
  if (restricted && (!prefs?.approved.length || !prefs.maxMinutes || prefs.maxIntensity === 'high')) {
    throw new EvidenceInputError(lang === 'id'
      ? 'Untuk batasan aktivitas, pilih aktivitas yang disetujui tenaga kesehatan dan isi batas durasi serta intensitas rendah atau sedang.'
      : 'For activity restrictions, choose activities your healthcare professional cleared and enter a duration limit and a low or moderate intensity limit.');
  }
  const age = user.age!;
  const weight = user.weightKg!;
  const recentIntensity = progress?.intensities;
  const recentLowOrModerate = recentIntensity && !recentIntensity.high && (recentIntensity.low > 0 || recentIntensity.moderate > 0);
  const maxRank = Math.min(intensityRank[prefs?.maxIntensity ?? 'high'], user.activityLevel === 'sedentary' || recentLowOrModerate ? 1 : 2);
  const available = activityChoices(age).filter(({ key }) => {
    const kind = activityKinds[key];
    return (!prefs?.noEquipment || !tools.has(key)) && (!prefs?.lowImpact || !impact.has(key)) &&
      (!prefs || prefs.poolAccess || kind !== 'swimming') && (!restricted || prefs!.approved.includes(kind)) &&
      intensityRank[referenceActivity(key, age, weight, 1, lang).intensity] <= maxRank;
  });
  if (!available.length) throw new EvidenceInputError(lang === 'id'
    ? 'Tidak ada aktivitas dengan rujukan yang cocok dan memenuhi batasanmu.' : 'No reference-based activities match the limits you entered.');
  const recentCap = progress?.typicalActiveMinutes == null ? 120 : Math.max(5, Math.ceil(progress.typicalActiveMinutes * 1.1));
  const maxMinutes = Math.min(120, recentCap, prefs?.maxMinutes ?? 120);
  const preferred = available.filter(({ key }) => prefs?.preferred.includes(activityKinds[key])).map(({ key }) => key);
  return { available, maxMinutes, preferred, restricted };
}

export function activityPlanProfileKey(user: UserProfile): string {
  const prefs = user.activityPreferences;
  return createHash('sha256').update(JSON.stringify([user.goal, user.activityLevel, user.age, user.weightKg, user.targetWeightKg ?? null, prefs && [
    [...prefs.preferred].sort(), [...prefs.approved].sort(), prefs.restrictions, prefs.noEquipment, prefs.poolAccess,
    prefs.lowImpact, prefs.maxMinutes, prefs.maxIntensity
  ]])).digest('base64url');
}

export function activityPlanForProfile(plan: ActivityPlan | null, user: UserProfile) {
  return plan ? { ...plan, isStale: !plan.checked || plan.goalSnapshot !== user.goal ||
    (plan.profileKey === undefined ? Boolean(user.activityPreferences) : plan.profileKey !== activityPlanProfileKey(user)) } : null;
}
