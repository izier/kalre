import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { foodBudgetStatus } from '../src/services/foodBudget.js';
import { GeminiService } from '../src/services/gemini.js';
import { parseMinProteinInput, parseRupiah, rankChoices, buildComparisonCopy, comparisonMealChoice } from '../src/services/mealDecisions.js';
import { getLocalDateKey, shiftDateKey } from '../src/services/nutrition.js';
import type { FoodLog, MealPlanItem, UserProfile } from '../src/types/domain.js';

const totals = { calories: 500, proteinG: 30, carbsG: 60, fatG: 15, fiberG: 4 };
const rice = (mealType: MealPlanItem['mealType']): MealPlanItem => ({ mealType, title: `Old ${mealType}`, description: 'Rice and chicken', ...totals });
async function setup() {
  const repo = new MemoryRepository();
  const gemini = new GeminiService({});
  const apiFor = (devUserId: string) => request(createApiApp({ repo, gemini, botToken: '123:fixture', devUserId, nodeEnv: 'test' }));
  const api = apiFor('42');
  await api.get('/api/dashboard').expect(200);
  const user = (await repo.getUser('42'))!;
  const today = getLocalDateKey(new Date(), user.timezone);
  const food = (patch: Partial<FoodLog> = {}) => repo.createFoodLog('42', { telegramId: '42', dateKey: today,
    loggedAt: new Date().toISOString(), source: 'text', status: 'confirmed', mealType: 'lunch', multiplier: 1,
    rawInput: 'Actual lunch', items: [{ name: 'Actual meal', portion: '1 serving', ...totals }], totals, ...patch });
  const plan = await repo.saveMealPlan('42', { period: 'weekly', startDateKey: today, checked: true, planningMethod: 'gemini-checked',
    createdAt: new Date().toISOString(), dietaryPreferencesSnapshot: user.dietaryPreferences ?? '', days: [
      { dayLabel: 'Today', totalCalories: 2000, meals: ['breakfast', 'lunch', 'dinner', 'snack'].map((slot) => rice(slot as MealPlanItem['mealType'])) },
      { dayLabel: 'Tomorrow', totalCalories: 1500, meals: [rice('breakfast'), rice('lunch'), rice('dinner')] }
    ], summaryNote: '' });
  return { api, apiFor, repo, user, today, food, gemini, plan, selection: { planId: plan.id, dayIndex: 0, revision: 0 } };
}

