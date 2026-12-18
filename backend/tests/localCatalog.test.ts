import { describe, expect, it, vi } from 'vitest';
import { indonesianCatalog } from '../src/services/indonesianCatalog.js';
import { indonesianFoods } from '../src/services/indonesianFoods.js';
import { GeminiService } from '../src/services/gemini.js';
import { referenceFood, referenceMeal, searchFoodReferences } from '../src/services/referenceFoods.js';

describe('Stage 3 Indonesian natural serving-unit catalog & zero-AI resolution', () => {
  it('provides >= 200 distinct Indonesian catalog dishes and components without duplicate codes', () => {
    const allCodes = [
      ...indonesianFoods.map((item) => item.code),
      ...indonesianCatalog.map((item) => item.code)
    ];
    expect(new Set(allCodes).size).toBe(allCodes.length);
    expect(allCodes.length).toBeGreaterThanOrEqual(220);

    for (const entry of indonesianCatalog) {
      expect(entry.servings.length).toBeGreaterThan(0);
      for (const serving of entry.servings) {
        expect(serving.grams).toBeGreaterThan(0);
        expect(serving.units.length).toBeGreaterThan(0);
      }
    }
  });

  it('resolves natural Indonesian & global serving units deterministically offline without a kitchen scale', async () => {
    const generateContent = vi.fn();
    const gemini = new GeminiService({ client: { models: { generateContent } } });

    const padang = await gemini.estimateFoodFromText({
      text: '1 centong nasi putih + 1 potong rendang sapi + 1 sendok sayur kuah gulai',
      language: 'id'
    });
    expect(generateContent).not.toHaveBeenCalled();
    expect(padang.items).toHaveLength(3);
    expect(padang.items[0]?.evidence).toMatchObject({ kind: 'catalog', source: 'USDA', code: '169757' });
    expect(padang.items[1]?.evidence).toMatchObject({ kind: 'catalog', source: 'TKPI', code: 'FP062' });
    expect(padang.items[2]?.evidence).toMatchObject({ kind: 'catalog', source: 'Kalre', code: 'KL086' });
    expect(padang.items[0]?.portion).toContain('centong');
    expect(padang.totals.calories).toBe(279);

    const coffee = referenceFood('1 gelas es kopi susu gula aren', 'id');
    expect(coffee).toMatchObject({ calories: 160, evidence: { kind: 'catalog', source: 'Kalre', code: 'KL200' } });

    const halfGado = referenceFood('setengah porsi gado-gado', 'id');
    expect(halfGado).toMatchObject({ calories: 171, evidence: { kind: 'catalog', source: 'TKPI', code: 'DP031' } });

    const seporsi = referenceFood('seporsi ketoprak', 'id');
    expect(seporsi).toMatchObject({ calories: 383, evidence: { kind: 'catalog', source: 'TKPI', code: 'AP060' } });

    const countableEggs = referenceFood('2 telur rebus', 'id');
    expect(countableEggs).toMatchObject({ calories: 155, proteinG: 12.6 });

    const intl = referenceFood('1 cup cooked rolled oats', 'en');
    expect(intl).toMatchObject({ calories: 166, proteinG: 5.9, evidence: { kind: 'catalog', source: 'Kalre', code: 'GL001' } });
  });

  it('keeps unitless ambiguous dishes strict while searching across TKPI, USDA, and Kalre catalogs', () => {
    expect(referenceFood('gado-gado', 'id')).toBeNull();
    expect(referenceFood('rendang', 'id')).toBeNull();
    expect(referenceFood('es kopi susu gula aren', 'id')).toBeNull();
    expect(referenceMeal('150 g nasi putih + rendang', 'id')).toBeNull();

    const searchCoffee = searchFoodReferences('kopi susu', 'id');
    expect(searchCoffee.some((item) => item.source === 'Kalre' && /kopi susu/i.test(item.name))).toBe(true);

    const searchRendang = searchFoodReferences('rendang sapi', 'id');
    expect(searchRendang.some((item) => item.source === 'TKPI' && /Rendang sapi/i.test(item.name))).toBe(true);
  });

  it('resolves multi-meal batch text logs at zero Gemini cost when every segment hits the natural-unit catalog', async () => {
    const generateContent = vi.fn();
    const gemini = new GeminiService({ client: { models: { generateContent } } });

    const batch = await gemini.estimateBatchMealsFromText({
      text: 'Pagi 2 butir telur rebus + 1 lembar roti tawar gandum, siang 1 centong nasi putih + 1 potong rendang sapi, sore 1 gelas es kopi susu gula aren',
      language: 'id'
    });

    expect(generateContent).not.toHaveBeenCalled();
    expect(batch).toHaveLength(3);
    expect(batch.map((entry) => entry.mealTypeSuggestion)).toEqual(['breakfast', 'lunch', 'snack']);
    expect(batch[0]?.items).toHaveLength(2);
    expect(batch[1]?.items).toHaveLength(2);
    expect(batch[2]?.items).toHaveLength(1);
  });
});
