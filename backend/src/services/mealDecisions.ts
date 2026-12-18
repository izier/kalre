import type { DailyTargets, FoodItem, GoalType, MacroTotals } from '../types/domain.js';
import { completeMealSugar, pricePerServing, selectMealServing } from './foodComponents.js';
import { scoreMealForGoal } from './mealScore.js';

export const budgetPeriods = ['meal', 'day', 'week', 'month'] as const;
export type BudgetPeriod = typeof budgetPeriods[number];
export type FoodBudget = Record<BudgetPeriod, number | null>;
export const emptyFoodBudget: FoodBudget = { meal: null, day: null, week: null, month: null };
export const maxRupiah = 100_000_000;
export const mealPriorities = [
  'score',
  'value',
  'protein',
  'price',
  'low_sugar',
  'low_fat',
  'low_cal',
  'high_fiber',
  'target',
  'ingredients'
] as const;
export type MealPriority = typeof mealPriorities[number];

export function parseRupiah(value: string): number | null {
  const text = value.trim().toLowerCase();
  const short = /^\s*(?:rp\.?\s*)?(\d{1,5})(?:[.,](\d{1,2}))?\s*(?:k|rb|ribu)$/.exec(text);
  const full = /^(?:rp\.?\s*)?(\d{1,9}|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)$/.exec(text);
  const number = short ? Number(short[1]) * 1000 + Number((short[2] ?? '').padEnd(3, '0'))
    : full ? Number(full[1].replace(/[.,]/g, '')) : NaN;
  return Number.isSafeInteger(number) && number >= 0 && number <= maxRupiah ? number : null;
}

export function parseBudgetInput(value: string): { valid: boolean; value: number | null } {
  const trimmed = value.trim();
  if (!trimmed) return { valid: true, value: null };
  const parsed = parseRupiah(trimmed);
  return { valid: parsed !== null, value: parsed };
}

export function parseWholeLimitInput(value: string, min = 0, max = 5000): { valid: boolean; value: number | null } {
  const trimmed = value.trim();
  if (!trimmed) return { valid: true, value: null };
  if (!/^\d{1,4}$/.test(trimmed)) return { valid: false, value: null };
  const amount = Number(trimmed);
  if (!Number.isSafeInteger(amount) || amount < min || amount > max) return { valid: false, value: null };
  return { valid: true, value: amount };
}

export function parseMinProteinInput(value: string): { valid: boolean; value: number | null } {
  return parseWholeLimitInput(value, 0, 200);
}

export function parseServingsInput(value: string): { valid: boolean; value: number } {
  const trimmed = value.trim();
  if (!trimmed) return { valid: true, value: 1 };
  if (!/^\d{1,2}$/.test(trimmed)) return { valid: false, value: 1 };
  const count = Number(trimmed);
  if (!Number.isSafeInteger(count) || count < 1 || count > 20) return { valid: false, value: 1 };
  return { valid: true, value: count };
}

export interface MenuOption {
  name: string;
  priceIdr: number | null;
  visiblePrice?: string;
  details?: string;
  category?: string;
  availability?: 'sold-out';
}
export interface MenuScan {
  type: 'menu' | 'checkout' | 'receipt';
  restaurantContext?: string;
  items: MenuOption[];
  deliveryIdr?: number;
  feesIdr?: number;
  discountIdr?: number;
  totalIdr?: number;
  notes?: string;
}

export interface BudgetStatus {
  limits: FoodBudget;
  recorded: Record<Exclude<BudgetPeriod, 'meal'>, number>;
  remaining: FoodBudget;
  ceiling: number | null;
}

export interface MealChoice {
  label: string;
  priceIdr: number | null;
  servings?: number;
  available: boolean;
  calories: number;
  proteinG: number;
  carbsG?: number;
  fatG?: number;
  fiberG?: number;
  sugarG?: number | null;
  servingTotals?: MacroTotals;
  components: string[];
}

export interface ComparisonConstraints {
  minProteinG?: number | null;
  maxSugarG?: number | null;
  maxFatG?: number | null;
  maxCalories?: number | null;
  goal?: GoalType;
  targets?: Pick<DailyTargets, 'calories' | 'proteinG' | 'fatG' | 'fiberG'>;
  lang?: 'id' | 'en';
}

