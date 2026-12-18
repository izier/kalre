import { EvidenceInputError, estimatedFoodEnergy } from './evidence.js';
import { roundMacro } from './nutrition.js';
import type { FoodItem, Language, MacroTotals } from '../types/domain.js';

export interface StatedNutrition {
  calories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  fiberG?: number;
}

type Nutrient = keyof StatedNutrition;
type Span = { start: number; end: number };
type Claim = Span & { nutrient: Nutrient; raw: string; unit?: string };
type Issue = 'amount' | 'basis' | 'conflict';

const numeric = String.raw`\d+(?:(?:[.,]\d+)|(?:[ \u00a0\u202f]\d{3}(?!\d)))*`;
const energyUnit = 'kkal|kcal|kalori|calories?|kal|cals?|kj';
const gram = 'grams?|gram|gr|g';
const labels = {
  proteinG: 'protein|prot',
  carbsG: 'karbohidrat|karbo|carbs?|carbohydrates?|kh',
  fatG: 'lemak|fat',
  fiberG: 'serat|fiber|fibre'
};
const allLabels = Object.values(labels).join('|');
const aliases = { proteinG: 'p', carbsG: 'c|k', fatG: 'f|l', fiberG: 'fiber|serat' };
const numberStart = String.raw`(?<![\p{L}\d.,])`;
const numberEnd = String.raw`(?![\p{L}\d]|[.,]\d)`;

function readNumber(raw: string, grouped: boolean): number | undefined {
  if (/^\d+$/.test(raw)) return Number(raw);
  const group = /^([1-9]\d{0,2})([., \u00a0\u202f])\d{3}(?:\2\d{3})*$/.exec(raw);
  if (group && (grouped || !/^\d+[.,]\d+$/.test(raw))) return Number(raw.replace(/[^\d]/g, ''));
  const mixed = /^([1-9]\d{0,2})([., \u00a0\u202f])\d{3}(?:\2\d{3})*([.,])(\d{1,2})$/.exec(raw);
  if (mixed && mixed[2] !== mixed[3]) {
    return Number(raw.slice(0, -mixed[4].length - 1).replace(/[^\d]/g, '') + '.' + mixed[4]);
  }
  if (/^\d+[.,]\d{1,3}$/.test(raw)) return Number(raw.replace(',', '.'));
  return undefined;
}

function overlaps(left: Span, right: Span): boolean {
  return left.start < right.end && right.start < left.end;
}

function nutritionClaims(text: string): Claim[] {
  const claims: Claim[] = [];
  function add(nutrient: Nutrient, pattern: string, unitFirst = false) {
    for (const match of text.matchAll(new RegExp(pattern, 'giu'))) {
      const claim = {
        nutrient, start: match.index, end: match.index + match[0].length,
        raw: match[unitFirst ? 2 : 1], unit: nutrient === 'calories' ? match[unitFirst ? 1 : 2] : undefined
      };
      if (!claims.some((other) => overlaps(claim, other))) claims.push(claim);
    }
  }

  // Energy units are consumed first. A number already tied to a calorie label
  // cannot become a second nutrient merely because another label follows it.
  add('calories', `${numberStart}([+-]?${numeric})\\s*(${energyUnit})\\b`);
  add('calories', `\\b(${energyUnit})\\s*[:=]\\s*([+-]?${numeric})${numberEnd}`, true);
  const nutrients = Object.keys(labels) as Array<keyof typeof labels>;
  for (const key of nutrients) {
    add(key, `\\b(?:${labels[key]}|${aliases[key]})\\s*[:=]\\s*([+-]?${numeric})(?:\\s*(?:${gram})\\b)?${numberEnd}`);
  }

  // Resolve bare prefix and suffix forms from left to right. Explicit labels
  // above take precedence. A suffix requires grams and a label boundary, so
  // "150 g protein bar" is a product weight.
  const implicit = new RegExp(
    `${numberStart}(?<suffix>[+-]?${numeric})\\s*(?:${gram})\\s*(?<after>${allLabels})\\b(?!\\s*[=:])` +
    `(?=\\s*(?:$|[^\\p{L}\\s]|(?:per|each|setiap|${allLabels})\\b))` +
    `|\\b(?<before>${allLabels})\\s+(?<prefix>[+-]?${numeric})(?!\\d|[.,]\\d)` +
    `(?:\\s*(?:${gram})\\b|(?=\\s*(?:$|[,;)]|(?:per|each|setiap|${allLabels})\\b)))`, 'giu'
  );
  for (const match of text.matchAll(implicit)) {
    const label = (match.groups!.after ?? match.groups!.before).toLowerCase();
    const nutrient = nutrients.find((key) => labels[key].split('|').some((name) =>
      new RegExp(`^(?:${name})$`, 'i').test(label)))!;
    const claim = {
      nutrient, raw: match.groups!.suffix ?? match.groups!.prefix,
      start: match.index, end: match.index + match[0].length
    };
    if (!claims.some((other) => overlaps(claim, other))) claims.push(claim);
  }
  return claims.sort((a, b) => a.start - b.start);
}

