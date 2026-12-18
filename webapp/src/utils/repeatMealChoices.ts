import { itemsWithPortionStatus, portionGrams } from '../../../backend/src/services/foodComponents';
import type { FoodLog, MealChoices, SavedMeal } from '../api/client';

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
const amount = (value?: number) => value === undefined ? null : Number(value.toPrecision(12));
type Meal = FoodLog | SavedMeal;

function servingKey(meal: Meal) {
  const items = 'multiplier' in meal ? itemsWithPortionStatus(meal) : meal.items;
  if (!items.length) return meal.id;
  const components = items.map((item) => {
    const evidence = item.evidence;
    const source = evidence && 'source' in evidence
      ? [
          evidence.source,
          evidence.code,
          'preparation' in evidence ? evidence.preparation : undefined,
          'version' in evidence ? evidence.version : undefined
        ]
      : [evidence?.kind, item.referenceId, normalize(item.name)];
    return JSON.stringify([source, amount(portionGrams(item)) ?? normalize(item.portion),
      item.portionUnverified ?? false, ...[item.calories, item.proteinG, item.carbsG, item.fatG, item.fiberG, item.sugarG, item.alcoholG].map(amount)]);
  }).sort();
  const totals = (row: Meal['totals']) => [row.calories, row.proteinG, row.carbsG, row.fatG, row.fiberG, row.sugarG].map(amount);
  return JSON.stringify([components, totals(meal.totals), meal.nutritionOverride && totals(meal.nutritionOverride.originalTotals)]);
}

export function repeatMealChoices(choices: MealChoices) {
  const seenPins = new Set<string>();
  const seenServings = new Set<string>();
  const saved = choices.saved.filter((meal) => {
    const serving = servingKey(meal);
    const pinned = JSON.stringify([normalize(meal.name), normalize(meal.vendor), serving]);
    if (seenPins.has(pinned)) return false;
    seenPins.add(pinned);
    seenServings.add(serving);
    return true;
  });
  const unseenServing = (meal: FoodLog) => {
    const key = servingKey(meal);
    if (seenServings.has(key)) return false;
    seenServings.add(key);
    return true;
  };
  const yesterday = choices.yesterday.filter(unseenServing);
  const recent = choices.recent.filter(unseenServing);
  return { saved, yesterday, recent, shortcuts: [...saved, ...recent, ...yesterday].slice(0, 3) };
}