export function effectiveCeiling(...amounts: (number | null)[]): number | null {
  const known = amounts.filter((amount): amount is number => amount !== null);
  return known.length ? Math.min(...known) : null;
}

export type ChoiceEligibility =
  | 'eligible'
  | 'sold-out'
  | 'over-budget'
  | 'price-unknown'
  | 'sugar-unknown'
  | 'fat-unknown'
  | 'below-protein'
  | 'above-sugar'
  | 'above-fat'
  | 'above-calories';

type MissingNutrient = 'sugar' | 'fat';
type LimitBreach = Extract<ChoiceEligibility, 'over-budget' | 'below-protein' | 'above-sugar' | 'above-fat' | 'above-calories'>;

export function missingNutrientLabel(nutrient: MissingNutrient, lang: 'id' | 'en'): string {
  if (nutrient === 'sugar') return lang === 'id' ? 'Data gula belum tersedia' : 'Sugar data missing';
  return lang === 'id' ? 'Data lemak belum tersedia' : 'Fat data missing';
}

// Use the same evidence on the server and when reranking in the browser.
// Older estimates can contain a sugar total summed from only some items.
export function comparisonMealChoice(
  choice: Pick<MealChoice, 'label' | 'priceIdr' | 'servings' | 'available'>,
  estimate: {
    calories: number;
    proteinG: number;
    carbsG?: number;
    fiberG?: number;
    items: FoodItem[];
  } | null
): MealChoice {
  const items = estimate?.items ?? [];
  const completeFat = items.length > 0 && items.every((item) =>
    item.fatG != null && Number.isFinite(item.fatG) && item.fatG >= 0
  );
  const sum = (key: 'carbsG' | 'fatG' | 'fiberG') =>
    items.reduce((total, item) => total + (item[key] ?? 0), 0);
  return {
    ...choice,
    available: choice.available && estimate !== null,
    calories: estimate?.calories ?? 0,
    proteinG: estimate?.proteinG ?? 0,
    carbsG: estimate?.carbsG ?? sum('carbsG'),
    fatG: completeFat ? sum('fatG') : undefined,
    fiberG: estimate?.fiberG ?? sum('fiberG'),
    sugarG: completeMealSugar(items),
    ...(estimate && { servingTotals: selectMealServing(items, { servings: choice.servings ?? 1, share: 1 }).totals }),
    components: items.map(({ name }) => name)
  };
}

export interface GapOptionSummary {
  index: number;
  label: string;
  priceIdr: number | null;
  portionPriceIdr: number | null;
  servings: number;
  proteinG: number;
  calories: number;
  sugarG: number | null;
  fatG: number;
  gapValue: number;
  gapKind?: 'protein' | 'sugar' | 'fat' | 'calories' | 'budget';
}

function exceedsNutrientLimit(value: number, limit: number): boolean {
  // Ignore floating point addition noise at a positive boundary. A true zero
  // cap still requires a known zero.
  return value > limit && (limit === 0 || value - limit > Number.EPSILON * limit * 16);
}

