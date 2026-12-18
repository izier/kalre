import { t } from '../i18n/index.js';
import type { Language, MealPlan, UserProfile } from '../types/domain.js';
import { localizeCheckedMealPlan } from './catalogMeals.js';
import { EvidenceInputError } from './evidence.js';
import { resolveMealRegion } from './mealRegion.js';
import { DEFAULT_DAILY_TARGETS } from './nutrition.js';

const foodAliases = {
  shellfish: ['shellfish', 'crustacean', 'crustaceans', 'mollusk', 'mollusks', 'mollusc', 'molluscs', 'shrimp', 'prawn', 'prawns', 'crab', 'lobster', 'oyster', 'oysters', 'clam', 'clams', 'mussels', 'squid', 'octopus', 'udang', 'kepiting', 'rajungan', 'kerang', 'tiram', 'cumi', 'cumi cumi', 'gurita', 'terasi', 'ebi', 'petis udang', 'saus tiram'],
  fish: ['fish', 'ikan', 'tuna', 'salmon', 'teri', 'fish sauce', 'kecap ikan'],
  seafood: ['seafood', 'makanan laut', 'hasil laut'],
  milk: ['dairy', 'milk', 'cow milk', 'susu', 'susu sapi', 'keju', 'cheese', 'lactose', 'laktosa'],
  egg: ['egg', 'eggs', 'telur'],
  soy: ['soy', 'soya', 'soybean', 'soybeans', 'kedelai', 'tahu', 'tofu', 'tempe', 'tempeh'],
  gluten: ['gluten', 'wheat', 'gandum', 'terigu', 'barley', 'rye', 'celiac', 'coeliac', 'celiac disease', 'penyakit celiac'],
  peanut: ['peanut', 'peanuts', 'kacang tanah'],
  treeNut: ['tree nut', 'tree nuts', 'almond', 'almonds', 'cashew', 'cashews', 'walnut', 'walnuts', 'pistachio', 'hazelnut', 'macadamia', 'pecan', 'mete', 'kacang mete'],
  legume: ['lentil', 'lentils', 'legume', 'legumes', 'beans', 'kacang polong', 'kacang kacangan'],
  nuts: ['nut', 'nuts', 'kacang'],
  sesame: ['sesame', 'wijen', 'sesame oil', 'minyak wijen'],
  meat: ['meat', 'daging', 'red meat'],
  pork: ['pork', 'bacon', 'ham', 'babi', 'daging babi'],
  beef: ['beef', 'sapi', 'daging sapi'],
  alcohol: ['alcohol', 'alkohol'],
  chicken: ['chicken', 'ayam', 'dada ayam'],
  rice: ['rice', 'white rice', 'nasi', 'nasi putih', 'beras'],
  banana: ['banana', 'bananas', 'pisang'],
  avocado: ['avocado', 'alpukat'],
  broccoli: ['broccoli', 'brokoli'],
  potato: ['potato', 'potatoes', 'kentang'],
  corn: ['corn', 'sweet corn', 'jagung'],
  carrot: ['carrot', 'carrots', 'wortel'],
  oliveOil: ['olive oil', 'olive', 'minyak zaitun', 'zaitun'],
  palmOil: ['palm oil', 'palm cooking oil', 'minyak kelapa sawit', 'minyak goreng sawit', 'minyak sawit'],
  cookingOil: ['oil', 'cooking oil', 'minyak', 'minyak goreng'],
  sweetPotato: ['sweet potato', 'sweet potatoes', 'ubi', 'ubi jalar'],
  spinach: ['spinach', 'bayam'],
  shallot: ['shallot', 'shallots', 'bawang merah'],
  garlic: ['garlic', 'bawang putih'],
  ginger: ['ginger', 'jahe'],
  turmeric: ['turmeric', 'kunyit'],
  chili: ['chili', 'chili pepper', 'chilli', 'cabai', 'cabe', 'cabai merah'],
  lime: ['lime', 'lime juice', 'jeruk nipis']
} as const;

export type FoodTag = keyof typeof foodAliases;

export type MealRules = {
  mode: 'catalog';
  excluded: ReadonlySet<FoodTag>;
  preferred: ReadonlySet<FoodTag>;
  halal: boolean;
  lowSugar: boolean;
};

type MealPreferences = MealRules | { mode: 'standard' | 'clarify' };

const aliases = new Map<string, FoodTag>(Object.entries(foodAliases).flatMap(([tag, labels]) =>
  labels.map((label) => [label, tag as FoodTag] as const)));

