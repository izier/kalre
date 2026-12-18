import type { ActivityLog, FoodLog } from '../api/client';
import { uiText, type Language } from './translations';
import { formatNumber } from '../utils/numberFormat';

const countWords = {
  day: ['hari', 'day', 'days'], diaryDay: ['hari', 'diary day', 'diary days'],
  distinctDate: ['tanggal berbeda', 'distinct date', 'distinct dates'], item: ['item', 'item', 'items'], ingredient: ['bahan', 'item', 'items'],
  meal: ['makanan', 'meal', 'meals'], serving: ['porsi', 'serving', 'servings'], week: ['minggu', 'week', 'weeks']
} as const;

export function countLabel(value: number, unit: keyof typeof countWords, lang: Language): string {
  const [id, one, other] = countWords[unit];
  return `${formatNumber(value, lang)} ${lang === 'id' ? id : value === 1 ? one : other}`;
}

export function nutrientLabel(nutrient: 'protein' | 'carbs' | 'fat' | 'fiber' | 'sugar', grams: number | null, lang: Language): string {
  const label = uiText[lang][nutrient];
  if (grams === null) return `${label} ${lang === 'id' ? 'belum diketahui' : 'unknown'}`;
  const amount = grams > 0 && grams < 0.1
    ? new Intl.NumberFormat(lang === 'id' ? 'id-ID' : 'en-US', { maximumSignificantDigits: 2 }).format(grams)
    : formatNumber(grams, lang);
  return `${label} ${amount} g`;
}

export function capitalize(text: string, lang: Language): string {
  return text.replace(/^(\s*[“‘"'(]*)(\p{L})/u, (_, prefix: string, first: string) => prefix + first.toLocaleUpperCase(lang));
}

export function durationLabel(minutes: number, lang: Language): string {
  return `${formatNumber(minutes, lang)} ${lang === 'id' ? 'menit' : 'min'}`;
}

export function activityDurationLabel(activity: Pick<ActivityLog, 'durationMin' | 'reportedDurationSeconds'>, lang: Language): string {
  const seconds = activity.reportedDurationSeconds;
  return seconds === undefined ? durationLabel(activity.durationMin, lang)
    : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function mealLabel(meal: FoodLog['mealType'], lang: Language): string {
  const { mealBreakfast, mealLunch, mealDinner, mealSnack } = uiText[lang];
  return { breakfast: mealBreakfast, lunch: mealLunch, dinner: mealDinner, snack: mealSnack }[meal];
}

export function intensityLabel(intensity: NonNullable<ActivityLog['intensity']>, lang: Language): string {
  const { intensityLow, intensityModerate, intensityHigh } = uiText[lang];
  return { low: intensityLow, moderate: intensityModerate, high: intensityHigh }[intensity];
}

export function activityCategory(category: string, lang: Language): string {
  const labels: Record<string, readonly [string, string]> = {
    cardio: ['Kardio', 'Cardio'], strength: ['Latihan kekuatan', 'Strength'],
    flexibility: ['Kelenturan', 'Flexibility'], neat: ['Aktivitas sehari-hari', 'Everyday movement'],
    walking: ['Jalan kaki', 'Walking'], running: ['Lari', 'Running'], cycling: ['Bersepeda', 'Cycling'],
    mobility: ['Mobilitas', 'Mobility'], swimming: ['Berenang', 'Swimming']
  };
  return labels[category.toLowerCase()]?.[lang === 'id' ? 0 : 1] ?? capitalize(category, lang);
}