export function rankChoices(
  choices: MealChoice[],
  priority: MealPriority,
  ceiling: number | null,
  targetKcal: number | null,
  preferred: string,
  targetProteinG: number | null = null,
  minProteinG: number | null = null,
  constraints?: ComparisonConstraints
) {
  const effMinProtein = constraints?.minProteinG !== undefined ? constraints.minProteinG : minProteinG;
  const maxSugarG = constraints?.maxSugarG ?? null;
  const maxFatG = constraints?.maxFatG ?? null;
  const maxCalories = constraints?.maxCalories ?? null;
  const lang = constraints?.lang ?? 'id';

  const preferences = preferred.toLowerCase().split(/[,;]/).map((value) => value.trim()).filter(Boolean);
  const matchCount = (choice: MealChoice) => {
    const names = [choice.label, ...choice.components].join(' ').toLowerCase();
    return preferences.filter((value) => names.includes(value)).length;
  };
  const priceScores = priority === 'price' || priority === 'value';
  const ranked = choices.map((choice, index) => {
    const servings = Math.max(1, Math.round(choice.servings ?? 1));
    const portionPriceIdr = pricePerServing(choice.priceIdr, servings);
    const portionCalories = choice.calories / servings;
    const portionProteinG = choice.proteinG / servings;
    const portionCarbsG = (choice.carbsG ?? 0) / servings;
    const fatKnown = choice.fatG != null && Number.isFinite(choice.fatG) && choice.fatG >= 0;
    const portionFatG = fatKnown ? choice.fatG! / servings : 0;
    const portionFiberG = (choice.fiberG ?? 0) / servings;
    const portionSugarG = choice.sugarG != null && Number.isFinite(choice.sugarG) && choice.sugarG >= 0 ? choice.sugarG / servings : null;

    const breaches: LimitBreach[] = [];
    if (ceiling !== null && portionPriceIdr !== null && portionPriceIdr > ceiling) breaches.push('over-budget');
    if (effMinProtein !== null && portionProteinG < effMinProtein) breaches.push('below-protein');
    if (maxSugarG !== null && portionSugarG !== null && exceedsNutrientLimit(portionSugarG, maxSugarG)) breaches.push('above-sugar');
    if (maxFatG !== null && fatKnown && exceedsNutrientLimit(portionFatG, maxFatG)) breaches.push('above-fat');
    if (maxCalories !== null && portionCalories > maxCalories) breaches.push('above-calories');

    const priceUnknown = portionPriceIdr === null && (ceiling !== null || priceScores);
    const missingNutrients: MissingNutrient[] = [];
    if (choice.available) {
      if (portionSugarG === null && (maxSugarG !== null || priority === 'low_sugar')) missingNutrients.push('sugar');
      if (!fatKnown && (maxFatG !== null || priority === 'low_fat')) missingNutrients.push('fat');
    }
    const eligibility: ChoiceEligibility = !choice.available ? 'sold-out'
      : breaches.at(0) ?? (priceUnknown ? 'price-unknown'
        : missingNutrients[0] ? `${missingNutrients[0]}-unknown` : 'eligible');

    let score: number;
    if (priority === 'price') {
      score = -(portionPriceIdr ?? Infinity);
    } else if (priority === 'value') {
      score = portionPriceIdr ? portionProteinG / portionPriceIdr : -Infinity;
    } else if (priority === 'protein') {
      score = portionProteinG;
    } else if (priority === 'low_sugar') {
      score = portionSugarG !== null ? -portionSugarG : -Infinity;
    } else if (priority === 'low_fat') {
      score = -portionFatG;
    } else if (priority === 'low_cal') {
      score = -portionCalories;
    } else if (priority === 'high_fiber') {
      score = portionFiberG;
    } else if (priority === 'score') {
      score = scoreMealForGoal({
        totals: choice.servingTotals ?? {
          calories: portionCalories,
          proteinG: portionProteinG,
          carbsG: portionCarbsG,
          fatG: portionFatG,
          fiberG: portionFiberG,
          ...(portionSugarG !== null ? { sugarG: portionSugarG } : {})
        },
        goal: constraints?.goal,
        targets: constraints?.targets,
        lang
      }).score;
    } else if (priority === 'target' && targetKcal !== null) {
      score = -Math.abs(portionCalories - targetKcal) / Math.max(1, targetKcal) -
        (targetProteinG === null ? 0 : Math.max(0, targetProteinG - portionProteinG) / Math.max(1, targetProteinG));
    } else if (priority === 'ingredients') {
      score = matchCount(choice);
    } else {
      score = portionProteinG;
    }

    return {
      ...choice,
      index,
      servings,
      portionPriceIdr,
      portionCalories,
      portionProteinG,
      portionCarbsG,
      portionFatG,
      portionFiberG,
      portionSugarG,
      fatKnown,
      breaches,
      priceUnknown,
      missingNutrients,
      eligibility,
      score
    };
  });

  const candidates = ranked.filter((row) => row.eligibility === 'eligible' && Number.isFinite(row.score));
  candidates.sort((a, b) => b.score - a.score || a.index - b.index);
  const canRecommend = (priority !== 'target' || targetKcal !== null) && (priority !== 'ingredients' || !!candidates[0]?.score);
  const recommended = canRecommend ? candidates[0]?.index ?? null : null;

  let closeCall = false;
  if (recommended !== null && candidates.length >= 2) {
    const first = candidates[0]!;
    const second = candidates[1]!;
    if (priority === 'protein') {
      closeCall = Math.abs(first.portionProteinG - second.portionProteinG) <= 3;
    } else if (priority === 'price') {
      closeCall = Math.abs((first.portionPriceIdr ?? 0) - (second.portionPriceIdr ?? 0)) <= 2000;
    } else if (priority === 'low_sugar') {
      closeCall = Math.abs((first.portionSugarG ?? 0) - (second.portionSugarG ?? 0)) <= 3;
    } else if (priority === 'low_fat') {
      closeCall = Math.abs(first.portionFatG - second.portionFatG) <= 3;
    } else if (priority === 'low_cal') {
      closeCall = Math.abs(first.portionCalories - second.portionCalories) <= 45;
    } else if (priority === 'high_fiber') {
      closeCall = Math.abs(first.portionFiberG - second.portionFiberG) <= 1.5;
    } else if (priority === 'score') {
      closeCall = Math.abs(first.score - second.score) <= 4;
    } else if (priority === 'value') {
      const denom = Math.max(Math.abs(first.score), 1e-9);
      closeCall = Math.abs(first.score - second.score) / denom <= 0.1;
    } else if (priority === 'target') {
      closeCall = Math.abs(first.score - second.score) <= 0.08;
    } else {
      closeCall = first.score === second.score;
    }
  }

  let proteinShortfallG: number | null = null;
  let withinBudgetBest: GapOptionSummary | null = null;
  let aboveBudgetClosest: GapOptionSummary | null = null;
  const priceUnknownCount = ranked.filter((row) => row.eligibility === 'price-unknown').length;
  const missingNutrientCount = {
    sugar: ranked.filter((row) => row.missingNutrients.includes('sugar')).length,
    fat: ranked.filter((row) => row.missingNutrients.includes('fat')).length
  };
  // A proposed adjustment should be sufficient on its own.
  const hasOnlyBreach = (row: (typeof ranked)[number], limit: LimitBreach) =>
    row.eligibility === limit && row.breaches.length === 1 && !row.priceUnknown && row.missingNutrients.length === 0;

  const toGapSummary = (row: (typeof ranked)[number], gapValue: number, gapKind: GapOptionSummary['gapKind']): GapOptionSummary => ({
    index: row.index,
    label: row.label,
    priceIdr: row.priceIdr,
    portionPriceIdr: row.portionPriceIdr,
    servings: row.servings,
    proteinG: row.portionProteinG,
    calories: row.portionCalories,
    sugarG: row.portionSugarG,
    fatG: row.portionFatG,
    gapValue,
    gapKind
  });

  if (recommended === null) {
    if (effMinProtein !== null) {
      const underProtein = ranked.filter((row) => hasOnlyBreach(row, 'below-protein'))
        .sort((a, b) => b.portionProteinG - a.portionProteinG || (a.portionPriceIdr ?? Infinity) - (b.portionPriceIdr ?? Infinity) || a.index - b.index);
      if (underProtein.length > 0) {
        const best = underProtein[0]!;
        const gap = Math.max(1, Math.round(effMinProtein - best.portionProteinG));
        proteinShortfallG = gap;
        withinBudgetBest = toGapSummary(best, gap, 'protein');
      }
    }

    if (!withinBudgetBest && maxSugarG !== null) {
      const overSugar = ranked.filter((row) => hasOnlyBreach(row, 'above-sugar') && row.portionSugarG !== null)
        .sort((a, b) => (a.portionSugarG ?? Infinity) - (b.portionSugarG ?? Infinity) || a.index - b.index);
      if (overSugar.length > 0) {
        const best = overSugar[0]!;
        withinBudgetBest = toGapSummary(best, best.portionSugarG! - maxSugarG, 'sugar');
      }
    }

    if (!withinBudgetBest && maxFatG !== null) {
      const overFat = ranked.filter((row) => hasOnlyBreach(row, 'above-fat'))
        .sort((a, b) => a.portionFatG - b.portionFatG || a.index - b.index);
      if (overFat.length > 0) {
        const best = overFat[0]!;
        withinBudgetBest = toGapSummary(best, best.portionFatG - maxFatG, 'fat');
      }
    }

    if (!withinBudgetBest && maxCalories !== null) {
      const overCal = ranked.filter((row) => hasOnlyBreach(row, 'above-calories'))
        .sort((a, b) => a.portionCalories - b.portionCalories || a.index - b.index);
      if (overCal.length > 0) {
        const best = overCal[0]!;
        withinBudgetBest = toGapSummary(best, Math.max(1, Math.round(best.portionCalories - maxCalories)), 'calories');
      }
    }

    if (ceiling !== null) {
      const qualifyingAbove = ranked.filter((row) => hasOnlyBreach(row, 'over-budget'))
        .sort((a, b) => (a.portionPriceIdr ?? Infinity) - (b.portionPriceIdr ?? Infinity) || b.portionProteinG - a.portionProteinG || a.index - b.index);
      if (qualifyingAbove.length > 0) {
        const closest = qualifyingAbove[0]!;
        aboveBudgetClosest = toGapSummary(closest, Math.max(1, (closest.portionPriceIdr ?? ceiling) - ceiling), 'budget');
      }
    }
  }

  return {
    rows: ranked,
    ranked: candidates.map(({ index }) => index),
    recommended,
    closeCall,
    proteinShortfallG,
    withinBudgetBest,
    aboveBudgetClosest,
    priceUnknownCount,
    missingNutrientCount
  };
}

