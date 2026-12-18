import type { UserProfile } from '../types/domain.js';

export const mealRegions = ['ID', 'MY', 'SG', 'TH', 'VN', 'PH', 'IN', 'AU', 'US', 'GB', '001'] as const;

export function isMealRegion(value: unknown): value is typeof mealRegions[number] {
  return typeof value === 'string' && (mealRegions as readonly string[]).includes(value);
}

const regionsByZone: Record<string, typeof mealRegions[number]> = {
  'Asia/Jakarta': 'ID', 'Asia/Pontianak': 'ID', 'Asia/Makassar': 'ID', 'Asia/Ujung_Pandang': 'ID', 'Asia/Jayapura': 'ID',
  'Asia/Kuala_Lumpur': 'MY', 'Asia/Kuching': 'MY', 'Asia/Singapore': 'SG', 'Asia/Bangkok': 'TH',
  'Asia/Ho_Chi_Minh': 'VN', 'Asia/Saigon': 'VN', 'Asia/Manila': 'PH', 'Asia/Kolkata': 'IN', 'Europe/London': 'GB',
  'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Los_Angeles': 'US'
};

export function resolveMealRegion(user: Pick<UserProfile, 'mealRegion' | 'timezone'>): typeof mealRegions[number] {
  if (isMealRegion(user.mealRegion)) return user.mealRegion;
  if (user.timezone?.startsWith('Australia/')) return 'AU';
  return regionsByZone[user.timezone] ?? '001';
}

export function mealRegionGuidance(region: typeof mealRegions[number]): string {
  if (region === 'ID') {
    return 'Use Indonesian home-cooking combinations and common local ingredients. Suitable examples include nasi with ayam or tempe, vegetables with shallot and garlic, and boiled sweet potato. For cooking oil, use plain palm cooking oil in small quantities when needed. Do not use olive oil. Respect all dietary restrictions above any cuisine preference.';
  }
  if (region === '001') return 'Use practical dishes with common everyday ingredients.';
  const country = new Intl.DisplayNames('en', { type: 'region' }).of(region);
  return `Favor everyday recipes and commonly available ingredients in ${country}. Respect all dietary restrictions above any cuisine preference.`;
}