export function isNutritionLabelContinuation(text: string): boolean {
  const firstClaim = nutritionClaims(text)[0];
  return firstClaim !== undefined && firstClaim.start === 0;
}

interface NutritionPart {
  values: StatedNutrition;
  spans: Span[];
  issue?: Issue;
  consumedPortion?: string;
}

function withoutSpans(text: string, spans: Span[]): string {
  let result = text;
  for (const span of [...spans].sort((a, b) => b.start - a.start)) {
    result = result.slice(0, span.start) + ' '.repeat(span.end - span.start) + result.slice(span.end);
  }
  return result;
}

function analyzePart(text: string): NutritionPart {
  const claims = nutritionClaims(text);
  const result: NutritionPart = { values: {}, spans: claims };
  if (!claims.length) return result;

  const basisPattern = new RegExp(
    `(?:\\b(?:per|tiap|setiap|untuk)\\s+|/\\s*)(?:(?<weight>${numeric})\\s*(?:${gram})\\b|(?<unit>servings?|porsi|sajian|portion|packs?|packages?|kemasan|bungkus|pieces?|buah|potong)\\b)` +
    '|\\b(?<each>each|apiece|masing-masing)\\b', 'giu'
  );
  const remainder = withoutSpans(text, claims);
  // Masking claims keeps "100 kcal" distinct from the denominator and from
  // the amount eaten. Restrict basis markers to the vicinity of a claim.
  const bases = [...remainder.matchAll(basisPattern)].filter((match) =>
    claims.some((claim) => !/\p{L}|\d/u.test(remainder.slice(
      Math.min(match.index + match[0].length, claim.end), Math.max(match.index, claim.start)
    )))
  );
  const basisKeys = new Set(bases.map((m) => m.groups!.weight
    ? `g:${readNumber(m.groups!.weight, false)}`
    : /^(?:packs?|packages?|kemasan|bungkus)$/i.test(m.groups!.unit ?? '') ? 'pack' : 'unit'));
  const basis = bases[0];
  let factor = 1;
  if (basis) {
    result.spans = [...claims, ...bases.map((m) => ({ start: m.index, end: m.index + m[0].length }))];
    // A part with different explicit bases needs separate values for each
    // consumed item. Never treat "per 100 g" as the amount eaten.
    if (basisKeys.size > 1 || /\b(?:total|entire|whole pack|satu kemasan)\b/i.test(withoutSpans(text, result.spans))) {
      return { ...result, issue: 'basis' };
    }
    const body = withoutSpans(text, result.spans);
    const weight = basis.groups!.weight;
    if (weight) {
      const divisor = readNumber(weight, false);
      const weights = [...body.matchAll(new RegExp(`${numberStart}(${numeric})\\s*(?:${gram})\\b`, 'giu'))];
      if (!divisor || weights.length !== 1) return { ...result, issue: 'basis' };
      const eaten = readNumber(weights[0][1], false);
      if (!eaten || eaten > 2000) return { ...result, issue: 'basis' };
      result.consumedPortion = `${eaten} g`;
      factor = eaten / divisor;
    } else {
      const unit = basis.groups!.unit ?? '';
      const countPattern = basisKeys.has('pack') ? 'packs?|packages?|kemasan|bungkus'
        : /^(?:servings?|porsi|sajian|portion)$/i.test(unit) ? 'servings?|porsi|sajian|portions?'
        : '[\\p{L}]+';
      const counts = [...body.matchAll(new RegExp(`${numberStart}(${numeric})\\s+(?:${countPattern})\\b`, 'giu'))];
      if (counts.length !== 1 || /^(?:g|gr|gram|grams|kg|ml|l)$/i.test(counts[0][0].trim().split(/\s+/).at(-1)!)) {
        return { ...result, issue: 'basis' };
      }
      const count = readNumber(counts[0][1], true);
      if (!count || count > 100) return { ...result, issue: 'basis' };
      factor = count;
      result.consumedPortion = counts[0][0].replace(/\s+/g, ' ');
    }
  } else if (/\b(?:per|tiap|setiap)\b/i.test(remainder) && /\b(?:each|per|tiap|setiap)\s+[\d\p{L}]/iu.test(remainder)) {
    return { ...result, issue: 'basis' };
  }

  const units = new Map<Nutrient, string | undefined>();
  for (const claim of claims) {
    const before = text.slice(0, claim.start);
    const after = text.slice(claim.end);
    const separatedDigits = claim.nutrient === 'calories' &&
      /^\d/.test(text.slice(claim.start)) && /\d[.,]\s+$/.test(before);
    if (separatedDigits || /\d\s*(?:[-–—±]|to|or|atau|sampai|hingga)\s*$/i.test(before) ||
        /^\s*(?:[-–—±]|to\b|or\b|atau\b|sampai\b|hingga\b)\s*\d/i.test(after)) {
      return { ...result, issue: 'amount' };
    }
    const raw = claim.raw.startsWith('+') ? claim.raw.slice(1) : claim.raw;
    const value = readNumber(raw, claim.nutrient === 'calories');
    if (value === undefined || !Number.isFinite(value)) return { ...result, issue: 'amount' };
    const unit = claim.unit?.toLowerCase() === 'kj' ? 'kj' : claim.unit && 'kcal';
    const scaled = (unit === 'kj' ? value / 4.184 : value) * factor;
    if (scaled > (claim.nutrient === 'calories' ? 10000 : 2000)) return { ...result, issue: 'amount' };
    const previous = result.values[claim.nutrient];
    const tolerance = claim.nutrient === 'calories' && units.get(claim.nutrient) !== unit ? Math.max(2 * factor, scaled * 0.01) : 0.0001;
    if (previous !== undefined && Math.abs(previous - scaled) > tolerance) {
      return { ...result, issue: 'conflict' };
    }
    if (previous === undefined || unit === 'kcal') {
      result.values[claim.nutrient] = scaled;
      units.set(claim.nutrient, unit);
    }
  }
  if (result.values.fiberG !== undefined && result.values.carbsG !== undefined && result.values.fiberG > result.values.carbsG) {
    return { ...result, issue: 'conflict' };
  }
  return result;
}