function formatSpokenRupiah(amount: number, lang: 'id' | 'en'): string {
  const formatted = new Intl.NumberFormat('id-ID').format(amount);
  if (lang === 'id') {
    if (amount >= 1000 && amount % 1000 === 0) return `${amount / 1000} ribu rupiah`;
    return `${formatted} rupiah`;
  }
  return `${formatted} rupiah`;
}

export function buildComparisonCopy(params: {
  result: ReturnType<typeof rankChoices>;
  priority: MealPriority;
  lang: 'id' | 'en';
  ceiling: number | null;
  minProteinG: number | null;
  maxSugarG?: number | null;
  maxFatG?: number | null;
  maxCalories?: number | null;
}): {
  summary: string;
  spoken: string;
} {
  const { result, priority, lang, ceiling, minProteinG, maxSugarG = null, maxFatG = null, maxCalories = null } = params;
  const id = lang === 'id';
  const total = result.rows.length;
  const qualifyingCount = result.ranked.length;
  const winnerIdx = result.recommended;
  const rp = (v: number) => `Rp${new Intl.NumberFormat('id-ID').format(v)}`;
  const grams = new Intl.NumberFormat(id ? 'id-ID' : 'en-US', { maximumSignificantDigits: 3 }).format;
  const missingCopy = (['sugar', 'fat'] as const).flatMap((nutrient) => {
    const count = result.missingNutrientCount[nutrient];
    if (!count) return [];
    const name = nutrient === 'sugar' ? 'gula' : 'lemak';
    return [id ? `Data ${name} belum tersedia untuk ${count} pilihan.`
      : `${count} ${count === 1 ? 'choice is' : 'choices are'} missing ${nutrient} data.`];
  }).join(' ');

  if (winnerIdx !== null) {
    const win = result.rows[winnerIdx]!;
    const runnerIdx = result.ranked.length >= 2 ? result.ranked[1] : undefined;
    const runner = runnerIdx !== undefined ? result.rows[runnerIdx] : undefined;

    const priorityLabelId: Record<MealPriority, string> = {
      score: 'skor gizi terbaik',
      value: 'protein per rupiah terbaik',
      protein: 'protein tertinggi',
      price: 'paling hemat per porsi',
      low_sugar: 'gula terendah',
      low_fat: 'lemak terendah',
      low_cal: 'kalori terendah',
      high_fiber: 'serat tertinggi',
      target: 'paling sesuai target',
      ingredients: 'sesuai bahan pilihan'
    };
    const priorityLabelEn: Record<MealPriority, string> = {
      score: 'best overall meal score',
      value: 'best protein per rupiah',
      protein: 'highest protein',
      price: 'lowest price per portion',
      low_sugar: 'lowest sugar',
      low_fat: 'lowest fat',
      low_cal: 'lowest calories',
      high_fiber: 'highest fiber',
      target: 'closest to target',
      ingredients: 'matching preferred ingredients'
    };

    const perPortionTag = win.servings > 1 ? (id ? '/porsi' : '/portion') : '';
    const priceText = win.portionPriceIdr !== null
      ? `${rp(win.portionPriceIdr)}${perPortionTag}`
      : (id ? 'harga belum diketahui' : 'price unknown');

    const calories = win.servingTotals?.calories ?? Math.round(win.portionCalories);
    const protein = win.servingTotals?.proteinG ?? Math.round(win.portionProteinG);
    const metricHighlights = [`~${calories} kcal`, `~${grams(protein)}g protein`];
    if (priority === 'low_sugar' && win.portionSugarG !== null) {
      metricHighlights.push(id ? `~${grams(win.portionSugarG)}g gula` : `~${grams(win.portionSugarG)}g sugar`);
    } else if (priority === 'low_fat') {
      metricHighlights.push(id ? `~${grams(win.portionFatG)}g lemak` : `~${grams(win.portionFatG)}g fat`);
    } else if (priority === 'high_fiber') {
      metricHighlights.push(id ? `~${Math.round(win.portionFiberG)}g serat` : `~${Math.round(win.portionFiberG)}g fiber`);
    } else if (priority === 'score') {
      metricHighlights.push(id ? `skor ${Math.round(win.score)}/100` : `score ${Math.round(win.score)}/100`);
    }

    const summary = id
      ? `Pilihan ${priorityLabelId[priority]} dari ${qualifyingCount} menu yang memenuhi syarat adalah ${win.label} (${priceText}, ${metricHighlights.join(', ')}).`
      : `The ${priorityLabelEn[priority]} option among ${qualifyingCount} qualifying ${qualifyingCount === 1 ? 'choice' : 'choices'} is ${win.label} (${priceText}, ${metricHighlights.join(', ')}).`;

    const spokenPrice = win.portionPriceIdr !== null ? formatSpokenRupiah(win.portionPriceIdr, lang) : '';
    let spoken = id
      ? `${qualifyingCount} dari ${total} menu memenuhi syarat. Pilihan ${priorityLabelId[priority]} adalah ${win.label}.${spokenPrice ? ` Harganya ${spokenPrice}${win.servings > 1 ? ' per porsi' : ''}` : ''} dengan perkiraan ${calories} kilokalori dan ${grams(protein)} gram protein.`
      : `${qualifyingCount} of ${total} choices qualify. Top option for ${priorityLabelEn[priority]} is ${win.label}.${spokenPrice ? ` Price ${spokenPrice}${win.servings > 1 ? ' per portion' : ''}` : ''} with an estimated ${calories} kilocalories and ${grams(protein)} grams of protein.`;

    if (priority === 'low_sugar' && runner && win.portionSugarG !== null && runner.portionSugarG !== null) {
      const sugarDiff = Math.round(runner.portionSugarG - win.portionSugarG);
      if (sugarDiff > 0) {
        spoken += id
          ? ` Sekitar ${sugarDiff} gram gula lebih rendah daripada ${runner.label}.`
          : ` About ${sugarDiff} grams less sugar than ${runner.label}.`;
      }
    } else if (priority === 'low_fat' && runner) {
      const fatDiff = Math.round(runner.portionFatG - win.portionFatG);
      if (fatDiff > 0) {
        spoken += id
          ? ` Sekitar ${fatDiff} gram lemak lebih rendah daripada ${runner.label}.`
          : ` About ${fatDiff} grams less fat than ${runner.label}.`;
      }
    } else if (priority === 'low_cal' && runner) {
      const calDiff = Math.round(runner.portionCalories - win.portionCalories);
      if (calDiff > 0) {
        spoken += id
          ? ` Sekitar ${calDiff} kilokalori lebih ringan daripada ${runner.label}.`
          : ` About ${calDiff} kilocalories lighter than ${runner.label}.`;
      }
    } else if (runner && win.portionPriceIdr !== null && runner.portionPriceIdr !== null) {
      const priceDiff = runner.portionPriceIdr - win.portionPriceIdr;
      const protDiff = Math.round(runner.portionProteinG - win.portionProteinG);
      if (priceDiff > 0 && protDiff > 0) {
        spoken += id
          ? ` ${runner.label} ${formatSpokenRupiah(priceDiff, 'id')} lebih mahal dengan perkiraan ${protDiff} gram protein lebih banyak.`
          : ` ${runner.label} is ${formatSpokenRupiah(priceDiff, 'en')} more with an estimated ${protDiff} grams more protein.`;
      }
    }
    if (minProteinG !== null) {
      spoken += id ? ` Minimal protein ${minProteinG} gram per porsi.` : ` The protein minimum is ${minProteinG} grams per portion.`;
    }
    return { summary: [summary, missingCopy].filter(Boolean).join(' '), spoken: [spoken, missingCopy].filter(Boolean).join(' ') };
  }

  const activeFiltersId: string[] = [];
  const activeFiltersEn: string[] = [];
  if (ceiling !== null) {
    activeFiltersId.push(`maksimal ${rp(ceiling)}`);
    activeFiltersEn.push(`max ${rp(ceiling)}`);
  }
  if (minProteinG !== null) {
    activeFiltersId.push(`minimal ${minProteinG} g protein`);
    activeFiltersEn.push(`min ${minProteinG} g protein`);
  }
  if (maxSugarG !== null) {
    activeFiltersId.push(`maksimal ${maxSugarG} g gula`);
    activeFiltersEn.push(`max ${maxSugarG} g sugar`);
  }
  if (maxFatG !== null) {
    activeFiltersId.push(`maksimal ${maxFatG} g lemak`);
    activeFiltersEn.push(`max ${maxFatG} g fat`);
  }
  if (maxCalories !== null) {
    activeFiltersId.push(`maksimal ${maxCalories} kcal`);
    activeFiltersEn.push(`max ${maxCalories} kcal`);
  }

  const partsId: string[] = [];
  const partsEn: string[] = [];

  if (missingCopy) {
    partsId.push(activeFiltersId.length
      ? `${qualifyingCount} pilihan dapat dinilai memenuhi batas.`
      : 'Belum ada rekomendasi untuk prioritas ini.');
    partsEn.push(activeFiltersEn.length
      ? `${qualifyingCount} ${qualifyingCount === 1 ? 'choice can' : 'choices can'} be confirmed against the limits.`
      : 'No recommendation is available for this priority.');
    partsId.push(missingCopy);
    partsEn.push(missingCopy);
  } else if (activeFiltersId.length >= 2) {
    partsId.push(`Belum ada menu yang memenuhi semua batas (${activeFiltersId.join(', ')}).`);
    partsEn.push(`No choice meets all limits (${activeFiltersEn.join(', ')}).`);
  } else if (ceiling !== null) {
    partsId.push(`Belum ada menu yang memenuhi batas harga ${rp(ceiling)}.`);
    partsEn.push(`No choice fits within the ${rp(ceiling)} limit.`);
  } else if (minProteinG !== null) {
    partsId.push(`Belum ada menu yang mencapai minimal ${minProteinG} g protein.`);
    partsEn.push(`No choice reaches the ${minProteinG} g protein minimum.`);
  } else if (maxSugarG !== null) {
    partsId.push(`Belum ada menu yang berada di bawah batas ${maxSugarG} g gula.`);
    partsEn.push(`No choice stays under the ${maxSugarG} g sugar limit.`);
  } else if (maxFatG !== null) {
    partsId.push(`Belum ada menu yang berada di bawah batas ${maxFatG} g lemak.`);
    partsEn.push(`No choice stays under the ${maxFatG} g fat limit.`);
  } else if (maxCalories !== null) {
    partsId.push(`Belum ada menu yang berada di bawah batas ${maxCalories} kcal.`);
    partsEn.push(`No choice stays under the ${maxCalories} kcal limit.`);
  } else {
    partsId.push('Belum ada pilihan yang dapat direkomendasikan. Periksa ketersediaan, harga, atau target.');
    partsEn.push('No recommendation is available yet. Check item availability, prices, or target inputs.');
  }

  if (result.withinBudgetBest) {
    const b = result.withinBudgetBest;
    const pricePartId = b.portionPriceIdr !== null ? ` seharga ${rp(b.portionPriceIdr)}${b.servings > 1 ? '/porsi' : ''}` : '';
    const pricePartEn = b.portionPriceIdr !== null ? ` at ${rp(b.portionPriceIdr)}${b.servings > 1 ? '/portion' : ''}` : '';
    if (b.gapKind === 'sugar' && b.sugarG !== null) {
      partsId.push(`${b.label}${pricePartId} diperkirakan mengandung ${grams(b.sugarG)} gram gula (lebih ${grams(b.gapValue)} gram dari batas).`);
      partsEn.push(`${b.label}${pricePartEn} has an estimated ${grams(b.sugarG)} grams of sugar (${grams(b.gapValue)} grams over limit).`);
    } else if (b.gapKind === 'fat') {
      partsId.push(`${b.label}${pricePartId} diperkirakan mengandung ${grams(b.fatG)} gram lemak (lebih ${grams(b.gapValue)} gram dari batas).`);
      partsEn.push(`${b.label}${pricePartEn} has an estimated ${grams(b.fatG)} grams of fat (${grams(b.gapValue)} grams over limit).`);
    } else if (b.gapKind === 'calories') {
      partsId.push(`${b.label}${pricePartId} sekitar ${Math.round(b.calories)} kcal (lebih ${b.gapValue} kcal dari batas).`);
      partsEn.push(`${b.label}${pricePartEn} is about ${Math.round(b.calories)} kcal (${b.gapValue} kcal over limit).`);
    } else {
      partsId.push(`${b.label}${pricePartId} diperkirakan mengandung ${Math.round(b.proteinG)} gram protein, kurang sekitar ${b.gapValue} gram.`);
      partsEn.push(`${b.label}${pricePartEn} has an estimated ${Math.round(b.proteinG)} grams of protein, about ${b.gapValue} grams short.`);
    }
  }
  if (result.aboveBudgetClosest && result.aboveBudgetClosest.portionPriceIdr !== null) {
    const a = result.aboveBudgetClosest;
    const perPortion = a.servings > 1 ? (id ? '/porsi' : '/portion') : '';
    partsId.push(`${a.label} seharga ${rp(a.portionPriceIdr!)}${perPortion} memenuhi batas gizi, tetapi lebih mahal ${rp(a.gapValue)} dari anggaranmu.`);
    partsEn.push(`${a.label} at ${rp(a.portionPriceIdr!)}${perPortion} meets the nutrition limits, ${rp(a.gapValue)} above your budget.`);
  }
  if (!result.withinBudgetBest && !result.aboveBudgetClosest && result.priceUnknownCount > 0) {
    partsId.push(`Isi harga rupiah pada ${result.priceUnknownCount} menu agar bisa dibandingkan sesuai budget.`);
    partsEn.push(`Enter rupiah prices for ${result.priceUnknownCount} unpriced items to compare within budget.`);
  }

  const text = (id ? partsId : partsEn).join(' ');
  return {
    summary: text,
    spoken: text
      .replace(/Rp(\d+(?:\.\d{3})*)/g, (_m, digits: string) => formatSpokenRupiah(Number(digits.replace(/\./g, '')), lang))
      .replace(/(\d+)\s*g\b/g, id ? '$1 gram' : '$1 grams')
      .replace(/(\d+)\s*kcal\b/gi, id ? '$1 kilokalori' : '$1 kilocalories')
  };
}
