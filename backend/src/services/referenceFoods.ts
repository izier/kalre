import type { FoodEvidence, FoodItem, Language, MacroTotals } from '../types/domain.js';
import { applyStatedFoodNutrition, extractStatedFoodNutrition, stripStatedNutritionText } from './foodOverrides.js';
import { roundMacro } from './nutrition.js';
import { indonesianFoods, type FoodServing } from './indonesianFoods.js';
import { globalStaples, indonesianCatalog, type CatalogFoodEntry } from './indonesianCatalog.js';

// USDA FoodData Central SR Legacy, April 2018. Per 100 g: kcal, protein, carbs, fat, fiber.
// https://fdc.nal.usda.gov/download-datasets/
type ReferenceFood = {
  id: number;
  names: [string, string, ...string[]];
  nutrients: [number, number, number, number, number?];
  servings?: readonly FoodServing[];
};
const foods: ReferenceFood[] = [
  { id: 169757, names: ['cooked white rice', 'nasi putih', 'nasi', 'white rice', 'rice'], nutrients: [130, 2.69, 28.17, 0.28, 0.4],
    servings: [
      { units: ['centong', 'scoop', 'scoops'], grams: 100, label: { id: 'centong', en: 'scoop' } },
      { units: ['cup', 'cups'], grams: 158, label: { id: 'cup', en: 'cup' } },
      { units: ['porsi', 'piring', 'serving', 'servings', 'plate', 'bowl'], grams: 200, label: { id: 'porsi', en: 'serving' } }
    ] },
  { id: 173944, names: ['banana', 'pisang'], nutrients: [89, 1.09, 22.84, 0.33, 2.6],
    servings: [{ units: ['buah', 'biji', 'potong', 'pcs', 'pc', 'piece', 'pieces'], grams: 118, label: { id: 'buah', en: 'piece' }, countable: true }] },
  { id: 173424, names: ['hard-boiled egg', 'telur rebus', 'telor rebus'], nutrients: [155, 12.58, 1.12, 10.61, 0],
    servings: [{ units: ['butir', 'btr', 'buah', 'biji', 'pcs', 'pc', 'piece', 'pieces'], grams: 50, label: { id: 'butir', en: 'piece' }, countable: true }] },
  { id: 171477, names: ['skinless roasted chicken breast', 'dada ayam panggang tanpa kulit', 'dada ayam panggang', 'dada ayam rebus', 'dada ayam kukus', 'dada ayam', 'chicken breast'], nutrients: [165, 31.02, 0, 3.57, 0],
    servings: [
      { units: ['potong', 'ptg', 'fillet', 'pcs', 'pc', 'piece', 'pieces'], grams: 120, label: { id: 'potong', en: 'piece' }, countable: true },
      { units: ['porsi', 'serving', 'servings'], grams: 150, label: { id: 'porsi', en: 'serving' } }
    ] },
  { id: 172475, names: ['raw firm tofu', 'tahu padat mentah'], nutrients: [144, 17.27, 2.78, 8.72, 2.3],
    servings: [{ units: ['potong', 'ptg', 'piece', 'pieces'], grams: 80, label: { id: 'potong', en: 'piece' }, countable: true }] },
  { id: 169967, names: ['boiled broccoli', 'brokoli rebus'], nutrients: [35, 2.38, 7.18, 0.41, 3.3],
    servings: [
      { units: ['porsi', 'serving', 'servings'], grams: 100, label: { id: 'porsi', en: 'serving' } },
      { units: ['cup', 'cups'], grams: 156, label: { id: 'cup', en: 'cup' } }
    ] },
  { id: 172421, names: ['boiled lentils', 'lentil rebus'], nutrients: [116, 9.02, 20.13, 0.38, 7.9],
    servings: [{ units: ['cup', 'cups', 'porsi', 'serving'], grams: 198, label: { id: 'cup', en: 'cup' } }] },
  { id: 171265, names: ['whole milk', 'susu sapi full cream', 'susu full cream'], nutrients: [61, 3.15, 4.8, 3.25, 0],
    servings: [{ units: ['gelas', 'cup', 'cups', 'glass', 'glasses'], grams: 244, label: { id: 'gelas', en: 'cup' } }] },
  { id: 170438, names: ['boiled potato', 'kentang rebus'], nutrients: [87, 1.87, 20.13, 0.1, 1.8],
    servings: [
      { units: ['buah', 'biji', 'pcs', 'pc', 'piece', 'pieces'], grams: 135, label: { id: 'buah', en: 'piece' }, countable: true },
      { units: ['cup', 'cups', 'porsi', 'serving'], grams: 156, label: { id: 'porsi', en: 'cup' } }
    ] },
  { id: 169999, names: ['boiled sweet corn', 'jagung manis rebus', 'jagung rebus'], nutrients: [96, 3.41, 20.98, 1.5, 2.4],
    servings: [{ units: ['buah', 'tongkol', 'pcs', 'pc', 'piece', 'pieces'], grams: 103, label: { id: 'buah', en: 'piece' }, countable: true }] },
  { id: 170394, names: ['boiled carrots', 'wortel rebus'], nutrients: [35, 0.76, 8.22, 0.18, 3],
    servings: [{ units: ['cup', 'cups', 'porsi', 'serving'], grams: 156, label: { id: 'porsi', en: 'cup' } }] },
  { id: 171705, names: ['avocado', 'alpukat'], nutrients: [160, 2, 8.53, 14.66, 6.7],
    servings: [{ units: ['buah', 'biji', 'pcs', 'pc', 'piece', 'pieces'], grams: 150, label: { id: 'buah', en: 'piece' }, countable: true }] },
  { id: 171413, names: ['olive oil', 'minyak zaitun'], nutrients: [884, 0, 0, 100, 0],
    servings: [{ units: ['sdm', 'sendok makan', 'tbsp'], grams: 14, label: { id: 'sdm', en: 'tbsp' } }] },
  { id: 171015, names: ['palm cooking oil', 'minyak goreng sawit', 'minyak goreng'], nutrients: [884, 0, 0, 100, 0],
    servings: [{ units: ['sdm', 'sendok makan', 'tbsp'], grams: 14, label: { id: 'sdm', en: 'tbsp' } }] },
  { id: 172467, names: ['cooked plain tempeh', 'tempe matang tanpa bumbu'], nutrients: [195, 19.91, 7.62, 11.38],
    servings: [{ units: ['potong', 'ptg', 'slice', 'slices', 'piece', 'pieces'], grams: 45, label: { id: 'potong', en: 'piece' }, countable: true }] },
  { id: 168484, names: ['boiled sweet potato', 'ubi jalar rebus', 'ubi rebus'], nutrients: [76, 1.37, 17.72, 0.14, 2.5],
    servings: [{ units: ['buah', 'pcs', 'pc', 'piece', 'pieces'], grams: 150, label: { id: 'buah', en: 'piece' }, countable: true }] },
  { id: 168463, names: ['boiled spinach', 'bayam rebus'], nutrients: [23, 2.97, 3.75, 0.26, 2.4],
    servings: [{ units: ['cup', 'cups', 'porsi', 'serving'], grams: 180, label: { id: 'porsi', en: 'cup' } }] },
  { id: 170499, names: ['shallot', 'bawang merah'], nutrients: [72, 2.5, 16.8, 0.1, 3.2] },
  { id: 169230, names: ['garlic', 'bawang putih'], nutrients: [149, 6.36, 33.06, 0.5, 2.1] },
  { id: 169231, names: ['fresh ginger', 'jahe segar'], nutrients: [80, 1.82, 17.77, 0.75, 2] },
  { id: 172231, names: ['ground turmeric', 'kunyit bubuk'], nutrients: [312, 9.68, 67.14, 3.25, 22.7] },
  { id: 170106, names: ['red chili', 'cabai merah'], nutrients: [40, 1.87, 8.81, 0.44, 1.5] },
  { id: 168156, names: ['lime juice', 'air jeruk nipis'], nutrients: [25, 0.42, 8.42, 0.07, 0.4] }
];