export function splitFoodDescriptions(text: string): string[] {
  return text.split(/\s*\+\s*|[;,]\s+|\s+(?:dan|and)\s+/i).map((part) => part.trim()).filter(Boolean);
}

function splitNutritionParts(text: string): string[] {
  const parts: string[] = [];
  let start = 0;
  for (const delimiter of text.matchAll(/\s*\+\s*|[;,]\s+|\s+(?:dan|and)\s+/gi)) {
    const next = delimiter.index + delimiter[0].length;
    const left = text.slice(start, delimiter.index);
    const right = splitFoodDescriptions(text.slice(next))[0];
    if (!right) continue;
    const leftClaims = nutritionClaims(left);
    const rightClaims = nutritionClaims(right);
    const rightName = rightClaims.length ? right.slice(0, rightClaims[0].start) : right;
    const hasDish = /\p{L}/u.test(rightName) && !/^\s*(?:per|tiap|setiap|total|each|or|atau)\b/i.test(rightName);
    if (hasDish && (delimiter[0].includes('+') || (leftClaims.some((c) => c.nutrient === 'calories') && rightClaims.some((c) => c.nutrient === 'calories')))) {
      parts.push(left.trim());
      start = next;
    }
  }
  return [...parts, text.slice(start).trim()];
}

function analyzeNutrition(text: string) {
  const parts = splitNutritionParts(text).map((description) => ({ description, ...analyzePart(description) }));
  const values: StatedNutrition = {};
  let issue = parts.find((part) => part.issue)?.issue;
  for (const key of ['calories', 'proteinG', 'carbsG', 'fatG', 'fiberG'] as const) {
    if (parts.every((part) => part.values[key] !== undefined)) {
      const sum = parts.reduce((total, part) => total + part.values[key]!, 0);
      if (sum > (key === 'calories' ? 10000 : 2000)) issue = 'amount';
      values[key] = key === 'calories' ? Math.round(sum) : roundMacro(sum);
      if (key === 'calories') {
        // Split the rounded total across the items without rounding it twice.
        let running = 0;
        for (const part of parts) {
          const previous = Math.round(running);
          running += part.values.calories!;
          part.values.calories = Math.round(running) - previous;
        }
      }
    }
  }
  return { parts, values, issue };
}

