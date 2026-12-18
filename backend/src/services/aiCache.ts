import { createHash } from 'node:crypto';
import type { KalreRepository } from '../db/repository.js';
import type { AiFeature, Language } from '../types/domain.js';
import type { FoodEstimateResult } from './gemini.js';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const DEFAULT_MAX_ENTRIES = 500;
export const AI_CACHE_TTL_MS = 7 * 86_400_000;
const MAX_CACHEABLE_INPUT_LENGTH = 120;
export const AI_CACHE_PROMPT_VERSION = 'v2';

export function hashImageBase64(imageBase64: string): string {
  return createHash('sha256').update(imageBase64).digest('hex');
}

export function aiCacheDocKey(rawKey: string): string {
  return createHash('sha256').update(rawKey).digest('hex');
}

export function photoCacheKey(params: {
  imageBase64: string;
  language: Language;
  expectedKind?: string;
}): string {
  return `sha256:${hashImageBase64(params.imageBase64)}:${params.language}:${params.expectedKind ?? 'auto'}`;
}

export function normalizeDishCacheKey(params: {
  text: string;
  language: Language;
  forMealCheck: boolean;
}): string | null {
  const normalized = params.text.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized || normalized.length > MAX_CACHEABLE_INPUT_LENGTH) return null;
  // Avoid caching personal context or multi-sentence notes with dates/corrections.
  if (/[|<>]|\b(?:yesterday|kemarin|tadi|earlier)\b/i.test(normalized)) return null;
  return `${AI_CACHE_PROMPT_VERSION}:${params.language}:${params.forMealCheck ? 'mc' : 'log'}:${normalized}`;
}

export async function getAiCacheWithL2<T>(
  l1: { get(key: string, now?: number): T | null; set(key: string, value: T, now?: number): void } | undefined,
  repo: KalreRepository | undefined,
  rawKey: string,
  now = Date.now()
): Promise<T | null> {
  const local = l1?.get(rawKey, now);
  if (local) return local;
  if (!repo) return null;
  try {
    const docKey = aiCacheDocKey(rawKey);
    const entry = await repo.getAiCacheEntry(docKey);
    if (!entry) return null;
    if (entry.promptVersion !== AI_CACHE_PROMPT_VERSION) return null;
    if (Date.parse(entry.expireAt) <= now) return null;
    const value = entry.value as T;
    l1?.set(rawKey, value, now);
    return structuredClone(value);
  } catch {
    return null;
  }
}

export async function setAiCacheWithL2<T>(
  l1: { set(key: string, value: T, now?: number): void } | undefined,
  repo: KalreRepository | undefined,
  params: {
    rawKey: string;
    feature: AiFeature;
    language: Language;
    value: T;
    now?: number;
  }
): Promise<void> {
  const now = params.now ?? Date.now();
  l1?.set(params.rawKey, params.value, now);
  if (!repo) return;
  const docKey = aiCacheDocKey(params.rawKey);
  await repo.setAiCacheEntry({
    key: docKey,
    promptVersion: AI_CACHE_PROMPT_VERSION,
    feature: params.feature,
    language: params.language,
    value: structuredClone(params.value),
    createdAt: new Date(now).toISOString(),
    expireAt: new Date(now + AI_CACHE_TTL_MS).toISOString()
  }).catch(() => {});
}

export class FoodEstimateCache<T = FoodEstimateResult> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(options?: { maxEntries?: number; ttlMs?: number }) {
    this.maxEntries = options?.maxEntries ?? DEFAULT_MAX_ENTRIES;
    this.ttlMs = options?.ttlMs ?? AI_CACHE_TTL_MS;
  }

  get(key: string, now = Date.now()): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      return null;
    }
    // Refresh insertion order for simple LRU eviction.
    this.store.delete(key);
    this.store.set(key, entry);
    return structuredClone(entry.value);
  }

  set(key: string, value: T, now = Date.now()): void {
    if (this.store.has(key)) this.store.delete(key);
    while (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
    }
    this.store.set(key, {
      value: structuredClone(value),
      expiresAt: now + this.ttlMs
    });
  }

  clear(): void {
    this.store.clear();
  }
}
