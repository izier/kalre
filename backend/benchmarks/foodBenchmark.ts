import fs from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { GoogleGenAI, type GenerateContentParameters } from '@google/genai';
import { loadLocalEnv } from '../src/config/env.js';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_PHOTO_MODEL,
  DEFAULT_GEMINI_PLAN_MODEL
} from '../src/config/models.js';
import { GeminiService, type FoodEstimateResult, type GeminiClientLike } from '../src/services/gemini.js';
import { foodCases, type FoodCase } from './foodCases.js';

loadLocalEnv();

type UsedTokens = { model: string; prompt: number; output: number } | { model: string };

// Standard API prices in USD per million tokens, reviewed 13 Dec 2026.
// https://aistudio.google.com/docs/pricing
const rates: Record<string, { prompt: number; output: number }> = {
  'gemini-4-hydrogen': { prompt: 1.50, output: 7.50 },
  'gemini-3.5-flash-lite': { prompt: .30, output: 2.50 }
};

const mode = process.argv.includes('--live') ? 'live' : 'offline';
const repeats = 3;
const apiKey = process.env.GEMINI_API_KEY;
if (mode === 'live' && !apiKey) throw new Error('Set GEMINI_API_KEY for the live benchmark.');

const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
const photoModel = process.env.GEMINI_PHOTO_MODEL || DEFAULT_GEMINI_PHOTO_MODEL;
const planModel = process.env.GEMINI_PLAN_MODEL || DEFAULT_GEMINI_PLAN_MODEL;
let modelUsage: UsedTokens[] = [];
const google = mode === 'live' ? new GoogleGenAI({ apiKey }) : undefined;
const client: GeminiClientLike = {
  models: { async generateContent(params) {
    if (!google) throw new Error('Offline benchmark unexpectedly attempted a model call');
    const marker: UsedTokens = { model: params.model };
    modelUsage.push(marker);
    const response = await google.models.generateContent(params as GenerateContentParameters);
    const usage = response.usageMetadata;
    if (typeof usage?.promptTokenCount === 'number' && typeof usage.candidatesTokenCount === 'number') {
      Object.assign(marker, { prompt: usage.promptTokenCount, output: usage.candidatesTokenCount + (usage.thoughtsTokenCount ?? 0) });
    }
    return response;
  } }
};
const gemini = new GeminiService({ model, photoModel, planModel, enableCache: false, client });

