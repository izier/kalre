import type { FoodItem, FoodLog, Language, MacroTotals, PortionBasis } from '../types/domain.js';
import { isReferenceItem } from './foodEvidence.js';

export type ComponentEdit =
  | { kind: 'existing'; index: number; factor: number }
  | { kind: 'reference'; query: string; grams: number; factor: number }
  | { kind: 'manual'; item: FoodItem; factor: number };

export type ServingShare = 1 | 0.5;

export interface ServingSelection {
  servings: number;
  share: ServingShare;
}

export function pricePerServing(totalIdr: number | null, servings: number): number | null {
  return totalIdr === null ? null : Math.round(totalIdr / servings);
}

export function parseMeasuredPortion(portion: string): { amount: number; unit: 'g' | 'ml' } | undefined {
  const match = /^(\d+(?:[.,]\d+)?)\s*(g|gr|grm|grams?|ml)$/i.exec(portion.trim());
  if (!match) return undefined;
  const amount = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(amount)) return undefined;
  return { amount, unit: match[2].toLowerCase() === 'ml' ? 'ml' : 'g' };
}

export function portionGrams(item: FoodItem): number | undefined {
  if (item.portionUnverified) return undefined;
  const measured = parseMeasuredPortion(item.portionBasis?.portion ?? item.portion);
  return measured === undefined ? undefined : measured.amount * (item.portionFactor ?? 1);
}

function roundedPortionNumber(amount: number): number {
  return amount > 0 && amount < 0.01 ? Number(amount.toPrecision(2)) : Number(amount.toFixed(2));
}

function requiresPortionReview(item: FoodItem, multiplier: number) {
  return item.portionUnverified || (Number.isFinite(multiplier) && multiplier > 0 && multiplier !== 1 && !item.portionBasis);
}

export function itemsWithPortionStatus(log: Pick<FoodLog, 'items' | 'multiplier'>): FoodItem[] {
  return log.items.map((item) => requiresPortionReview(item, log.multiplier) ? { ...item, portionUnverified: true } : item);
}

export function foodPortionLabel(item: FoodItem, lang: Language, multiplier = 1): string {
  return requiresPortionReview(item, multiplier)
    ? (lang === 'id' ? 'Porsi perlu diperiksa' : 'Portion needs review')
    : item.portion;
}

export function scaleComponent(item: FoodItem, factor: number): FoodItem {
  if (factor === 1) return item;
  const basis: PortionBasis = item.portionBasis ?? {
    portion: item.portion, calories: item.calories, proteinG: item.proteinG, carbsG: item.carbsG,
    fatG: item.fatG, ...(item.fiberG !== undefined && { fiberG: item.fiberG }),
    ...(item.sugarG !== undefined && { sugarG: item.sugarG }),
    ...(item.alcoholG !== undefined && { alcoholG: item.alcoholG })
  };
  const multiplied = (item.portionFactor ?? 1) * factor;
  // Older component edits stored the factor to ten significant digits.
  const portionFactor = Math.abs(multiplied - 1) < 1e-9 ? 1 : Number(multiplied.toPrecision(15));
  const measured = parseMeasuredPortion(basis.portion);
  const portion = item.portionUnverified || portionFactor === 1 ? basis.portion : measured !== undefined
    ? `${roundedPortionNumber(measured.amount * portionFactor)} ${measured.unit}`
    : `${roundedPortionNumber(portionFactor)} × ${basis.portion}`;
  const scale = (amount: number) => Number((amount * portionFactor).toPrecision(14));
  return {
    ...item, ...basis, portion, portionBasis: basis, portionFactor,
    calories: scale(basis.calories),
    proteinG: scale(basis.proteinG),
    carbsG: scale(basis.carbsG),
    fatG: scale(basis.fatG),
    ...(basis.fiberG !== undefined && { fiberG: scale(basis.fiberG) }),
    ...(basis.sugarG !== undefined && { sugarG: scale(basis.sugarG) }),
    ...(basis.alcoholG !== undefined && { alcoholG: scale(basis.alcoholG) })
  };
}

export function componentTotals(items: FoodItem[]): MacroTotals {
  const sum = (key: 'calories' | 'proteinG' | 'carbsG' | 'fatG' | 'fiberG') =>
    Number(items.reduce((total, item) => total + (item[key] ?? 0), 0).toPrecision(13));
  const macro = (key: 'proteinG' | 'carbsG' | 'fatG' | 'fiberG') => Math.round(sum(key) * 10) / 10;
  const sugarG = completeMealSugar(items);
  return { calories: Math.round(sum('calories')), proteinG: macro('proteinG'), carbsG: macro('carbsG'),
    fatG: macro('fatG'), fiberG: macro('fiberG'), ...(sugarG !== null ? { sugarG: Math.round(sugarG * 10) / 10 } : {}) };
}

export function completeMealSugar(items: readonly { sugarG?: number }[]): number | null {
  if (!items.length || items.some((item) => item.sugarG == null || !Number.isFinite(item.sugarG) || item.sugarG < 0)) {
    return null;
  }
  return items.reduce((sum, item) => sum + item.sugarG!, 0);
}

export function scaleMealItems(source: FoodItem[], factor: number) {
  const items = source.map((item) => scaleComponent(item, factor));
  return { items, totals: componentTotals(items) };
}

export function selectMealServing(items: FoodItem[], selection: ServingSelection) {
  return scaleMealItems(items, selection.share / selection.servings);
}

export function servingFit(items: FoodItem[], totals: MacroTotals, remainingCalories: number, remainingProteinG: number) {
  const range = items.every(isReferenceItem) ? null : {
    low: Math.floor(totals.calories * 0.75), high: Math.ceil(totals.calories * 1.25)
  };
  const afterCalories = remainingCalories - totals.calories;
  const fit: 'over' | 'close' | 'within' = afterCalories < 0 && (!range || remainingCalories < range.low) ? 'over'
    : (range?.high ?? totals.calories) > remainingCalories ? 'close' : 'within';
  return { range, fit, afterCalories, afterProteinG: Math.max(0, Math.round((remainingProteinG - totals.proteinG) * 10) / 10) };
}