const catalogEntries: readonly CatalogFoodEntry[] = [...indonesianCatalog, ...globalStaples];

const allServingUnits: readonly string[] = (() => {
  const units = new Set<string>();
  for (const item of [...foods, ...indonesianFoods, ...catalogEntries]) {
    for (const serving of item.servings ?? []) {
      for (const unit of serving.units) units.add(unit.toLowerCase());
    }
  }
  return Array.from(units).sort((a, b) => b.length - a.length);
})();

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const unitPattern = allServingUnits.map(escapeRegex).join('|');
const qtyPattern = '(?:\\d+\\s+1\\/2|\\d+½|\\d+(?:[.,]\\d{1,2})?|1\\/2|1\\/4|3\\/4|1\\/3|2\\/3|[½¼¾⅓⅔]|setengah|stgh|half|seperempat|quarter)';
const seUnitPrefixRe = new RegExp(`^se(${unitPattern})\\s+(?:of\\s+)?(.+)$`, 'i');
const qtyUnitPrefixRe = new RegExp(`^(${qtyPattern})\\s+(${unitPattern})\\s+(?:of\\s+)?(.+)$`, 'i');
const qtyUnitSuffixRe = new RegExp(`^(.+?)\\s+(${qtyPattern})\\s+(${unitPattern})$`, 'i');
const countablePrefixRe = new RegExp(`^(${qtyPattern})\\s+(.+)$`, 'i');