const dietExclusions = {
  vegetarian: ['meat', 'fish', 'shellfish'],
  vegan: ['meat', 'fish', 'shellfish', 'milk', 'egg'],
  seafood: ['fish', 'shellfish'],
  nuts: ['peanut', 'treeNut', 'legume', 'soy'],
  cookingOil: ['oliveOil', 'palmOil']
} as const satisfies Record<string, readonly FoodTag[]>;

export function mealPreferences(value = ''): MealPreferences {
  const text = value.normalize('NFKC').toLowerCase().replace(/[‐–—-]/g, ' ');
  const clauses = text.split(/[,;\n/&+]|\b(?:and|dan|serta)\b/)
    .map((part) => part.trim().replace(/[.!]+$/, '').replace(/\s+/g, ' ')).filter(Boolean);
  const excluded = new Set<FoodTag>();
  const preferred = new Set<FoodTag>();
  let halal = false;
  let lowSugar = false;
  let hasMealStyle = false;
  for (const part of clauses) {
    if (/^(?:balanced|seimbang|none|tidak ada|no (?:known )?allergies|tidak (?:ada|punya) alergi)$/.test(part)) continue;
    if (part === 'halal') { halal = true; continue; }
    if (/^(?:low sugar|lower sugar|rendah gula|tanpa gula tambahan|no added sugar)$/.test(part)) { lowSugar = true; continue; }
    if (/^(?:(?:prefer|suka) )?(?:indonesian (?:food|meals)|makanan indonesia|masakan indonesia|simple meals|makanan sederhana|budget friendly|hemat|high protein|tinggi protein)$/.test(part)) {
      hasMealStyle = true;
      continue;
    }
    if (part === 'vegan' || part === 'vegetarian') {
      for (const tag of dietExclusions[part]) excluded.add(tag);
      continue;
    }

    const preference = /^(?:suka|prefer|i like|like)\s+(.+)$/.exec(part);
    let food = (preference?.[1] ?? part)
      .replace(/^(?:(?:food )?allerg(?:y to|ies to|ic to)|allergy\s*:|alergi(?: terhadap)?|pantang(?:an)?|hindari|tidak (?:suka|makan|boleh(?: makan)?)|jangan pakai|tanpa|avoid|no|without|dislike)\s+/, '')
      .replace(/\s+(?:allergy|allergies|free)$/, '')
      .replace(/^:\s*/, '')
      .trim();
    // Lactose intolerance is conservatively treated as a dairy exclusion in this catalog.
    food = food.replace(/^(?:intoleran(?:si)?\s+|intolerance to\s+)/, '').replace(/\s+intolerance$/, '');
    const tag = aliases.get(food);
    if (!tag) return { mode: 'clarify' };
    if (preference) {
      preferred.add(tag);
    } else {
      const tags = tag === 'seafood' || tag === 'nuts' || tag === 'cookingOil' ? dietExclusions[tag] : [tag];
      for (const exclusion of tags) excluded.add(exclusion);
    }
  }
  return halal || lowSugar || hasMealStyle || excluded.size || preferred.size
    ? { mode: 'catalog', excluded, preferred, halal, lowSugar }
    : { mode: 'standard' };
}

export function requireMealPreferences(value: string | undefined, language: Language) {
  const result = mealPreferences(value);
  if (result.mode === 'clarify') throw new EvidenceInputError(t(language, 'mealPlanningRestricted'));
  return result;
}

export function mealPlanForProfile(plan: MealPlan | null, user: UserProfile) {
  if (!plan) return null;
  const preferences = user.dietaryPreferences ?? '';
  const parsed = mealPreferences(preferences);
  const mode = parsed.mode;
  if (mode === 'clarify' || (mode === 'catalog' &&
    (plan.planningMethod !== 'gemini-checked' || plan.dietaryPreferencesSnapshot !== preferences))) return null;
  const localized = parsed.mode === 'catalog' ? localizeCheckedMealPlan(plan, parsed, user.language) : plan;
  return {
    ...localized,
    isStale: !localized.checked ||
      (localized.mealRegionSnapshot !== undefined && localized.mealRegionSnapshot !== resolveMealRegion(user)) ||
      (localized.dietaryPreferencesSnapshot !== undefined && localized.dietaryPreferencesSnapshot !== preferences) ||
      (localized.targetCaloriesSnapshot !== undefined && localized.targetCaloriesSnapshot !== (user.targets ?? DEFAULT_DAILY_TARGETS).calories) ||
      (localized.goalSnapshot !== undefined && localized.goalSnapshot !== user.goal)
  };
}
