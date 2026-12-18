export type HandoffNutritionBasis = 'per_serving' | 'per_100g' | 'per_recipe';
export type HandoffNutritionSource =
  | 'tkpi'
  | 'usda'
  | 'kalre_catalog'
  | 'off'
  | 'bpom_ocr'
  | 'ai_estimate'
  | 'manual';
export type HandoffNutritionConfidence = 'high' | 'medium' | 'low';

export interface HandoffNutritionEstimate {
  calories: number;
  protein: number;
  carbohydrates: number;
  fat: number;
  fiber: number | null;
  sodium: number | null;
  basis: HandoffNutritionBasis;
  source: HandoffNutritionSource;
  confidence: HandoffNutritionConfidence;
}

export interface HandoffIngredientItem {
  name: string;
  ingredientId: string | null;
  quantity: number;
  unit: string;
  grams: number | null;
  note: string | null;
}

export interface MealHandoffPayload {
  v: '1';
  sourceApp: 'slera';
  recipeId: string | null;
  title: string;
  servings: number;
  portionMultiplier: number;
  ingredients: HandoffIngredientItem[];
  nutrition: HandoffNutritionEstimate | null;
  sourceUrl: string | null;
}

export interface SharedIntake {
  file?: File;
  text?: string;
  source?: 'share' | 'handoff';
  handoff?: MealHandoffPayload;
}

export const HANDOFF_QUERY_KEYS = [
  'handoff',
  'payload',
  'sourceApp',
  'recipeId',
  'title',
  'servings',
  'portionMultiplier',
  'calories',
  'protein',
  'carbs',
  'carbohydrates',
  'fat',
  'fiber',
  'sodium',
  'basis',
  'source',
  'confidence',
  'ingredients',
  'sourceUrl'
] as const;

const VALID_BASES = new Set<HandoffNutritionBasis>(['per_serving', 'per_100g', 'per_recipe']);
const VALID_SOURCES = new Set<HandoffNutritionSource>([
  'tkpi',
  'usda',
  'kalre_catalog',
  'off',
  'bpom_ocr',
  'ai_estimate',
  'manual'
]);
const VALID_CONFIDENCES = new Set<HandoffNutritionConfidence>(['high', 'medium', 'low']);

function parseNumericInput(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

function clampNumber(raw: unknown, min: number, max: number, fallback: number): number {
  const num = parseNumericInput(raw);
  if (num === null) return fallback;
  return Math.min(max, Math.max(min, num));
}

function finiteInRange(raw: unknown, min: number, max: number): number | null {
  const num = parseNumericInput(raw);
  if (num === null || num < min || num > max) return null;
  return num;
}

function normalizeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizeOptionalString(raw: unknown, maxLength: number): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

function parseIngredients(raw: unknown): HandoffIngredientItem[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        return [];
      }
    } else {
      list = trimmed.split(/[\n,;]+/).map((part) => part.trim()).filter(Boolean);
    }
  } else {
    return [];
  }

  const items: HandoffIngredientItem[] = [];
  for (const entry of list) {
    if (items.length >= 50) break;
    if (typeof entry === 'string') {
      const name = entry.trim().slice(0, 120);
      if (!name) continue;
      items.push({ name, ingredientId: null, quantity: 1, unit: 'serving', grams: null, note: null });
      continue;
    }
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const name = normalizeOptionalString(obj.name, 120);
    if (!name) continue;
    const quantity = finiteInRange(obj.quantity, 0, 10000) ?? 1;
    const unit = normalizeOptionalString(obj.unit, 40) ?? 'serving';
    const grams = finiteInRange(obj.grams, 0, 100000);
    items.push({
      name,
      ingredientId: normalizeOptionalString(obj.ingredientId, 80),
      quantity,
      unit,
      grams,
      note: normalizeOptionalString(obj.note, 200)
    });
  }
  return items;
}

function parseNutrition(raw: unknown): HandoffNutritionEstimate | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const calories = finiteInRange(obj.calories, 0, 100000);
  const protein = finiteInRange(obj.protein, 0, 10000);
  const carbohydrates = finiteInRange(obj.carbohydrates ?? obj.carbs, 0, 10000);
  const fat = finiteInRange(obj.fat, 0, 10000);
  const fiber = finiteInRange(obj.fiber, 0, 5000);
  const sodium = finiteInRange(obj.sodium, 0, 100000);

  if (calories === null && protein === null && carbohydrates === null && fat === null) {
    return null;
  }

  const basis = typeof obj.basis === 'string' && VALID_BASES.has(obj.basis as HandoffNutritionBasis)
    ? (obj.basis as HandoffNutritionBasis)
    : 'per_serving';
  const source = typeof obj.source === 'string' && VALID_SOURCES.has(obj.source as HandoffNutritionSource)
    ? (obj.source as HandoffNutritionSource)
    : 'ai_estimate';
  const confidence = typeof obj.confidence === 'string' && VALID_CONFIDENCES.has(obj.confidence as HandoffNutritionConfidence)
    ? (obj.confidence as HandoffNutritionConfidence)
    : 'medium';

  return {
    calories: calories ?? 0,
    protein: protein ?? 0,
    carbohydrates: carbohydrates ?? 0,
    fat: fat ?? 0,
    fiber,
    sodium,
    basis,
    source,
    confidence
  };
}