describe('v1.3 meal decisions', () => {
  it('parses explicitly listed rupiah amounts without treating ranges or missing amounts as zero', () => {
    expect(['Rp 25.000', 'Rp25,000', '25000', '25k', '25,05 ribu', '0'].map(parseRupiah))
      .toEqual([25000, 25000, 25000, 25000, 25050, 0]);
    expect(['', 'Rp 25.000–35.000', '25.000 + 1.000', '25.00', '$12', '-2500', 'Rp25.000–'].map(parseRupiah))
      .toEqual(Array(7).fill(null));
  });

  it('ranks deterministically and excludes known overspend, missing prices with limits, and sold-out choices', () => {
    const choices = [
      { label: 'Chicken', priceIdr: 25000, available: true, calories: 520, proteinG: 34, components: ['chicken', 'rice'] },
      { label: 'Soto', priceIdr: 23000, available: true, calories: 460, proteinG: 26, components: ['rice'] },
      { label: 'Rendang', priceIdr: 32000, available: true, calories: 560, proteinG: 90, components: [] },
      { label: 'Bakso', priceIdr: null, available: true, calories: 600, proteinG: 80, components: [] },
      { label: 'Sold out', priceIdr: 9000, available: false, calories: 530, proteinG: 99, components: [] }
    ];
    expect(rankChoices(choices, 'protein', 30000, null, '').ranked).toEqual([0, 1]);
    expect(rankChoices(choices, 'price', 30000, null, '').recommended).toBe(1);
    expect(rankChoices(choices, 'value', 30000, null, '').recommended).toBe(0);
    expect(rankChoices(choices, 'target', 30000, null, '').recommended).toBeNull();
    expect(rankChoices(choices, 'target', 30000, 455, '').recommended).toBe(1);
    expect(rankChoices(choices, 'ingredients', 30000, null, 'chicken').recommended).toBe(0);
    expect(rankChoices(choices, 'ingredients', 30000, null, 'tofu').recommended).toBeNull();
  });

  it('enforces minimum protein filter, reports shortfall, and flags close calls', () => {
    const lunchChoices = [
      { label: 'Option A', priceIdr: 20000, available: true, calories: 500, proteinG: 20, components: [] },
      { label: 'Option B', priceIdr: 29000, available: true, calories: 620, proteinG: 27, components: [] },
      { label: 'Option C', priceIdr: 35000, available: true, calories: 710, proteinG: 39, components: [] }
    ];
    // Without minProtein, A wins on protein/Rp under Rp30k; with minProtein=25g, B wins!
    expect(rankChoices(lunchChoices, 'value', 30000, null, '').recommended).toBe(0);
    const withMin = rankChoices(lunchChoices, 'value', 30000, null, '', null, 25);
    expect(withMin.recommended).toBe(1);
    expect(withMin.rows[0].eligibility).toBe('below-protein');
    expect(withMin.rows[2].eligibility).toBe('over-budget');

    // When minProtein=35g under Rp30k, nothing qualifies and shortfall is 8g (35 - 27)
    const impossible = rankChoices(lunchChoices, 'value', 30000, null, '', null, 35);
    expect(impossible.recommended).toBeNull();
    expect(impossible.proteinShortfallG).toBe(8);

    // Close call flagged when top 2 protein counts are within 3g
    const close = rankChoices([
      { label: 'Ayam bakar', priceIdr: 28000, available: true, calories: 520, proteinG: 36, components: [] },
      { label: 'Ikan bakar', priceIdr: 29000, available: true, calories: 510, proteinG: 34, components: [] }
    ], 'protein', 30000, null, '');
    expect(close.recommended).toBe(0);
    expect(close.closeCall).toBe(true);
  });

  it('uses the exact Warteg protein minimum when price is the ranking priority', () => {
    const choices = [
      { label: 'Grilled chicken', priceIdr: 28000, available: true, calories: 520, proteinG: 37, components: [] },
      { label: 'Telur and tongkol', priceIdr: 23000, available: true, calories: 610, proteinG: 26, components: [] },
      { label: 'Lele', priceIdr: 18000, available: true, calories: 660, proteinG: 23, components: [] }
    ];
    expect(parseMinProteinInput('')).toEqual({ valid: true, value: null });
    expect(parseMinProteinInput('0')).toEqual({ valid: true, value: 0 });
    expect(parseMinProteinInput('201').valid).toBe(false);
    expect([null, 0, 24, 25, 26, 200].map((min) =>
      rankChoices(choices, 'price', 27000, null, '', null, min).recommended)).toEqual([2, 2, 1, 1, 1, null]);
    const result = rankChoices(choices, 'price', 27000, null, '', null, 25);
    expect(result.rows[2].eligibility).toBe('below-protein');
    expect(buildComparisonCopy({ result, priority: 'price', lang: 'en', ceiling: 27000, minProteinG: 25 }).spoken)
      .toContain('The protein minimum is 25 grams');
  });

  it('handles zero and missing sugar or fat independently of the ranking priority', () => {
    const base = { label: 'Meal', priceIdr: 9000, calories: 200, proteinG: 20, available: true, components: [] };
    const choices = [base, { ...base, sugarG: 0, fatG: 0 }, { ...base, sugarG: 0.2, fatG: 0.1, servings: 2 }];
    expect(rankChoices(choices, 'price', null, null, '').recommended).toBe(2);
    for (const priority of ['score', 'price', 'low_sugar', 'low_fat'] as const) {
      const ranked = rankChoices(choices, priority, 18000, null, '', null, null, { maxSugarG: 0, maxFatG: 0 });
      expect(ranked.recommended).toBe(1);
      expect(ranked.rows[0].missingNutrients).toEqual(['sugar', 'fat']);
      expect(ranked.rows[2].breaches).toEqual(['above-sugar', 'above-fat']);
    }
    expect(rankChoices([base], 'low_sugar', null, null, '').rows[0].eligibility).toBe('sugar-unknown');
    expect(rankChoices([base], 'low_fat', null, null, '').rows[0].eligibility).toBe('fat-unknown');
    expect(rankChoices([base], 'score', 18000, null, '', null, null, { maxFatG: 0 }).rows[0].eligibility).toBe('fat-unknown');
    const below = rankChoices([choices[2]], 'low_sugar', 18000, null, '', null, null, { maxSugarG: 0 });
    expect(below.withinBudgetBest?.gapValue).toBe(0.1);
  });

  it('keeps a partial nutrition total out of eligibility and avoids misleading adjustments', () => {
    const item = { name: 'Rice', carbsG: 20, fatG: 0, sugarG: 0 };
    const base = { label: 'Mixed meal', available: true, priceIdr: 17000 };
    const estimate = { calories: 200, proteinG: 25, sugarG: 0,
      items: [item, { ...item, name: 'Sauce', sugarG: undefined }] };
    const partial = comparisonMealChoice(base, estimate);
    expect(partial.sugarG).toBeNull();
    expect(comparisonMealChoice(base, { ...estimate, items: [item, item] }).sugarG).toBe(0);
    const rows = [partial, { ...partial, priceIdr: 22000, label: 'Over budget' }];
    const result = rankChoices(rows, 'score', 18000, null, '', null, null, { maxSugarG: 0 });
    expect(result.rows.map((row) => row.eligibility)).toEqual(['sugar-unknown', 'over-budget']);
    expect(result.recommended).toBeNull();
    expect(result.aboveBudgetClosest).toBeNull();
    expect(result.withinBudgetBest).toBeNull();
    const copy = buildComparisonCopy({ result, priority: 'score', lang: 'en', ceiling: 18000, minProteinG: null, maxSugarG: 0 });
    expect(copy.spoken).toContain('0 choices can be confirmed');
    expect(copy.summary).toContain('2 choices are missing sugar data');
    expect(copy.summary).not.toContain('grams over');
  });

  it('keeps unknown sugar separate from zero in catalogue comparisons and retries', async () => {
    const { api, gemini, repo, today } = await setup();
    const ai = vi.spyOn(gemini, 'estimateFoodFromText');
    await api.put('/api/food-budget').send({ meal: 20000, day: 18000, week: null, month: null }).expect(200);
    const payload = { requestId: 'unknown-sugar', maxSugarG: 0, priority: 'score', choices: [
      { label: '100 g rendang sapi', priceIdr: 17000, available: true },
      { label: '150 g nasi putih', priceIdr: 9000, available: true }
    ] };
    for (const priority of ['score', 'low_sugar']) {
      const { body } = await api.post('/api/meal-comparison').send({ ...payload, priority }).expect(200);
      expect(body.rankedWith).toMatchObject({ maxSugarG: 0, ceilingIdr: 18000 });
      expect(body.choices.every((row: { estimate: { sugarG?: number } }) => row.estimate && row.estimate.sugarG === undefined)).toBe(true);
      expect(body.coachSummary).toMatch(/0 pilihan.*2 pilihan/);
    }
    expect(await repo.listFoodLogsByDateRange('42', today, today)).toEqual([]);
    expect(ai).toHaveBeenCalledTimes(2);
  });

  it('separates shipment charges and the receipt total from item prices', async () => {
    const gemini = new GeminiService({ client: { models: { generateContent: async () => ({ text: JSON.stringify({
      kind: 'menu', legibility: 'readable', documentType: 'receipt', visibleLines: ['Paket ayam', 'Soto', 'Rendang'],
      listings: [{ name: 'Paket ayam', priceText: 'Rp25.000', details: 'Nasi dan ayam' },
        { name: 'Soto', priceText: 'Rp20.000/25.000' }, { name: 'Rendang', soldOut: true }],
      order: { delivery: 'Rp5.000', discount: '-Rp3.000', total: 'Rp27.000' }
    }) }) } } });
    const result = await gemini.readMealCheckPhoto({ imageBase64: 'fixture', mimeType: 'image/png', language: 'id' });
    expect(result).toMatchObject({ kind: 'menu', scan: { type: 'receipt', deliveryIdr: 5000, discountIdr: 3000, totalIdr: 27000,
      items: [{ name: 'Paket ayam', priceIdr: 25000, details: 'Nasi dan ayam' }, { priceIdr: null }, { availability: 'sold-out' }] } });
    expect(result.kind === 'menu' && result.scan?.feesIdr).toBeUndefined();
  });

  it('keeps readable receipt totals when no food name can be transcribed', async () => {
    const gemini = new GeminiService({ client: { models: { generateContent: async () => ({ text: JSON.stringify({
      kind: 'menu', legibility: 'readable', documentType: 'receipt', order: { total: 'Rp29.000' },
      food: { items: [{ name: 'An inferred meal' }] }
    }) }) } } });
    const result = await gemini.readMealCheckPhoto({ imageBase64: 'fixture', mimeType: 'image/png', language: 'id' });
    expect(result).toMatchObject({ kind: 'menu', options: [], scan: { type: 'receipt', items: [], totalIdr: 29000 } });
  });

  it('counts only confirmed amounts in the account’s date periods, including a week spanning months', async () => {
    const { repo, user, food } = await setup();
    for (const [dateKey, paidIdr] of [['2026-01-25', 100], ['2026-01-31', 200], ['2026-02-01', 300], ['2026-02-02', 400]] as const) {
      await food({ dateKey, paidIdr });
    }
    await food({ dateKey: '2026-02-01', paidIdr: 900, status: 'pending' });
    await food({ dateKey: '2026-02-01' });
    expect(await foodBudgetStatus(repo, { ...user, foodBudget: { meal: 500, day: 700, week: 850, month: 500 } }, '2026-02-01'))
      .toMatchObject({ recorded: { day: 300, week: 500, month: 300 }, ceiling: 200 });
  });

  it('leaves comparison alternatives pending, deduplicates the chosen amount and clears it on edit or delete', async () => {
    const { api, apiFor, today, repo } = await setup();
    await api.put('/api/food-budget').send({ meal: null, day: 40000, week: null, month: null }).expect(200);
    const result = (await api.post('/api/meal-comparison').send({ requestId: 'comparison-1', choices: [
      { label: '100 g rendang sapi', priceIdr: 22000, available: true },
      { label: '200 g gado-gado', priceIdr: null, available: true },
      { label: '100 g mi bakso', priceIdr: 35000, available: false }
    ] }).expect(200)).body;
    expect(result.targetKcal).toBeNull();
    expect(result.choices[0].estimate.calories).toBe(193);
    expect(result.choices[1].priceIdr).toBeNull();
    expect(result.choices[2].estimate).toBeNull();
    expect(await repo.listFoodLogsByDateRange('42', today, today)).toEqual([]);
    const logId = result.choices[0].estimate.id;
    await apiFor('43').post(`/api/meal-check/${logId}/log`).send({ portion: 1, paidIdr: 22000 }).expect(404);
    const first = await api.post(`/api/meal-check/${logId}/log`).send({ portion: 1, paidIdr: 27000 }).expect(200);
    const replay = await api.post(`/api/meal-check/${logId}/log`).send({ portion: .5, paidIdr: 1000 }).expect(200);
    expect(replay.body).toEqual(first.body);
    expect((await api.get('/api/food-budget').expect(200)).body).toMatchObject({ recorded: { day: 27000 }, ceiling: 13000 });
    await api.patch(`/api/logs/${logId}/paid`).send({ paidIdr: null }).expect(200);
    expect((await api.get('/api/food-budget').expect(200)).body.recorded.day).toBe(0);
    await api.patch(`/api/logs/${logId}/paid`).send({ paidIdr: 27000 }).expect(200);
    await api.delete(`/api/logs/${logId}`).expect(200);
    expect((await api.get('/api/food-budget').expect(200)).body.recorded.day).toBe(0);
  });

  it('requires grounded ingredients and respects pantry, leftover, substitution and time constraints', async () => {
    const { user } = await setup();
    const response = vi.fn().mockResolvedValue({ text: JSON.stringify({ meals: [{
      mealType: 'dinner', minutes: 9, ingredients: [{ id: 169757, grams: 200 }, { id: 171477, grams: 120 }]
    }] }) });
    const gemini = new GeminiService({ client: { models: { generateContent: response } } });
    const input = { slots: [{ mealType: 'dinner' as const, calories: 500 }], fixed: [],
      pantry: 'dada ayam panggang tanpa kulit', leftovers: 'nasi putih', pantryOnly: true, substituteAway: '', maxMinutes: 10 };
    expect(await gemini.adaptMealPlan(user, input)).toMatchObject([{ mealType: 'dinner', prepMinutes: 9, calories: 458 }]);
    await expect(gemini.adaptMealPlan(user, { ...input, substituteAway: 'nasi putih' })).rejects.toThrow();
    await expect(gemini.adaptMealPlan(user, { ...input, maxMinutes: 5 })).rejects.toThrow();
    const restricted: UserProfile = { ...user, dietaryPreferences: 'vegetarian' };
    await expect(gemini.adaptMealPlan(restricted, input)).rejects.toThrow();
  });
});