function nutritionClarification(issue: Issue, lang: Language): EvidenceInputError {
  const messages = {
    amount: ['Periksa angkanya. Masukkan satu nilai kalori yang jelas, misalnya 1200 kkal.', 'Check the amount. Enter one clear value, for example 1200 kcal.'],
    basis: ['Berapa banyak yang kamu makan? Masukkan total kalorinya atau jumlah porsi yang dimakan.', 'How much did you eat? Enter the total calories or specify the number of servings or grams eaten.'],
    conflict: ['Ada angka nutrisi yang berbeda. Masukkan satu set angka untuk tiap makanan, atau satu total untuk seluruh makanan.', 'Some nutrition values conflict. Enter one set of values per food or one total for the whole meal.']
  } satisfies Record<Issue, [string, string]>;
  return new EvidenceInputError(messages[issue][lang === 'id' ? 0 : 1]);
}

export function validateStatedFoodNutrition(text: string, lang: Language): void {
  const { issue } = analyzeNutrition(text);
  if (issue) throw nutritionClarification(issue, lang);
}

export function extractStatedFoodNutrition(text: string): StatedNutrition | null {
  const { values, issue } = analyzeNutrition(text);
  return !issue && Object.keys(values).length ? values : null;
}

export function hasExplicitFoodNutrition(text: string): boolean {
  const { parts, issue } = analyzeNutrition(text);
  return !issue && parts.some((part) => Object.keys(part.values).length > 0);
}

export function stripStatedNutritionText(text: string): string {
  return splitNutritionParts(text).map((part) => withoutSpans(part, analyzePart(part).spans)
    .replace(/\b(?:sekitar|kira-kira|kurang lebih|total|kalorinya|ubah jadi|ganti jadi|edit jadi|jadikan)\b/gi, ' ')
    .replace(/[()]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:\-/]+|[\s,;:\-/]+$/g, '')
    .trim()).filter(Boolean).join(' + ');
}