const normalize = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const weight = (portion: string) => {
  const value = /(?:^|\s|\()(\d+(?:[.,]\d+)?)\s*(?:g|gram|grams)(?=$|[^a-z])/i.exec(portion)?.[1];
  return value === undefined ? undefined : Number(value.replace(',', '.'));
};

async function inspect(fixture: FoodCase) {
  const language = fixture.language ?? 'id';
  if (!fixture.image) {
    const estimate = await gemini.estimateFoodFromText({ text: fixture.text!, language, forMealCheck: true });
    return { kind: 'meal' as const, estimate };
  }
  const imageBase64 = (await fs.readFile(new URL(`./fixtures/${fixture.image}`, import.meta.url))).toString('base64');
  return gemini.readMealCheckPhoto({ imageBase64, mimeType: 'image/png', language });
}

async function run(fixture: FoodCase, iteration: number) {
  modelUsage = [];
  const started = performance.now();
  let kind: string;
  let estimate: FoodEstimateResult | undefined;
  let labels: { name: string; grams?: number }[] = [];
  let error: string | undefined;
  try {
    const result = await inspect(fixture);
    kind = result.kind;
    if (result.kind === 'meal' && 'estimate' in result) {
      estimate = result.estimate;
      labels = estimate.items.map((item) => ({ name: item.name, grams: weight(item.portion) }));
    } else if (result.kind === 'menu' && 'options' in result) {
      labels = result.options.map((name) => ({ name }));
    }
  } catch (failure) {
    kind = 'error';
    // Keep associated HTTP status and error classification without emitting credentials or response bodies.
    error = failure instanceof Error ? failure.name : 'Unknown';
    const status = typeof failure === 'object' && failure && 'status' in failure ? failure.status : undefined;
    if (typeof status === 'number') error += ` HTTP ${status}`;
    if (typeof failure === 'object' && failure && 'issues' in failure && Array.isArray(failure.issues)) {
      const paths = failure.issues.map((issue: { code?: string; path?: string[] }) => `${issue.path?.join('.') || 'root'}:${issue.code}`);
      if (paths.length) error += ` (${paths.join(', ')})`;
    }
  }

  const available = [...labels];
  const missing: string[] = [];
  const gramErrors: number[] = [];
  let missingWeights = 0;
  for (const item of fixture.expectedItems ?? []) {
    const index = available.findIndex(({ name }) => item.labels.some((label) =>
      ` ${normalize(name)} `.includes(` ${normalize(label)} `)));
    const match = index < 0 ? undefined : available.splice(index, 1)[0];
    if (!match) missing.push(item.labels[0]);
    if (item.grams !== undefined) {
      if (match?.grams === undefined) missingWeights++;
      else gramErrors.push(Math.abs(item.grams - match.grams));
    }
  }
  const kcalError = estimate && fixture.kcal !== undefined ? Math.abs(estimate.totals.calories - fixture.kcal) : undefined;
  const proteinErrorG = estimate && fixture.proteinG !== undefined
    ? Math.abs(estimate.totals.proteinG - fixture.proteinG) : undefined;
  const strictMatch = Boolean(fixture.exact || fixture.catalog);
  const validEvidence = (item: { evidence?: { kind?: string } }) =>
    fixture.catalog ? (item.evidence?.kind === 'catalog' || item.evidence?.kind === 'reference') : item.evidence?.kind === 'reference';
  const passed = kind === fixture.expectedKind && missing.length === 0 &&
    (!fixture.clarify || Boolean(estimate?.clarification)) && (!strictMatch ||
      (kcalError === 0 && (proteinErrorG ?? Infinity) < 0.000001 && missingWeights === 0 &&
        gramErrors.every((error) => error < 0.000001) && !available.length && modelUsage.length === 0 &&
        estimate?.items.every(validEvidence)));
  const costs = modelUsage.map((usage) => {
    const rate = rates[usage.model];
    return rate && 'prompt' in usage ? (usage.prompt * rate.prompt + usage.output * rate.output) / 1e6 : null;
  });
  return {
    id: fixture.id, group: fixture.group, iteration, kind, passed, labels, error, missing, missingWeights, gramErrors,
    kcalError, proteinErrorG, kcal: estimate?.totals.calories, proteinG: estimate?.totals.proteinG,
    clarification: Boolean(estimate?.clarification), ms: Math.round((performance.now() - started) * 10) / 10,
    modelUsage, estimatedUsd: costs.some((cost) => cost === null) ? null : costs.reduce<number>((sum, value) => sum + (value ?? 0), 0)
  };
}

function percentiles(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return { n: values.length, median, p90: sorted[Math.ceil(sorted.length * .9) - 1] };
}

const selectedCase = process.argv.find((arg) => arg.startsWith('--case='))?.slice('--case='.length);
const fixtures = foodCases.filter((fixture) => (mode === 'live' || fixture.exact || fixture.catalog) && (!selectedCase || fixture.id === selectedCase));
if (!fixtures.length) throw new Error('No cases match the benchmark selection.');
const observations: Awaited<ReturnType<typeof run>>[] = [];
for (const fixture of fixtures) {
  for (let iteration = 1; iteration <= repeats; iteration++) observations.push(await run(fixture, iteration));
}

const groups = [...new Set(fixtures.map((fixture) => fixture.group))].map((group) => {
  const attempts = observations.filter((result) => result.group === group);
  const sampleIds = [...new Set(attempts.map((result) => result.id))];
  const spans = sampleIds.flatMap((id) => {
    const matched = attempts.filter((attempt) => attempt.id === id);
    const calories = matched.flatMap((attempt) => attempt.kcal !== undefined ? [attempt.kcal] : []);
    return calories.length === repeats ? [Math.max(...calories) - Math.min(...calories)] : [];
  });
  return {
    group, cases: sampleIds.length, attempts: attempts.length, passed: attempts.filter((attempt) => attempt.passed).length,
    errors: attempts.filter((attempt) => attempt.kind === 'error').length,
    omissions: attempts.reduce((sum, attempt) => sum + attempt.missing.length, 0),
    missingWeights: attempts.reduce((sum, attempt) => sum + attempt.missingWeights, 0),
    kcalError: percentiles(attempts.flatMap(({ kcalError }) => kcalError === undefined ? [] : [kcalError])),
    proteinErrorG: percentiles(attempts.flatMap(({ proteinErrorG }) => proteinErrorG === undefined ? [] : [proteinErrorG])),
    gramsError: percentiles(attempts.flatMap((attempt) => attempt.gramErrors)),
    repeatedKcalRange: percentiles(spans), latencyMs: percentiles(attempts.map((attempt) => attempt.ms)),
    attemptsWithUnpricedUsage: attempts.filter((attempt) => attempt.estimatedUsd === null).length,
    estimatedUsdKnown: attempts.reduce((sum, attempt) => sum + (attempt.estimatedUsd ?? 0), 0)
  };
});

const report = { mode, repeats, model, photoModel, groups, observations };
const reportPath = process.argv.find((arg) => arg.startsWith('--out='))?.slice('--out='.length);
if (reportPath) await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ mode, groups, failures: observations.filter((attempt) => !attempt.passed).map(({ id, iteration, kind, error }) =>
  ({ id, iteration, kind, error })) }, null, 2));
if (observations.some((attempt) => !attempt.passed && (fixtures.find((fixture) => fixture.id === attempt.id)?.exact || fixtures.find((fixture) => fixture.id === attempt.id)?.catalog))) process.exitCode = 1;
