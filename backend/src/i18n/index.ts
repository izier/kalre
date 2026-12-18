import type { ActivityIntensity, Language, MealType } from '../types/domain.js';
import type { TranslationDict } from './types.js';
import { idDict } from './id.js';
import { enDict } from './en.js';

export type { TranslationDict };

const DICTS: Record<Language, TranslationDict> = {
  id: idDict,
  en: enDict
};

export function t(
  lang: Language | undefined,
  key: keyof TranslationDict,
  vars?: Record<string, string | number>
): string {
  const dict = DICTS[lang ?? 'id'] ?? idDict;
  let text = dict[key];
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{{${k}}}`, String(v));
    }
  }
  return text;
}

export function mealTypeLabel(lang: Language | undefined, mealType: MealType): string {
  const map: Record<MealType, keyof TranslationDict> = {
    breakfast: 'mealBreakfast',
    lunch: 'mealLunch',
    dinner: 'mealDinner',
    snack: 'mealSnack'
  };
  return t(lang, map[mealType]);
}

export function numberLabel(lang: Language, value: number): string {
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(value);
}

export function energyLabel(lang: Language, calories: number): string {
  return `${numberLabel(lang, calories)} ${lang === 'id' ? 'kkal' : 'kcal'}`;
}

export function durationLabel(lang: Language, minutes: number): string {
  return `${numberLabel(lang, minutes)} ${lang === 'id' ? 'menit' : 'min'}`;
}

export function intensityLabel(lang: Language, intensity: ActivityIntensity): string {
  return (lang === 'id' ? { low: 'Ringan', moderate: 'Sedang', high: 'Tinggi' }
    : { low: 'Low', moderate: 'Moderate', high: 'High' })[intensity];
}

export function capitalize(lang: Language, value: string): string {
  return value.replace(/^(\s*[“‘"'(]*)(\p{L})/u, (_, prefix: string, first: string) => prefix + first.toLocaleUpperCase(lang));
}

export function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