export function reconcileItemNutrition(item: FoodItem, stated: StatedNutrition): FoodItem {
  let proteinG = stated.proteinG ?? item.proteinG;
  let carbsG = stated.carbsG ?? item.carbsG;
  let fatG = stated.fatG ?? item.fatG;
  let fiberG = stated.fiberG ?? item.fiberG ?? 0;
  if (fiberG > carbsG && stated.carbsG === undefined) carbsG = fiberG;
  fiberG = Math.min(fiberG, carbsG);

  if (stated.calories === undefined) {
    const updated: FoodItem = {
      ...item,
      proteinG,
      carbsG,
      fatG,
      ...(item.fiberG !== undefined || stated.fiberG !== undefined ? { fiberG } : {}),
      calories: estimatedFoodEnergy({ proteinG, carbsG, fatG, fiberG, alcoholG: item.alcoholG })
    };
    return updated;
  }

  const targetCal = Math.max(0, Math.round(stated.calories));
  if (targetCal === 0) {
    return {
      ...item,
      calories: 0,
      proteinG: stated.proteinG ?? 0,
      carbsG: stated.carbsG ?? stated.fiberG ?? 0,
      fatG: stated.fatG ?? 0,
      ...(item.fiberG !== undefined || stated.fiberG !== undefined ? { fiberG: stated.fiberG ?? 0 } : {})
    };
  }

  const currentCal = estimatedFoodEnergy({ proteinG, carbsG, fatG, fiberG, alcoholG: item.alcoholG });
  const delta = targetCal - currentCal;
  const lockedProtein = stated.proteinG !== undefined;
  const lockedCarbs = stated.carbsG !== undefined;
  const lockedFat = stated.fatG !== undefined;

  if (Math.abs(delta) > Math.max(8, targetCal * 0.12)) {
    const lockedCal =
      (lockedProtein ? 4 * proteinG : 0) +
      (lockedCarbs ? 4 * Math.max(0, carbsG - fiberG) + 2 * fiberG : 0) +
      (lockedFat ? 9 * fatG : 0);
    const unlockedCal = currentCal - lockedCal;
    const remainingTarget = Math.max(0, targetCal - lockedCal);
    if (unlockedCal > 0) {
      const ratio = remainingTarget / unlockedCal;
      if (!lockedProtein) proteinG = roundMacro(proteinG * ratio);
      if (!lockedCarbs) {
        carbsG = roundMacro(carbsG * ratio);
        if (stated.fiberG === undefined) fiberG = roundMacro(Math.min(carbsG, fiberG * ratio));
      }
      if (!lockedFat) fatG = roundMacro(fatG * ratio);
    } else if (!lockedCarbs) {
      carbsG = roundMacro(fiberG + remainingTarget / 4);
    }
  } else if (!lockedCarbs && delta !== 0) {
    carbsG = roundMacro(Math.max(fiberG, carbsG + delta / 4));
  }

  return {
    ...item,
    calories: targetCal,
    proteinG,
    carbsG: Math.max(carbsG, fiberG),
    fatG,
    ...(item.fiberG !== undefined || stated.fiberG !== undefined ? { fiberG } : {})
  };
}

export function scaleFoodItemsToCalories(items: FoodItem[], targetCalories: number): FoodItem[] {
  if (!items.length) return items;
  const target = Math.max(0, Math.round(targetCalories));
  if (target === 0) {
    return items.map((item) => reconcileItemNutrition(item, { calories: 0 }));
  }
  const currentTotal = items.reduce((sum, item) => sum + item.calories, 0);
  let running = 0;
  return items.map((item) => {
    const previous = Math.round(running);
    running += currentTotal > 0 ? item.calories / currentTotal * target : target / items.length;
    const calories = Math.round(running) - previous;
    if (currentTotal <= 0) return reconcileItemNutrition(item, { calories });
    const factor = target / currentTotal;
    return {
      ...item,
      calories,
      proteinG: roundMacro(item.proteinG * factor),
      carbsG: roundMacro(item.carbsG * factor),
      fatG: roundMacro(item.fatG * factor),
      ...(item.fiberG !== undefined ? { fiberG: roundMacro(item.fiberG * factor) } : {})
    };
  });
}

function roundValues(values: StatedNutrition): StatedNutrition {
  return Object.fromEntries(Object.entries(values).map(([key, amount]) => [
    key, key === 'calories' ? Math.round(amount) : roundMacro(amount)
  ]));
}

function applyPart(item: FoodItem, part: NutritionPart): FoodItem {
  if (!Object.keys(part.values).length) return item;
  const updated = reconcileItemNutrition(item, roundValues(part.values));
  if (part.consumedPortion !== undefined) updated.portion = part.consumedPortion;
  // Explicit values become the basis for later edits. Never keep an old
  // reference basis that can overwrite the agreed amount on the next edit.
  if (item.portionBasis || part.consumedPortion !== undefined) {
    const { portionBasis, portionFactor, ...basis } = updated;
    return { ...updated, portionBasis: {
      portion: basis.portion, calories: basis.calories, proteinG: basis.proteinG,
      carbsG: basis.carbsG, fatG: basis.fatG,
      ...(basis.fiberG !== undefined && { fiberG: basis.fiberG }),
      ...(basis.sugarG !== undefined && { sugarG: basis.sugarG }),
      ...(basis.alcoholG !== undefined && { alcoholG: basis.alcoholG })
    }, portionFactor: 1 };
  }
  return updated;
}