export function parseHandoffV1(search: string): MealHandoffPayload | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  if (params.get('handoff') !== 'v1') return null;

  let raw: Record<string, unknown>;
  const rawPayload = params.get('payload');
  if (rawPayload !== null) {
    try {
      const parsed = JSON.parse(rawPayload) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      raw = parsed as Record<string, unknown>;
    } catch {
      return null;
    }
    if (raw.v !== undefined && raw.v !== '1' && raw.v !== 1) return null;
    if (raw.sourceApp !== undefined && raw.sourceApp !== 'slera') return null;
  } else {
    const sourceApp = params.get('sourceApp');
    if (sourceApp !== null && sourceApp !== 'slera') return null;
    raw = {
      recipeId: params.get('recipeId'),
      title: params.get('title'),
      servings: params.get('servings'),
      portionMultiplier: params.get('portionMultiplier'),
      ingredients: params.get('ingredients'),
      sourceUrl: params.get('sourceUrl'),
      nutrition: {
        calories: params.get('calories'),
        protein: params.get('protein'),
        carbohydrates: params.get('carbohydrates') ?? params.get('carbs'),
        fat: params.get('fat'),
        fiber: params.get('fiber'),
        sodium: params.get('sodium'),
        basis: params.get('basis'),
        source: params.get('source'),
        confidence: params.get('confidence')
      }
    };
  }

  if (typeof raw.title !== 'string') return null;
  const title = raw.title.trim();
  if (!title || title.length > 200) return null;

  return {
    v: '1',
    sourceApp: 'slera',
    recipeId: normalizeOptionalString(raw.recipeId, 120),
    title,
    servings: clampNumber(raw.servings, 0.25, 100, 1),
    portionMultiplier: clampNumber(raw.portionMultiplier, 0.1, 20, 1),
    ingredients: parseIngredients(raw.ingredients),
    nutrition: parseNutrition(raw.nutrition),
    sourceUrl: normalizeHttpsUrl(raw.sourceUrl)
  };
}

export function handoffToSharedIntake(payload: MealHandoffPayload): SharedIntake {
  const parts: string[] = [payload.title];
  if (payload.portionMultiplier !== 1 || payload.servings !== 1) {
    const portionMeta: string[] = [];
    if (payload.portionMultiplier !== 1) portionMeta.push(`${payload.portionMultiplier}x`);
    if (payload.servings !== 1) portionMeta.push(`${payload.servings} servings`);
    parts.push(`(${portionMeta.join(', ')})`);
  }
  if (payload.nutrition) {
    const n = payload.nutrition;
    const macros = [
      `${Math.round(n.calories)} kcal`,
      `${Math.round(n.protein)}g P`,
      `${Math.round(n.carbohydrates)}g C`,
      `${Math.round(n.fat)}g F`
    ];
    if (n.fiber !== null) macros.push(`${Math.round(n.fiber)}g fiber`);
    parts.push(`— ${macros.join(' · ')}`);
  }
  if (payload.ingredients.length > 0) {
    const ingNames = payload.ingredients
      .slice(0, 8)
      .map((item) => (item.grams !== null ? `${item.name} (${item.grams}g)` : item.name))
      .join(', ');
    parts.push(`· ${ingNames}`);
  }
  const text = parts.join(' ').slice(0, 500).trim();
  return {
    text,
    source: 'handoff',
    handoff: payload
  };
}

export async function consumeSharedIntake(): Promise<SharedIntake | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open('kalre-share-v1');
    const response = await cache.match('/__kalre_shared_payload__');
    if (!response) return null;
    await cache.delete('/__kalre_shared_payload__');
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.startsWith('image/')) {
      const blob = await response.blob();
      const rawName = response.headers.get('x-share-filename');
      const fileName = rawName ? decodeURIComponent(rawName) : 'shared-meal.jpg';
      const rawText = response.headers.get('x-share-text');
      const text = rawText ? decodeURIComponent(rawText) : undefined;
      return { file: new File([blob], fileName, { type: contentType }), text, source: 'share' };
    }
    const data = (await response.json()) as { text?: string };
    return data.text ? { text: data.text, source: 'share' } : null;
  } catch {
    return null;
  }
}
