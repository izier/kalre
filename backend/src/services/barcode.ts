import type { BarcodeProduct } from '../types/domain.js';
import { roundMacro } from './nutrition.js';

const OFF_TIMEOUT_MS = 5000;
const OFF_USER_AGENT = 'Kalre/1.0 (+https://kalre.web.app)';

export interface BarcodeMacrosInput {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  sugarG?: number;
}

export interface BpomLabelInput {
  productName: string;
  brand?: string;
  servingLabel: string;
  servingGrams: number;
  servingsPerPack?: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  sugarG?: number;
}

function gs1CheckDigit(payloadDigits: string): number {
  let sum = 0;
  for (let i = payloadDigits.length - 1, pos = 0; i >= 0; i -= 1, pos += 1) {
    const digit = payloadDigits.charCodeAt(i) - 48;
    sum += digit * (pos % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

function expandUpcEToUpcA(code: string): string | null {
  if (code.length !== 8 || (code[0] !== '0' && code[0] !== '1')) return null;
  const ns = code[0];
  const x1 = code[1];
  const x2 = code[2];
  const x3 = code[3];
  const x4 = code[4];
  const x5 = code[5];
  const x6 = code[6];
  const check = code[7];
  let payload11: string;
  if (x6 === '0' || x6 === '1' || x6 === '2') {
    payload11 = `${ns}${x1}${x2}${x6}0000${x3}${x4}${x5}`;
  } else if (x6 === '3') {
    payload11 = `${ns}${x1}${x2}${x3}00000${x4}${x5}`;
  } else if (x6 === '4') {
    payload11 = `${ns}${x1}${x2}${x3}${x4}00000${x5}`;
  } else {
    payload11 = `${ns}${x1}${x2}${x3}${x4}${x5}0000${x6}`;
  }
  return `${payload11}${check}`;
}

export function isValidGs1Barcode(raw: string): boolean {
  const code = raw.trim();
  if (!/^(?:\d{8}|\d{12}|\d{13})$/.test(code)) return false;
  const checkDigit = Number(code[code.length - 1]);
  if (gs1CheckDigit(code.slice(0, -1)) === checkDigit) return true;
  if (code.length === 8) {
    const expanded = expandUpcEToUpcA(code);
    if (expanded && gs1CheckDigit(expanded.slice(0, -1)) === Number(expanded[expanded.length - 1])) {
      return true;
    }
  }
  return false;
}

export function parseValidatedBarcode(raw: string): string | null {
  const code = raw.trim();
  return isValidGs1Barcode(code) ? code : null;
}

export function validateBarcodeMacros(input: BarcodeMacrosInput): {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sugarG?: number;
} | null {
  const { calories, proteinG, carbsG, fatG } = input;
  const fiberG = input.fiberG ?? 0;
  const sugarG = input.sugarG;

  if (
    !Number.isFinite(calories) ||
    !Number.isFinite(proteinG) ||
    !Number.isFinite(carbsG) ||
    !Number.isFinite(fatG) ||
    !Number.isFinite(fiberG)
  ) {
    return null;
  }

  if (calories < 0 || calories > 900) return null;
  if (proteinG < 0 || proteinG > 100) return null;
  if (carbsG < 0 || carbsG > 100) return null;
  if (fatG < 0 || fatG > 100) return null;
  if (fiberG < 0 || fiberG > 100) return null;
  if (proteinG + carbsG + fatG > 105) return null;

  if (sugarG !== undefined) {
    if (!Number.isFinite(sugarG) || sugarG < 0 || sugarG > 100 || sugarG > carbsG + 1) {
      return null;
    }
  }

  const atwater = 4 * proteinG + 4 * carbsG + 9 * fatG;
  if (Math.abs(calories - atwater) > Math.max(40, 0.25 * atwater)) {
    return null;
  }

  return {
    calories: Math.round(calories),
    proteinG: roundMacro(proteinG),
    carbsG: roundMacro(carbsG),
    fatG: roundMacro(fatG),
    fiberG: roundMacro(fiberG),
    ...(sugarG !== undefined ? { sugarG: roundMacro(sugarG) } : {})
  };
}

function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') {
    const trimmed = value.trim().replace(',', '.');
    if (!trimmed) return undefined;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function parseServingGrams(servingQty: unknown, servingSize: unknown, productQty?: unknown): { grams: number; explicit: boolean } {
  if (typeof servingSize === 'string') {
    const regex = /(\d+(?:[.,]\d+)?)\s*(kg|g|gr|gram|grams|ml|cc|l)\b/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(servingSize)) !== null) {
      const rawVal = Number(match[1].replace(',', '.'));
      const unit = match[2].toLowerCase();
      const grams = (unit === 'kg' || unit === 'l') ? rawVal * 1000 : rawVal;
      if (Number.isFinite(grams) && grams > 0 && grams <= 2000) {
        return { grams: Math.round(grams * 10) / 10, explicit: true };
      }
    }
  }

  const qty = toFiniteNumber(servingQty);
  const looksLikeCount = typeof servingSize === 'string' &&
    /\b(?:bungkus|pack|sachet|botol|kaleng|cup|pcs|pc|buah|keping|potong|slice|slices|piece|pieces|bar|bars|sajian|serving|servings)\b/i.test(servingSize);
  if (qty !== undefined && qty > 0 && qty <= 2000 && !(looksLikeCount && qty <= 5)) {
    return { grams: Math.round(qty * 10) / 10, explicit: true };
  }

  const packGrams = toFiniteNumber(productQty);
  if (packGrams !== undefined && packGrams > 5 && packGrams <= 150) {
    return { grams: Math.round(packGrams * 10) / 10, explicit: false };
  }
  return { grams: 100, explicit: false };
}

function readEnergyKcalCandidate(
  nutriments: Record<string, unknown>,
  suffix: '_100g' | '_serving',
  proteinG: number,
  carbsG: number,
  fatG: number
): number | undefined {
  const kcal = toFiniteNumber(nutriments[`energy-kcal${suffix}`]);
  if (kcal !== undefined && kcal >= 0) return kcal;

  const kj = toFiniteNumber(nutriments[`energy-kj${suffix}`]);
  if (kj !== undefined && kj >= 0) return kj / 4.184;

  const genericEnergy = toFiniteNumber(nutriments[`energy${suffix}`]);
  if (genericEnergy === undefined || genericEnergy < 0) return undefined;

  const unit = String(nutriments['energy_unit'] ?? '').trim().toLowerCase();
  if (unit === 'kcal' || unit === 'kkal') return genericEnergy;
  if (unit === 'kj') return genericEnergy / 4.184;

  const atwater = 4 * proteinG + 4 * carbsG + 9 * fatG;
  const fromKj = genericEnergy / 4.184;
  if (atwater > 0 && Math.abs(fromKj - atwater) < Math.abs(genericEnergy - atwater)) {
    return fromKj;
  }
  return genericEnergy;
}

export function isBarcodeProductSane(product: BarcodeProduct): boolean {
  if (!Number.isFinite(product.servingGrams) || product.servingGrams <= 0 || product.servingGrams > 2000) {
    return false;
  }
  if (!validateBarcodeMacros(product.per100g)) return false;
  if (
    product.source === 'OFF' &&
    product.servingGrams <= 3 &&
    /\b(?:bungkus|pack|sachet|botol|kaleng|cup|pcs|sajian|serving)\b/i.test(product.servingLabel)
  ) {
    return false;
  }
  return true;
}

export async function fetchOpenFoodFactsProduct(
  code: string,
  fetchImpl: typeof fetch = fetch
): Promise<BarcodeProduct | null> {
  const validatedCode = parseValidatedBarcode(code);
  if (!validatedCode) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OFF_TIMEOUT_MS);
  try {
    const url =
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(validatedCode)}.json` +
      `?fields=product_name,product_name_id,brands,serving_size,serving_quantity,product_quantity,nutriments,nutriscore_grade`;
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': OFF_USER_AGENT
      },
      signal: controller.signal
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      status?: number;
      product?: {
        product_name?: string;
        product_name_id?: string;
        brands?: string;
        serving_size?: string;
        serving_quantity?: unknown;
        product_quantity?: unknown;
        nutriments?: Record<string, unknown>;
      };
    };
    if (data?.status !== 1 || !data.product) return null;
    const product = data.product;
    const name = (product.product_name_id || product.product_name || '').trim().slice(0, 120);
    if (!name) return null;

    const nutriments = product.nutriments ?? {};
    const { grams: servingGrams, explicit: hasExplicitServingGrams } = parseServingGrams(
      product.serving_quantity,
      product.serving_size,
      product.product_quantity
    );

    const p100 = toFiniteNumber(nutriments['proteins_100g']);
    const c100 = toFiniteNumber(nutriments['carbohydrates_100g']);
    const f100 = toFiniteNumber(nutriments['fat_100g']);
    const fib100 = toFiniteNumber(nutriments['fiber_100g']) ?? 0;
    const sug100 = toFiniteNumber(nutriments['sugars_100g']);
    const cal100 =
      p100 !== undefined && c100 !== undefined && f100 !== undefined
        ? readEnergyKcalCandidate(nutriments, '_100g', p100, c100, f100)
        : undefined;
    const valid100 =
      cal100 !== undefined && p100 !== undefined && c100 !== undefined && f100 !== undefined
        ? validateBarcodeMacros({ calories: cal100, proteinG: p100, carbsG: c100, fatG: f100, fiberG: fib100, sugarG: sug100 })
        : null;

    const pServ = toFiniteNumber(nutriments['proteins_serving']);
    const cServ = toFiniteNumber(nutriments['carbohydrates_serving']);
    const fServ = toFiniteNumber(nutriments['fat_serving']);
    const fibServ = toFiniteNumber(nutriments['fiber_serving']) ?? 0;
    const sugServ = toFiniteNumber(nutriments['sugars_serving']);
    const calServ =
      pServ !== undefined && cServ !== undefined && fServ !== undefined
        ? readEnergyKcalCandidate(nutriments, '_serving', pServ, cServ, fServ)
        : undefined;
    const servingFactor = servingGrams > 0 ? 100 / servingGrams : 1;
    const validServingAs100 =
      calServ !== undefined && pServ !== undefined && cServ !== undefined && fServ !== undefined
        ? validateBarcodeMacros({
            calories: calServ * servingFactor,
            proteinG: pServ * servingFactor,
            carbsG: cServ * servingFactor,
            fatG: fServ * servingFactor,
            fiberG: fibServ * servingFactor,
            ...(sugServ !== undefined ? { sugarG: sugServ * servingFactor } : {})
          })
        : null;

    let per100g = valid100;
    if (
      hasExplicitServingGrams &&
      servingGrams !== 100 &&
      calServ !== undefined &&
      cal100 !== undefined &&
      Math.abs(cal100 - calServ) <= 2 &&
      p100 === pServ &&
      validServingAs100
    ) {
      // Detect common OpenFoodFacts mistake where per-serving values were entered into _100g fields.
      per100g = validServingAs100;
    } else if (!per100g && validServingAs100 && (hasExplicitServingGrams || !cal100)) {
      per100g = validServingAs100;
    } else if (per100g && validServingAs100 && hasExplicitServingGrams) {
      const diff = Math.abs(per100g.calories - validServingAs100.calories);
      if (diff > Math.max(40, 0.3 * per100g.calories)) {
        return null;
      }
    }

    if (!per100g) return null;

    const servingLabel = (product.serving_size || '').trim().slice(0, 80) || `${servingGrams} g`;
    const brand = (product.brands || '').split(',')[0]?.trim().slice(0, 80) || undefined;
    const productQty = toFiniteNumber(product.product_quantity);
    const rawServingsPerPack =
      productQty !== undefined && productQty > 0 && servingGrams > 0
        ? Math.round((productQty / servingGrams) * 10) / 10
        : undefined;
    const servingsPerPack =
      rawServingsPerPack !== undefined && rawServingsPerPack >= 0.5 && rawServingsPerPack <= 100
        ? rawServingsPerPack
        : undefined;

    return {
      code: validatedCode,
      name,
      ...(brand ? { brand } : {}),
      servingLabel,
      servingGrams,
      ...(servingsPerPack !== undefined ? { servingsPerPack } : {}),
      per100g,
      source: 'OFF',
      updatedAt: new Date().toISOString()
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function buildBpomBarcodeProduct(code: string, label: BpomLabelInput): BarcodeProduct | null {
  const name = label.productName.trim().slice(0, 120);
  const servingLabel = label.servingLabel.trim().slice(0, 80);
  if (!name || !servingLabel) return null;
  if (!Number.isFinite(label.servingGrams) || label.servingGrams <= 0 || label.servingGrams > 2000) {
    return null;
  }
  if (
    !Number.isFinite(label.calories) ||
    !Number.isFinite(label.proteinG) ||
    !Number.isFinite(label.carbsG) ||
    !Number.isFinite(label.fatG) ||
    label.calories < 0 ||
    label.proteinG < 0 ||
    label.carbsG < 0 ||
    label.fatG < 0
  ) {
    return null;
  }

  const factor = 100 / label.servingGrams;
  const per100g = validateBarcodeMacros({
    calories: label.calories * factor,
    proteinG: label.proteinG * factor,
    carbsG: label.carbsG * factor,
    fatG: label.fatG * factor,
    fiberG: (label.fiberG ?? 0) * factor,
    ...(label.sugarG !== undefined ? { sugarG: label.sugarG * factor } : {})
  });
  if (!per100g) return null;

  const brand = label.brand?.trim().slice(0, 80) || undefined;
  const servingsPerPack =
    label.servingsPerPack !== undefined &&
    Number.isFinite(label.servingsPerPack) &&
    label.servingsPerPack > 0 &&
    label.servingsPerPack <= 100
      ? Math.round(label.servingsPerPack * 10) / 10
      : undefined;

  return {
    code,
    name,
    ...(brand ? { brand } : {}),
    servingLabel,
    servingGrams: Math.round(label.servingGrams * 10) / 10,
    ...(servingsPerPack !== undefined ? { servingsPerPack } : {}),
    per100g,
    source: 'BPOM-OCR',
    updatedAt: new Date().toISOString()
  };
}