export function applyStatedFoodNutrition(items: FoodItem[], text: string, lang: Language = 'en'): FoodItem[] {
  if (!items.length) return items;
  const { parts, values, issue } = analyzeNutrition(text);
  if (issue) throw nutritionClarification(issue, lang);
  if (!parts.some((part) => Object.keys(part.values).length)) return items;

  if (parts.length === items.length) {
    // Use an exact name match when the model returned the same descriptions
    // in another order. Otherwise use the requested input order.
    const names = parts.map((part) => stripStatedNutritionText(part.description).toLowerCase());
    const order = items.map((item) => names.indexOf(item.name.toLowerCase()));
    const matched = order.every((index) => index !== -1) && new Set(order).size === parts.length;
    return items.map((item, index) => applyPart(item, parts[matched ? order[index] : index]));
  }

  if (parts.length > 1 && parts.some((part) =>
    Object.keys(part.values).some((key) => values[key as Nutrient] === undefined)
  )) {
    throw nutritionClarification('conflict', lang);
  }
  if (items.length === 1) return [applyPart(items[0], { values, spans: [] })];

  const scaled = values.calories === undefined ? items : scaleFoodItemsToCalories(items, values.calories);
  const statedMacros = ['proteinG', 'carbsG', 'fatG', 'fiberG'] as const;
  const allocated: StatedNutrition[] = scaled.map((item) =>
    values.calories === undefined ? {} : { calories: item.calories });
  for (const key of statedMacros) {
    if (values[key] === undefined) continue;
    const weights = scaled.map((item, index) =>
      (key === 'fiberG' ? allocated[index].carbsG : undefined) ?? item[key] ?? 0);
    const original = weights.reduce((sum, weight) => sum + weight, 0);
    let cumulative = 0;
    let assigned = 0;
    for (const [index, weight] of weights.entries()) {
      cumulative += (original > 0 ? weight / original : 1 / scaled.length) * values[key]!;
      const throughThisItem = roundMacro(cumulative);
      allocated[index][key] = roundMacro(throughThisItem - assigned);
      assigned = throughThisItem;
    }
  }
  return scaled.map((item, index) => applyPart(item, { values: allocated[index], spans: [] }));
}

export function tryDirectManualFoodEstimate(
  text: string,
  lang: Language
): { items: FoodItem[]; totals: MacroTotals; aiNote: string } | null {
  const { parts, issue } = analyzeNutrition(text);
  if (issue) throw nutritionClarification(issue, lang);
  const items: FoodItem[] = [];
  for (const part of parts) {
    const stated = roundValues(part.values);
    if (stated.calories === undefined) return null;
    const hasAllMacros = stated.proteinG !== undefined && stated.carbsG !== undefined && stated.fatG !== undefined;
    if (!hasAllMacros && stated.calories !== 0) return null;

    const name = stripStatedNutritionText(part.description) || (lang === 'id' ? 'Makanan tercatat' : 'Logged food');
    items.push({
      name: name.charAt(0).toUpperCase() + name.slice(1),
      portion: part.consumedPortion ?? (lang === 'id' ? '1 porsi' : '1 serving'),
      calories: stated.calories,
      proteinG: stated.proteinG ?? 0,
      carbsG: Math.max(stated.fiberG ?? 0, stated.carbsG ?? 0),
      fatG: stated.fatG ?? 0,
      ...(stated.fiberG !== undefined ? { fiberG: stated.fiberG } : {}),
      evidence: { kind: 'manual' }
    });
  }

  return {
    items,
    totals: {
      calories: items.reduce((sum, item) => sum + item.calories, 0),
      proteinG: roundMacro(items.reduce((sum, item) => sum + item.proteinG, 0)),
      carbsG: roundMacro(items.reduce((sum, item) => sum + item.carbsG, 0)),
      fatG: roundMacro(items.reduce((sum, item) => sum + item.fatG, 0)),
      fiberG: roundMacro(items.reduce((sum, item) => sum + (item.fiberG ?? 0), 0))
    },
    aiNote: lang === 'id' ? 'Menggunakan angka nutrisi yang kamu masukkan.' : 'Using the nutrition values you entered.'
  };
}