function parseQuantity(raw: string): number | null {
  const s = raw.trim().toLowerCase().replace(',', '.');
  if (s === '½' || s === '1/2' || s === 'setengah' || s === 'stgh' || s === 'half') return 0.5;
  if (s === '¼' || s === '1/4' || s === 'seperempat' || s === 'quarter') return 0.25;
  if (s === '¾' || s === '3/4') return 0.75;
  if (s === '⅓' || s === '1/3') return 1 / 3;
  if (s === '⅔' || s === '2/3') return 2 / 3;
  const mixed = /^(\d+)\s*(?:1\/2|½)$/.exec(s);
  if (mixed) return Number(mixed[1]) + 0.5;
  const value = Number(s);
  return Number.isFinite(value) && value > 0 && value <= 50 ? value : null;
}

function formatQty(qty: number, lang: Language): string {
  if (Math.abs(qty - 0.5) < 0.001) return '½';
  if (Math.abs(qty - 0.25) < 0.001) return '¼';
  if (Math.abs(qty - 0.75) < 0.001) return '¾';
  if (Math.abs(qty - 1.5) < 0.001) return lang === 'id' ? '1½' : '1.5';
  const rounded = Math.round(qty * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : (lang === 'id' ? String(rounded).replace('.', ',') : String(rounded));
}

function buildItem(
  name: string,
  portion: string,
  grams: number,
  nutrients: readonly [kcal: number, protein: number, carbs: number, fat: number, fiber?: number],
  evidence: FoodEvidence,
  referenceId?: number
): FoodItem {
  const [calories, protein, carbs, fat, fiber] = nutrients;
  const scale = (value: number) => roundMacro(value * grams / 100);
  return {
    name,
    portion,
    calories: Math.round(calories * grams / 100),
    proteinG: scale(protein),
    carbsG: scale(carbs),
    fatG: scale(fat),
    ...(fiber !== undefined ? { fiberG: scale(fiber) } : {}),
    ...(referenceId !== undefined ? { referenceId } : {}),
    evidence
  };
}

function foodPortion(food: ReferenceFood, grams: number, lang: Language, portionLabel?: string, catalog = false): FoodItem {
  const evidence: FoodEvidence = catalog
    ? { kind: 'catalog', source: 'USDA', code: String(food.id) }
    : { kind: 'reference', source: 'USDA', version: 'SR Legacy 2018', code: String(food.id) };
  return buildItem(food.names[lang === 'id' ? 1 : 0], portionLabel ?? `${grams} g`, grams, food.nutrients, evidence, food.id);
}

export function referenceFoodById(id: number, grams: number, lang: Language): FoodItem {
  const food = foods.find((entry) => entry.id === id);
  if (!food) throw new RangeError(`Unknown FoodData Central entry: ${id}`);
  return foodPortion(food, grams, lang);
}

function normalizedName(name: string): string {
  return name.toLowerCase().trim().replace(/[‐‑–—-]/g, ' ').replace(/\s+/g, ' ');
}

function matchesEntryName(names: readonly string[], query: string): boolean {
  return names.some((alias) => normalizedName(alias) === query);
}

function resolveNaturalUnit(input: string, lang: Language): FoodItem | null {
  let qty: number | null = null;
  let unit: string | null = null;
  let rawFoodName: string | null = null;

  const qPrefix = qtyUnitPrefixRe.exec(input);
  if (qPrefix) {
    qty = parseQuantity(qPrefix[1]);
    unit = qPrefix[2].toLowerCase();
    rawFoodName = qPrefix[3];
  } else {
    const sePrefix = seUnitPrefixRe.exec(input);
    if (sePrefix) {
      qty = 1;
      unit = sePrefix[1].toLowerCase();
      rawFoodName = sePrefix[2];
    } else {
      const qSuffix = qtyUnitSuffixRe.exec(input);
      if (qSuffix) {
        qty = parseQuantity(qSuffix[2]);
        unit = qSuffix[3].toLowerCase();
        rawFoodName = qSuffix[1];
      } else {
        const cPrefix = countablePrefixRe.exec(input);
        if (cPrefix) {
          qty = parseQuantity(cPrefix[1]);
          rawFoodName = cPrefix[2];
        }
      }
    }
  }

  if (qty === null || !rawFoodName) return null;
  const name = normalizedName(rawFoodName);
  const pickServing = (servings?: readonly FoodServing[]) => {
    if (!servings?.length) return undefined;
    if (unit) return servings.find((s) => s.units.includes(unit!));
    return servings.find((s) => s.countable);
  };

  const food = foods.find((entry) => matchesEntryName(entry.names, name));
  if (food) {
    const serving = pickServing(food.servings);
    if (!serving) return null;
    const grams = Math.round(qty * serving.grams * 10) / 10;
    if (grams <= 0 || grams > 2500) return null;
    return foodPortion(food, grams, lang, `${formatQty(qty, lang)} ${serving.label[lang]} (${Math.round(grams)} g)`, true);
  }

  const local = indonesianFoods.find((entry) => matchesEntryName(entry.names, name));
  if (local) {
    const serving = pickServing(local.servings);
    if (!serving) return null;
    const grams = Math.round(qty * serving.grams * 10) / 10;
    if (grams <= 0 || grams > 2500) return null;
    const [kcal, protein, fat, carbs, fiber] = local.per100g;
    return buildItem(
      local.names[lang === 'id' ? 0 : 1],
      `${formatQty(qty, lang)} ${serving.label[lang]} (${Math.round(grams)} g)`,
      grams,
      [kcal, protein, carbs, fat, fiber],
      { kind: 'catalog', source: 'TKPI', code: local.code, preparation: local.preparation[lang] }
    );
  }

  const catalog = catalogEntries.find((entry) => matchesEntryName(entry.names, name));
  if (catalog) {
    const serving = pickServing(catalog.servings);
    if (!serving) return null;
    const grams = Math.round(qty * serving.grams * 10) / 10;
    if (grams <= 0 || grams > 2500) return null;
    return buildItem(
      catalog.names[lang === 'id' ? 0 : 1],
      `${formatQty(qty, lang)} ${serving.label[lang]} (${Math.round(grams)} g)`,
      grams,
      catalog.per100g,
      {
        kind: 'catalog',
        source: 'Kalre',
        code: catalog.code,
        ...(catalog.preparation ? { preparation: catalog.preparation[lang] } : {})
      }
    );
  }

  return null;
}

export function referenceFood(text: string, lang: Language): FoodItem | null {
  const input = text.trim();
  const base = resolveExactReferenceFood(input, lang);
  if (base) return base;
  const stated = extractStatedFoodNutrition(input);
  if (!stated) return null;
  const clean = stripStatedNutritionText(input);
  if (!clean || clean === input) return null;
  const resolved = resolveExactReferenceFood(clean, lang);
  return resolved ? applyStatedFoodNutrition([resolved], input, lang)[0] ?? resolved : null;
}

function toGramsFromWeightUnit(rawValue: string, rawUnit: string): { grams: number; portionLabel: string } | null {
  const num = Number(rawValue.replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return null;
  const unit = rawUnit.toLowerCase();
  const factor = unit === 'kg' ? 1000 : unit === 'ons' ? 100 : 1;
  const grams = Math.round(num * factor * 10) / 10;
  if (grams <= 0 || grams > 2000) return null;
  const displayAmount = Math.round(num * 10) / 10;
  const portionLabel = unit === 'ml' ? `${displayAmount} ml` : `${grams} g`;
  return { grams, portionLabel };
}

function resolveExactReferenceFood(input: string, lang: Language): FoodItem | null {
  const unitGroup = '(g|gr|grm|gram|grams|ml|ons|kg)';
  const prefix = new RegExp(`^(\\d{1,4}(?:[.,]\\d{1,2})?)\\s*${unitGroup}\\s+(.+)$`, 'i').exec(input);
  const parenSuffix = new RegExp(`^(.+?)\\s*\\(\\s*(\\d{1,4}(?:[.,]\\d{1,2})?)\\s*${unitGroup}\\s*\\)$`, 'i').exec(input);
  const suffix = new RegExp(`^(.+?)\\s+(\\d{1,4}(?:[.,]\\d{1,2})?)\\s*${unitGroup}$`, 'i').exec(input);
  if (!prefix && !parenSuffix && !suffix) return resolveNaturalUnit(input, lang);

  const rawValue = prefix?.[1] ?? parenSuffix?.[2] ?? suffix![2];
  const rawUnit = prefix?.[2] ?? parenSuffix?.[3] ?? suffix![3];
  const rawName = prefix?.[3] ?? parenSuffix?.[1] ?? suffix![1];
  const parsedWeight = toGramsFromWeightUnit(rawValue, rawUnit);
  if (!parsedWeight) return null;

  const { grams, portionLabel } = parsedWeight;
  const name = normalizedName(rawName);
  const food = foods.find((entry) => matchesEntryName(entry.names, name));
  if (food) return foodPortion(food, grams, lang, portionLabel);

  const local = indonesianFoods.find((entry) => matchesEntryName(entry.names, name));
  if (local) {
    const [calories, proteinG, fatG, carbsG, fiberG] = local.per100g;
    return buildItem(
      local.names[lang === 'id' ? 0 : 1],
      portionLabel,
      grams,
      [calories, proteinG, carbsG, fatG, fiberG],
      { kind: 'reference', source: 'TKPI', version: '2017', code: local.code, page: local.page, preparation: local.preparation[lang] }
    );
  }

  const catalog = catalogEntries.find((entry) => matchesEntryName(entry.names, name));
  if (!catalog) return null;
  return buildItem(
    catalog.names[lang === 'id' ? 0 : 1],
    portionLabel,
    grams,
    catalog.per100g,
    {
      kind: 'catalog',
      source: 'Kalre',
      code: catalog.code,
      ...(catalog.preparation ? { preparation: catalog.preparation[lang] } : {})
    }
  );
}

const spaceJoinedSuffixRe = /(?<=\b\d+(?:[.,]\d{1,2})?\s*(?:g|gr|grm|grams?|ml|ons|kg)\)?)\s+(?=[\p{L}\d])/iu;
const spaceJoinedPrefixRe = /(?<=[^\d\s])\s+(?=\d+(?:[.,]\d{1,2})?\s*(?:g|gr|grm|grams?|ml|ons|kg)\b)/iu;

function splitMealParts(text: string, lang: Language): string[] {
  const description = text.trim()
    .replace(/^(?:(?:tadi\s+)?(?:saya|aku)\s+(?:sudah\s+)?makan(?:\s+tepat)?|i\s+ate(?:\s+exactly)?)\s+/i, '')
    .replace(/(?:[.!]\s+|\s+)(?:itu saja|that's all)[.!]?$/i, '')
    .replace(/[.!]$/, '');
  const rawParts = description
    .split(/\s*\+\s*|(?<!\d),\s*|\r?\n+|\s+(?:dan|and)\s+/i)
    .map((part) => part.trim())
    .filter(Boolean);

  const expanded: string[] = [];
  for (const part of rawParts) {
    if (referenceFood(part, lang)) {
      expanded.push(part);
      continue;
    }
    const suffixChunks = part.split(spaceJoinedSuffixRe).map((c) => c.trim()).filter(Boolean);
    if (suffixChunks.length > 1 && suffixChunks.every((c) => referenceFood(c, lang) !== null)) {
      expanded.push(...suffixChunks);
      continue;
    }
    const prefixChunks = part.split(spaceJoinedPrefixRe).map((c) => c.trim()).filter(Boolean);
    if (prefixChunks.length > 1 && prefixChunks.every((c) => referenceFood(c, lang) !== null)) {
      expanded.push(...prefixChunks);
      continue;
    }
    expanded.push(part);
  }
  return expanded;
}

export function referenceMeal(text: string, lang: Language): FoodItem[] | null {
  const parts = splitMealParts(text, lang);
  if (!parts.length || parts.length > 12) return null;
  const items = parts.map((part) => referenceFood(part, lang));
  return items.every((item): item is FoodItem => item !== null) ? items : null;
}

export function resolvePartialReferenceMeal(
  text: string,
  lang: Language
): { matched: Array<{ index: number; item: FoodItem }>; unmatched: Array<{ index: number; text: string }> } | null {
  const parts = splitMealParts(text, lang);
  if (parts.length < 2 || parts.length > 12) return null;
  const matched: Array<{ index: number; item: FoodItem }> = [];
  const unmatched: Array<{ index: number; text: string }> = [];
  parts.forEach((part, index) => {
    const item = referenceFood(part, lang);
    if (item) matched.push({ index, item });
    else unmatched.push({ index, text: part });
  });
  return matched.length > 0 && unmatched.length > 0 ? { matched, unmatched } : null;
}

export function searchFoodReferences(text: string, lang: Language) {
  const query = normalizedName(text);
  const local = indonesianFoods.map((item) => ({
    name: item.names[lang === 'id' ? 0 : 1], names: item.names, source: 'TKPI' as const
  }));
  const usda = foods.map((item) => ({
    name: item.names[lang === 'id' ? 1 : 0], names: item.names, source: 'USDA' as const
  }));
  const kalre = catalogEntries.map((item) => ({
    name: item.names[lang === 'id' ? 0 : 1], names: item.names, source: 'Kalre' as const
  }));
  return [...local, ...usda, ...kalre].filter((item) =>
    query.split(' ').every((token) => item.names.some((name) => normalizedName(name).includes(token))))
    .slice(0, 10).map(({ name, source }) => ({ name, source }));
}

interface UnifiedCatalogItem {
  code: string;
  source: 'TKPI' | 'USDA' | 'Kalre';
  names: readonly string[];
  per100g: readonly [kcal: number, protein: number, carbs: number, fat: number, fiber?: number];
  servings?: readonly FoodServing[];
  preparation?: { id: string; en: string };
}

const unifiedCatalog: readonly UnifiedCatalogItem[] = [
  ...indonesianFoods.map((entry): UnifiedCatalogItem => ({
    code: entry.code,
    source: 'TKPI',
    names: entry.names,
    // indonesianFoods stores [kcal, protein, fat, carbs, fiber]
    per100g: [entry.per100g[0], entry.per100g[1], entry.per100g[3], entry.per100g[2], entry.per100g[4]],
    servings: entry.servings,
    preparation: entry.preparation
  })),
  ...foods.map((entry): UnifiedCatalogItem => ({
    code: String(entry.id),
    source: 'USDA',
    names: entry.names,
    per100g: entry.nutrients,
    servings: entry.servings
  })),
  ...catalogEntries.map((entry): UnifiedCatalogItem => ({
    code: entry.code,
    source: 'Kalre',
    names: entry.names,
    per100g: entry.per100g,
    servings: entry.servings,
    preparation: entry.preparation
  }))
];

const portionGramsRe = /(?:^|\s|\()(\d+(?:[.,]\d+)?)\s*(g|gr|grm|gram|grams|ml|ons|kg)(?=$|[^a-z])/i;

export function parseExplicitGramsFromPortion(portion: string): number | undefined {
  const match = portionGramsRe.exec(portion.trim());
  if (!match) return undefined;
  const raw = Number(match[1].replace(',', '.'));
  const unit = match[2].toLowerCase();
  const factor = unit === 'kg' ? 1000 : unit === 'ons' ? 100 : 1;
  const value = raw * factor;
  return Number.isFinite(value) && value > 0 && value <= 5000 ? Math.round(value * 10) / 10 : undefined;
}

function parseServingUnitGrams(portion: string, servings?: readonly FoodServing[]): number | undefined {
  if (!servings?.length) return undefined;
  const trimmed = portion.trim();
  const qPrefix = new RegExp(`^(${qtyPattern})\\s+(${unitPattern})\\b`, 'i').exec(trimmed);
  if (qPrefix) {
    const qty = parseQuantity(qPrefix[1]);
    const unit = qPrefix[2].toLowerCase();
    const serving = servings.find((s) => s.units.includes(unit));
    if (qty !== null && serving) {
      const grams = Math.round(qty * serving.grams * 10) / 10;
      return grams > 0 && grams <= 5000 ? grams : undefined;
    }
  }
  const sePrefix = new RegExp(`^se(${unitPattern})\\b`, 'i').exec(trimmed);
  if (sePrefix) {
    const unit = sePrefix[1].toLowerCase();
    const serving = servings.find((s) => s.units.includes(unit));
    if (serving) return serving.grams;
  }
  const countableOnly = new RegExp(`^(${qtyPattern})$`, 'i').exec(trimmed);
  if (countableOnly) {
    const qty = parseQuantity(countableOnly[1]);
    const serving = servings.find((s) => s.countable);
    if (qty !== null && serving) {
      const grams = Math.round(qty * serving.grams * 10) / 10;
      return grams > 0 && grams <= 5000 ? grams : undefined;
    }
  }
  return undefined;
}

function defaultServingGrams(servings?: readonly FoodServing[]): number | undefined {
  if (!servings?.length) return undefined;
  const preferred = servings.find((s) => s.units.includes('porsi') || s.units.includes('serving') || s.units.includes('mangkok') || s.units.includes('gelas'));
  return (preferred ?? servings[0])?.grams;
}

function findUnifiedCatalogMatch(name: string): { entry: UnifiedCatalogItem; isPrimary: boolean } | null {
  const query = normalizedName(name);
  if (!query) return null;
  for (const entry of unifiedCatalog) {
    if (entry.names.slice(0, 2).some((n) => normalizedName(n) === query)) {
      return { entry, isPrimary: true };
    }
  }
  for (const entry of unifiedCatalog) {
    if (entry.names.slice(2).some((n) => normalizedName(n) === query)) {
      return { entry, isPrimary: false };
    }
  }
  return null;
}

function computeTotals(items: FoodItem[]): MacroTotals {
  const hasSugar = items.some((item) => item.sugarG !== undefined);
  return {
    calories: items.reduce((sum, item) => sum + item.calories, 0),
    proteinG: roundMacro(items.reduce((sum, item) => sum + item.proteinG, 0)),
    carbsG: roundMacro(items.reduce((sum, item) => sum + item.carbsG, 0)),
    fatG: roundMacro(items.reduce((sum, item) => sum + item.fatG, 0)),
    fiberG: roundMacro(items.reduce((sum, item) => sum + (item.fiberG ?? 0), 0)),
    ...(hasSugar ? { sugarG: roundMacro(items.reduce((sum, item) => sum + (item.sugarG ?? 0), 0)) } : {})
  };
}

const EMBEDDED_FAT_DISH_RE = /\b(goreng|fried|gulai|curry|rendang|opor|balado|santan|geprek|penyet|rica|kalio|nasgor|mie\s+instan|indomie)\b/i;
const HIDDEN_FAT_ADDON_RE = /^(?:minyak(?:\s+goreng(?:\s+sawit)?)?|cooking\s+oil|palm\s+oil|kuah\s+santan|santan(?:\s+cair|\s+kental)?|coconut\s+milk)$/i;

function clampAiEstimatedGrams(
  aiGrams: number,
  entry: UnifiedCatalogItem,
  hasExplicitUserGrams: boolean
): number {
  if (hasExplicitUserGrams) return aiGrams;
  const baseline = defaultServingGrams(entry.servings);
  if (!baseline || baseline <= 0) return aiGrams;
  // Guard against vision models inflating bone-in/gross plated weights into
  // unrealistic edible catalog multiples when the user did not state exact grams.
  const maxReasonable = Math.max(baseline * 2.5, 450);
  if (aiGrams > maxReasonable) return Math.round(baseline * 1.5);
  return aiGrams;
}

export function groundFoodEstimate(
  items: FoodItem[],
  lang: Language
): { items: FoodItem[]; totals: MacroTotals } {
  let hasEmbeddedFatCatalogDish = false;

  const grounded = items.map((item): FoodItem => {
    if (
      item.evidence?.kind === 'reference' ||
      item.evidence?.kind === 'barcode' ||
      item.evidence?.kind === 'manual'
    ) {
      return item;
    }

    const explicitPortionGrams = parseExplicitGramsFromPortion(item.portion);
    const aiEstimatedGrams =
      item.evidence && 'estimatedGrams' in item.evidence && typeof item.evidence.estimatedGrams === 'number'
        ? item.evidence.estimatedGrams
        : undefined;
    const rawAiGrams =
      aiEstimatedGrams !== undefined && Number.isFinite(aiEstimatedGrams) && aiEstimatedGrams > 0 && aiEstimatedGrams <= 5000
        ? Math.round(aiEstimatedGrams * 10) / 10
        : undefined;
    const explicitGrams = explicitPortionGrams ?? rawAiGrams;

    const match = findUnifiedCatalogMatch(item.name);
    if (match) {
      const { entry, isPrimary } = match;
      const unitGrams = parseServingUnitGrams(item.portion, entry.servings);
      // Primary names match on bare dishes (using default serving when grams are unstated);
      // secondary aliases require explicit grams or a matching serving unit to avoid over-matching generic phrases.
      const unClampedGrams = explicitGrams ?? unitGrams ?? (isPrimary ? defaultServingGrams(entry.servings) : undefined);
      const resolvedGrams =
        unClampedGrams !== undefined
          ? clampAiEstimatedGrams(
              unClampedGrams,
              entry,
              explicitPortionGrams !== undefined || unitGrams !== undefined
            )
          : undefined;
      if (resolvedGrams !== undefined && resolvedGrams > 0) {
        const [kcal, protein, carbs, fat, fiber] = entry.per100g;
        if (fat >= 6 && EMBEDDED_FAT_DISH_RE.test(item.name)) {
          hasEmbeddedFatCatalogDish = true;
        }
        const scale = (value: number) => roundMacro((value * resolvedGrams) / 100);
        const newCarbs = scale(carbs);
        const newFiber = fiber !== undefined ? Math.min(newCarbs, scale(fiber)) : undefined;
        const newSugar = item.sugarG !== undefined ? Math.min(newCarbs, roundMacro(item.sugarG)) : undefined;
        return {
          name: item.name,
          portion: item.portion,
          calories: Math.round((kcal * resolvedGrams) / 100),
          proteinG: scale(protein),
          carbsG: newCarbs,
          fatG: scale(fat),
          ...(newFiber !== undefined ? { fiberG: newFiber } : {}),
          ...(newSugar !== undefined ? { sugarG: newSugar } : {}),
          ...(item.alcoholG !== undefined ? { alcoholG: item.alcoholG } : {}),
          evidence: {
            kind: 'catalog',
            source: entry.source,
            code: entry.code,
            ...(entry.preparation ? { preparation: entry.preparation[lang] } : {}),
            estimatedGrams: resolvedGrams
          }
        };
      }
    }

    return {
      ...item,
      evidence: {
        kind: 'estimate',
        ...(explicitGrams !== undefined ? { estimatedGrams: explicitGrams } : {})
      }
    };
  });

  // Prevent double-counting generic AI-split cooking oil or coconut gravy
  // when a catalog-grounded fried/coconut dish in the same meal already includes it.
  const deduped = hasEmbeddedFatCatalogDish
    ? grounded.filter((item) => {
        const isUnstatedAddon =
          item.evidence?.kind !== 'manual' &&
          item.evidence?.kind !== 'barcode' &&
          parseExplicitGramsFromPortion(item.portion) === undefined &&
          HIDDEN_FAT_ADDON_RE.test(item.name.trim());
        return !isUnstatedAddon;
      })
    : grounded;

  return {
    items: deduped,
    totals: computeTotals(deduped)
  };
}
