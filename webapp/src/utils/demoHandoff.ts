import { maxRupiah } from '../../../backend/src/services/mealDecisions';

export type DemoPriority =
  | 'score'
  | 'value'
  | 'protein'
  | 'price'
  | 'low_sugar'
  | 'low_fat'
  | 'low_cal'
  | 'high_fiber';

export interface DemoHandoff {
  version: 1;
  createdAt: number;
  budgetIdr: number | null;
  minProteinG: number | null;
  maxSugarG?: number | null;
  maxFatG?: number | null;
  maxCalories?: number | null;
  priority: DemoPriority;
}

const HANDOFF_KEY = 'kalre_demo_handoff';
export const DEMO_HANDOFF_PARAM = 'demoComparison';
const HANDOFF_TTL_MS = 24 * 3600_000;
const ALLOWED_PRIORITIES = new Set<DemoPriority>([
  'score',
  'value',
  'protein',
  'price',
  'low_sugar',
  'low_fat',
  'low_cal',
  'high_fiber'
]);

export function demoHandoffRequested(search: string): boolean {
  return new URLSearchParams(search).get(DEMO_HANDOFF_PARAM) === '1';
}

export function demoHandoffWarning(lang: 'id' | 'en'): string {
  return lang === 'id'
    ? 'Batas dari contoh belum terbawa. Masukkan kembali batas harga dan gizimu di Bandingkan menu.'
    : 'Your sample limits did not carry over. Re-enter your price and nutrition limits in Compare meals.';
}

function isOptionalLimitValid(val: number | null | undefined, max: number): boolean {
  if (val === undefined || val === null) return true;
  return typeof val === 'number' && Number.isSafeInteger(val) && val >= 0 && val <= max;
}

function isValidHandoff(raw: unknown, now = Date.now()): raw is DemoHandoff {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<DemoHandoff>;
  if (candidate.version !== 1) return false;
  if (typeof candidate.createdAt !== 'number' || !Number.isFinite(candidate.createdAt)) return false;
  if (candidate.createdAt > now + 5_000 || now - candidate.createdAt > HANDOFF_TTL_MS) return false;
  if (!candidate.priority || !ALLOWED_PRIORITIES.has(candidate.priority)) return false;

  if (candidate.budgetIdr !== null) {
    if (
      typeof candidate.budgetIdr !== 'number' ||
      !Number.isSafeInteger(candidate.budgetIdr) ||
      candidate.budgetIdr < 0 ||
      candidate.budgetIdr > maxRupiah
    ) {
      return false;
    }
  }
  if (!isOptionalLimitValid(candidate.minProteinG, 200)) return false;
  if (!isOptionalLimitValid(candidate.maxSugarG, 300)) return false;
  if (!isOptionalLimitValid(candidate.maxFatG, 300)) return false;
  if (!isOptionalLimitValid(candidate.maxCalories, 5000)) return false;
  return true;
}

export function saveDemoHandoff(input: {
  budgetIdr: number | null;
  minProteinG: number | null;
  maxSugarG?: number | null;
  maxFatG?: number | null;
  maxCalories?: number | null;
  priority: DemoPriority;
}): boolean {
  const payload: DemoHandoff = {
    version: 1,
    createdAt: Date.now(),
    budgetIdr: input.budgetIdr,
    minProteinG: input.minProteinG,
    ...(input.maxSugarG !== undefined ? { maxSugarG: input.maxSugarG } : {}),
    ...(input.maxFatG !== undefined ? { maxFatG: input.maxFatG } : {}),
    ...(input.maxCalories !== undefined ? { maxCalories: input.maxCalories } : {}),
    priority: input.priority
  };
  if (!isValidHandoff(payload)) return false;
  try {
    window.localStorage.setItem(HANDOFF_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function readDemoHandoff(): DemoHandoff | null {
  try {
    const raw = window.localStorage.getItem(HANDOFF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isValidHandoff(parsed)) {
      window.localStorage.removeItem(HANDOFF_KEY);
      return null;
    }
    return parsed;
  } catch {
    try { window.localStorage.removeItem(HANDOFF_KEY); } catch { /* ignore */ }
    return null;
  }
}

export function clearDemoHandoff(): void {
  try {
    window.localStorage.removeItem(HANDOFF_KEY);
  } catch {
    // ignore
  }
}