describe('v1.3 adaptive meal plans', () => {
  it('previews an exact set of slots, checks prices, preserves revisions, and undoes the change', async () => {
    const { api, apiFor, today, repo, user, gemini, plan, selection, food } = await setup();
    const generate = vi.spyOn(gemini, 'adaptMealPlan').mockResolvedValue([{ ...rice('dinner'), title: 'New dinner', calories: 440, prepMinutes: 10 }]);
    await api.post('/api/logs').send({ planned: { ...selection, itemIndex: 0 } }).expect(201);
    await food();
    await api.put('/api/food-budget').send({ day: 30000, meal: 28000, week: null, month: null }).expect(200);
    await api.post('/api/meal-plan/adapt/preview').send({ selection, itemIndexes: [1] }).expect(409);
    const preview = (await api.post('/api/meal-plan/adapt/preview').send({
      selection, itemIndexes: [2], pantry: 'rice', maxMinutes: 10
    }).expect(200)).body;
    expect(preview).toMatchObject({ recordedCalories: 1000, basedOnPartialDiary: true, meals: [{ itemIndex: 2, meal: { title: 'New dinner' } }] });
    expect(generate.mock.calls[0][1].slots).toEqual([{ mealType: 'dinner', calories: 500 }]);
    expect((await repo.getLatestMealPlan('42'))?.days[0].meals[2]).toEqual(plan.days[0].meals[2]);
    await apiFor('43').post('/api/meal-plan/adapt/apply').send({ token: preview.token, prices: [24000] }).expect(409);
    await api.post('/api/meal-plan/adapt/apply').send({ token: preview.token + 'x', prices: [24000] }).expect(409);
    await api.post('/api/meal-plan/adapt/apply').send({ token: preview.token, prices: [null] }).expect(422);
    await api.post('/api/meal-plan/adapt/apply').send({ token: preview.token, prices: [29000] }).expect(422);
    await api.post('/api/meal-plan/adapt/apply').send({ token: preview.token, prices: [24000] }).expect(200);
    const updated = (await repo.getLatestMealPlan('42'))!;
    expect(updated.days[0].meals[0]).toMatchObject({ title: 'Old breakfast', revision: 0 });
    expect(updated.days[0].meals[2]).toMatchObject({ title: 'New dinner', revision: 1, quotedPriceIdr: 24000 });
    expect(updated.days[1]).toEqual(plan.days[1]);
    expect((await repo.getUser('42'))?.targets).toEqual(user.targets);
    expect((await repo.listFoodLogsByDateRange('42', today, today))).toHaveLength(2);
    await api.post('/api/logs').send({ planned: { ...selection, itemIndex: 2 } }).expect(409);
    await api.post('/api/meal-plan/adapt/undo').send({ ...selection, revision: 1 }).expect(200);
    expect((await repo.getLatestMealPlan('42'))?.days[0].meals[2]).toMatchObject({ title: 'Old dinner', revision: 2 });
  });

  it('rejects an open proposal if the meal becomes completed before approval', async () => {
    const { api, gemini, selection, food } = await setup();
    vi.spyOn(gemini, 'adaptMealPlan').mockResolvedValue([rice('dinner')]);
    const preview = (await api.post('/api/meal-plan/adapt/preview').send({ selection, itemIndexes: [2] }).expect(200)).body;
    await food({ mealType: 'dinner' });
    await api.post('/api/meal-plan/adapt/apply').send({ token: preview.token, prices: [null] }).expect(409);
    const otherDay = { ...selection, dayIndex: 1 };
    await api.post('/api/meal-plan/adapt/preview').send({ selection: otherDay, itemIndexes: [1] }).expect(409);
  });

  it('extracts multi-variant restaurant menus with context and compares them in one context-aware batch', async () => {
    const { api, gemini } = await setup();
    const scanGemini = new GeminiService({
      client: {
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              kind: 'menu',
              legibility: 'readable',
              documentType: 'menu',
              restaurantContext: 'Crispy/Batter fried chicken. Paket includes Rice, Chicken, Crispy Veggie, Egg, Free Ice Tea.',
              visibleLines: ['OG Chicken (A La Carte)', 'Caramelized Honey (A La Carte)'],
              listings: [
                { name: 'OG Chicken (A La Carte)', priceText: 'Rp 19.000', details: 'Crispy fried chicken with crispy veggie', category: 'A La Carte' },
                { name: 'Caramelized Honey (A La Carte)', priceText: 'Rp 23.000', details: 'Crispy fried chicken glazed with caramelized honey, crispy veggie', category: 'A La Carte' }
              ]
            })
          })
        }
      }
    });
    const scanned = await scanGemini.readMealCheckPhoto({ imageBase64: 'fixture', mimeType: 'image/jpeg', language: 'id' });
    expect(scanned).toMatchObject({
      kind: 'menu',
      scan: {
        restaurantContext: expect.stringContaining('Paket includes Rice'),
        items: [
          { name: 'OG Chicken (A La Carte)', priceIdr: 19000, category: 'A La Carte' },
          { name: 'Caramelized Honey (A La Carte)', priceIdr: 23000, category: 'A La Carte' }
        ]
      }
    });

    const batchSpy = vi.spyOn(gemini, 'compareMenuChoices').mockResolvedValue({
      coachSummary: 'OG Chicken paling hemat kalori dan paling ramah di kantong.',
      reasons: ['Protein tinggi tanpa saus manis tambahan.', 'Lebih manis karena lapisan madu karamel.'],
      estimates: [
        { items: [{ name: 'Ayam goreng crispy OG', portion: '1 potong (140g)', calories: 380, proteinG: 28, carbsG: 18, fatG: 21, fiberG: 1 }], totals: { calories: 380, proteinG: 28, carbsG: 18, fatG: 21, fiberG: 1 }, aiNote: '' },
        { items: [{ name: 'Ayam goreng crispy saus madu karamel', portion: '1 potong (150g)', calories: 455, proteinG: 26, carbsG: 36, fatG: 22, fiberG: 1 }], totals: { calories: 455, proteinG: 26, carbsG: 36, fatG: 22, fiberG: 1 }, aiNote: '' }
      ]
    });

    const compared = (await api.post('/api/meal-comparison').send({
      requestId: 'menu-compare-1',
      menuContext: 'Crispy fried chicken menu',
      priority: 'value',
      choices: [
        { label: 'OG Chicken (A La Carte)', details: 'Crispy fried chicken', priceIdr: 19000, available: true },
        { label: 'Caramelized Honey (A La Carte)', details: 'Crispy fried chicken with honey glaze', priceIdr: 23000, available: true }
      ]
    }).expect(200)).body;

    expect(batchSpy).toHaveBeenCalledTimes(1);
    expect(compared.coachSummary).toContain('OG Chicken');
    expect(compared.mealTargetKcal).toBeGreaterThan(300);
    expect(compared.choices[1].estimate.calories).toBe(455);
    expect(compared.choices[1].reason).toContain('madu');

    // When priority picks Caramelized Honey instead, server generates deterministic summary matching Caramelized Honey (ignoring conflicting AI summary)
    const conflicting = (await api.post('/api/meal-comparison').send({
      requestId: 'menu-compare-2',
      menuContext: 'Crispy fried chicken menu',
      priority: 'target',
      choices: [
        { label: 'OG Chicken (A La Carte)', details: 'Crispy fried chicken', priceIdr: 19000, available: true },
        { label: 'Caramelized Honey (A La Carte)', details: 'Crispy fried chicken with honey glaze', priceIdr: 23000, available: true }
      ]
    }).expect(200)).body;
    expect(conflicting.coachSummary).toContain('Caramelized Honey');
  });

  it('handles shared prefixes, index 0 winner, partial batch with cached winner, no winner, and suppresses contradictory dish reasons', async () => {
    const { api, gemini, repo, today } = await setup();
    // Pre-seed cached row at index 2 (compare-partial-batch-2) with highest protein (45g)
    await repo.createFoodLog('42', {
      telegramId: '42',
      dateKey: today,
      loggedAt: new Date().toISOString(),
      source: 'text',
      status: 'pending',
      mealCheck: true,
      mealType: 'lunch',
      multiplier: 1,
      rawInput: 'Paket Ayam Bakar Dada',
      items: [{ name: 'Dada ayam bakar', portion: '1 porsi', calories: 510, proteinG: 45, carbsG: 48, fatG: 14, fiberG: 3 }],
      totals: { calories: 510, proteinG: 45, carbsG: 48, fatG: 14, fiberG: 3 }
    }, 'compare-partial-batch-2');

    vi.spyOn(gemini, 'compareMenuChoices').mockResolvedValue({
      coachSummary: 'Paket Ayam Crispy adalah yang terbaik!',
      reasons: ['Ini pilihan terbaik dan paling hemat.', 'Potongan paha lebih berlemak.'],
      recommendedIndex: 0,
      estimates: [
        { items: [{ name: 'Paket Ayam Crispy', portion: '1 porsi', calories: 720, proteinG: 24, carbsG: 80, fatG: 32, fiberG: 2 }], totals: { calories: 720, proteinG: 24, carbsG: 80, fatG: 32, fiberG: 2 }, aiNote: '' },
        { items: [{ name: 'Paket Ayam Kremes', portion: '1 porsi', calories: 640, proteinG: 30, carbsG: 65, fatG: 24, fiberG: 2 }], totals: { calories: 640, proteinG: 30, carbsG: 65, fatG: 24, fiberG: 2 }, aiNote: '' }
      ]
    });

    // Partial batch: 0 sold-out, 1 uncached, 2 cached winner, 3 uncached — with shared "Paket Ayam..." prefix
    const partial = (await api.post('/api/meal-comparison').send({
      requestId: 'partial-batch',
      menuContext: 'Paket Ayam Spesial',
      priority: 'protein',
      ceilingIdr: 35000,
      minProteinG: 25,
      choices: [
        { label: 'Paket Ayam Geprek (Habis)', details: 'Sambal bawang', priceIdr: 25000, available: false },
        { label: 'Paket Ayam Crispy', details: 'Paha crispy', priceIdr: 28000, available: true },
        { label: 'Paket Ayam Bakar Dada', details: 'Dada bakar', priceIdr: 32000, available: true },
        { label: 'Paket Ayam Kremes', details: 'Paha kremes', priceIdr: 30000, available: true }
      ]
    }).expect(200)).body;

    // Cached index 2 wins decisively and coachSummary matches Paket Ayam Bakar Dada (not stale AI prose)
    expect(partial.coachSummary).toContain('Paket Ayam Bakar Dada');
    // Contradictory comparative claim in index 1 reason ("pilihan terbaik dan paling hemat") is suppressed, neutral index 3 reason kept
    expect(partial.choices[1].reason).toBeUndefined();
    expect(partial.choices[3].reason).toContain('lemak');

    // Winner at index 0 with price change reversal test & no-winner shortfall test
    const noWinner = (await api.post('/api/meal-comparison').send({
      requestId: 'partial-batch',
      menuContext: 'Paket Ayam Spesial',
      priority: 'price',
      ceilingIdr: 26000,
      minProteinG: 35,
      choices: [
        { label: 'Paket Ayam Geprek (Habis)', details: 'Sambal bawang', priceIdr: 25000, available: false },
        { label: 'Paket Ayam Crispy', details: 'Paha crispy', priceIdr: 28000, available: true },
        { label: 'Paket Ayam Bakar Dada', details: 'Dada bakar', priceIdr: 32000, available: true },
        { label: 'Paket Ayam Kremes', details: 'Paha kremes', priceIdr: 30000, available: true }
      ]
    }).expect(200)).body;
    expect(noWinner.coachSummary).toContain('Rp26.000');
    expect(noWinner.coachSummary).toContain('35 g protein');
    expect(noWinner.coachSummary).toContain('Paket Ayam Bakar Dada');
  });

  it('rejects duplicate or out-of-range choiceIndex in Gemini comparison output', async () => {
    const gemini = new GeminiService({
      client: {
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              choices: [
                { choiceIndex: 0, reason: 'A', items: [{ name: 'A', portion: '1', proteinG: 20, carbsG: 30, fatG: 10 }] },
                { choiceIndex: 0, reason: 'B', items: [{ name: 'B', portion: '1', proteinG: 20, carbsG: 30, fatG: 10 }] }
              ]
            })
          })
        }
      }
    });
    await expect(gemini.compareMenuChoices({
      choices: [
        { label: 'Dish A', priceIdr: 20000 },
        { label: 'Dish B', priceIdr: 25000 }
      ],
      language: 'id'
    })).rejects.toThrow('Duplicate choiceIndex');
  });

  it('masks raw Gemini JSON API errors so they never leak to the UI', async () => {
    const { api, gemini } = await setup();
    vi.spyOn(gemini, 'generateMealPlan').mockRejectedValue(
      new Error('{"error":{"code":400,"message":"Manually set deadline 5s is too short. Minimum allowed deadline is 10s.","status":"INVALID_ARGUMENT"}}')
    );
    const res = await api.post('/api/meal-plan').send({ period: 'weekly' }).expect(500);
    expect(res.body.error).not.toContain('INVALID_ARGUMENT');
    expect(res.body.error).not.toContain('{');
  });

  it('ranks across sugar, fat, calories, fiber, meal score, and price per portion with contextual limits', async () => {
    const items = [
      {
        label: 'Ayam Crispy + Es Teh Manis',
        priceIdr: 29000,
        servings: 1,
        available: true,
        calories: 790,
        proteinG: 24,
        carbsG: 86,
        fatG: 36,
        fiberG: 2,
        sugarG: 28,
        components: []
      },
      {
        label: 'Paket Ayam Panggang Berdua',
        priceIdr: 50000,
        servings: 2,
        available: true,
        calories: 1040,
        proteinG: 76,
        carbsG: 100,
        fatG: 30,
        fiberG: 10,
        sugarG: 8,
        components: []
      },
      {
        label: 'Salad Ayam Rebus',
        priceIdr: 34000,
        servings: 1,
        available: true,
        calories: 380,
        proteinG: 30,
        carbsG: 24,
        fatG: 10,
        fiberG: 8,
        sugarG: 3,
        components: []
      }
    ];

    // Price per portion under Rp30.000 limit: Paket Ayam Panggang Berdua = Rp25.000/porsi beats Ayam Crispy (Rp29.000) & excludes Salad (Rp34.000)
    const byPricePerPortion = rankChoices(items, 'price', 30000, null, '');
    expect(byPricePerPortion.recommended).toBe(1);
    expect(byPricePerPortion.rows[1].portionPriceIdr).toBe(25000);
    expect(byPricePerPortion.rows[2].eligibility).toBe('over-budget');

    // Low sugar without budget limit: Salad Ayam Rebus (3g) wins over Paket Berdua (4g/serving) and Ayam Crispy (28g)
    const bySugar = rankChoices(items, 'low_sugar', null, null, '');
    expect(bySugar.recommended).toBe(2);
    const sugarCopy = buildComparisonCopy({ result: bySugar, priority: 'low_sugar', lang: 'id', ceiling: null, minProteinG: null });
    expect(sugarCopy.summary).toContain('Salad Ayam Rebus');

    // Low fat & low calories
    expect(rankChoices(items, 'low_fat', null, null, '').recommended).toBe(2);
    expect(rankChoices(items, 'low_cal', null, null, '').recommended).toBe(2);

    // High fiber per portion: Salad (8g) beats Paket Berdua (5g/portion)
    expect(rankChoices(items, 'high_fiber', null, null, '').recommended).toBe(2);

    // Overall meal score under budget Rp30k: Paket Berdua wins cleanly
    const byScore = rankChoices(items, 'score', 30000, null, '', null, null, { lang: 'id' });
    expect(byScore.recommended).toBe(1);

    // Max sugar filter = 3g under Rp30k ceiling: Salad over-budget, Paket Berdua 4g/serving > 3g -> none qualify, reports sugar gap
    const strictSugar = rankChoices(items, 'low_sugar', 30000, null, '', null, null, { maxSugarG: 3, lang: 'id' });
    expect(strictSugar.recommended).toBeNull();
    expect(strictSugar.withinBudgetBest?.gapKind).toBe('sugar');
    expect(strictSugar.aboveBudgetClosest?.index).toBe(2);

    // API route /api/meal-comparison carries servings + sugarG + maxSugarG end-to-end
    const { api, gemini } = await setup();
    vi.spyOn(gemini, 'compareMenuChoices').mockResolvedValue({
      coachSummary: '',
      reasons: ['Manis karena es teh.', 'Gurih porsi dua orang.'],
      estimates: [
        { items: [{ name: 'Ayam Crispy', portion: '1', calories: 790, proteinG: 24, carbsG: 86, fatG: 36, fiberG: 2, sugarG: 28 }], totals: { calories: 790, proteinG: 24, carbsG: 86, fatG: 36, fiberG: 2, sugarG: 28 }, aiNote: '' },
        { items: [{ name: 'Paket Berdua', portion: '2 porsi', calories: 1040, proteinG: 76, carbsG: 100, fatG: 30, fiberG: 10, sugarG: 8 }], totals: { calories: 1040, proteinG: 76, carbsG: 100, fatG: 30, fiberG: 10, sugarG: 8 }, aiNote: '' }
      ]
    });
    const apiRes = (await api.post('/api/meal-comparison').send({
      requestId: 'multi-aspect-1',
      menuContext: 'Lunch menu',
      priority: 'low_sugar',
      ceilingIdr: 30000,
      maxSugarG: 10,
      choices: [
        { label: 'Ayam Crispy + Es Teh', priceIdr: 29000, servings: 1, available: true },
        { label: 'Paket Berdua Panggang', priceIdr: 50000, servings: 2, available: true }
      ]
    }).expect(200)).body;

    expect(apiRes.rankedWith.priority).toBe('low_sugar');
    expect(apiRes.rankedWith.maxSugarG).toBe(10);
    expect(apiRes.rankedWith.servings).toEqual([1, 2]);
    expect(apiRes.coachSummary).toContain('Paket Berdua Panggang');
    expect(apiRes.choices[1].estimate.sugarG).toBe(8);
  });
});
