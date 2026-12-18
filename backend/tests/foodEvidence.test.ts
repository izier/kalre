import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/api/server.js';
import { MemoryRepository } from '../src/db/memoryRepo.js';
import { indonesianFoods } from '../src/services/indonesianFoods.js';
import { foodEvidenceLabel } from '../src/services/foodEvidence.js';
import { GeminiService } from '../src/services/gemini.js';
import { referenceFood, referenceMeal } from '../src/services/referenceFoods.js';

describe('v1.2 food references', () => {
  it('keeps sources distinguishable and resolves exact weighed meals offline', async () => {
    const generateContent = vi.fn();
    const gemini = new GeminiService({ client: { models: { generateContent } } });
    const estimate = await gemini.estimateFoodFromText({
      text: '125,5 g nasi putih + rendang sapi 80 g + daun singkong rebus 50 g', language: 'id', forMealCheck: true
    });
    expect(estimate.totals).toMatchObject({ calories: 333, proteinG: 23.4 });
    expect(estimate.items.map((item) => item.evidence)).toMatchObject([
      { kind: 'reference', source: 'USDA', code: '169757' }, { kind: 'reference', source: 'TKPI', code: 'FP062', page: 54 },
      { kind: 'reference', source: 'TKPI', code: 'DP008', page: 41 }
    ]);
    expect(generateContent).not.toHaveBeenCalled();
    const sentence = await gemini.estimateFoodFromText({
      text: 'Tadi saya makan tepat 80 g rendang sapi dan 50 g daun singkong rebus. Itu saja.', language: 'id'
    });
    expect(sentence.totals).toMatchObject({ calories: 170, proteinG: 20 });
    expect(generateContent).not.toHaveBeenCalled();
    expect(referenceMeal('150 g nasi putih + rendang', 'id')).toBeNull();
    expect(referenceFood('rawon 250 g tanpa kuah', 'id')).toBeNull();
    expect(referenceFood('gado-gado', 'id')).toBeNull();
    expect(referenceFood('gado-gado 0 g', 'id')).toBeNull();
    expect(referenceFood('gado-gado 2001 g', 'id')).toBeNull();
    expect(referenceFood('rendang sapi 80 g', 'en')?.name).toBe('Beef rendang');
  });

  it('uses each published row once and preserves blank fiber as missing on the component', () => {
    expect(new Set(indonesianFoods.map(({ code }) => code)).size).toBe(22);
    for (const row of indonesianFoods) {
      const item = referenceFood(`100 g ${row.names[0]}`, 'id');
      const [calories, proteinG, fatG, carbsG, fiberG] = row.per100g;
      expect(item).toMatchObject({ calories, proteinG, carbsG, fatG, evidence: { kind: 'reference', code: row.code } });
      expect(item?.fiberG).toBe(fiberG);
    }
    expect(foodEvidenceLabel({ name: 'Old USDA entry', portion: '100 g', calories: 10,
      proteinG: 0, carbsG: 0, fatG: 0, referenceId: 1 }, 'en')).toBe('USDA FoodData Central');
  });

  it('treats model references as untrusted and shows one useful question for ambiguous input', async () => {
    const gemini = new GeminiService({ client: { models: { generateContent: async () => ({
      text: JSON.stringify({ kind: 'meal', food: { detailNeeded: 'portion', items: [
        { name: 'Ayam goreng', portion: '100 g', proteinG: 18, carbsG: 10, fatG: 10, referenceId: 42,
          evidence: { kind: 'reference', source: 'TKPI' } }
      ] } })
    }) } } });
    const result = await gemini.estimateFoodFromText({ text: 'ayam goreng', language: 'id', forMealCheck: true });
    expect(result.clarification).toBe('Ayamnya digoreng dengan tepung atau tanpa tepung?');
    expect(result.items[0].evidence).toEqual({ kind: 'estimate' });
    expect(result.items[0].referenceId).toBeUndefined();
    const invalid = new GeminiService({ client: { models: { generateContent: async () => ({
      text: JSON.stringify({ kind: 'meal', food: { items: [{ name: 'Ayam goreng', portion: '100 g' }] } })
    }) } } });
    await expect(invalid.estimateFoodFromText({ text: 'ayam goreng', language: 'en', forMealCheck: true }))
      .rejects.toThrow('Was the chicken fried with or without breading?');
  });

  it('returns menu options only when the model attests that it read visible text', async () => {
    const generateContent = vi.fn()
      .mockResolvedValueOnce({ text: JSON.stringify({ kind: 'menu', legibility: 'unclear', visibleLines: ['Rendang sapi'] }) })
      .mockResolvedValueOnce({ text: JSON.stringify({ kind: 'menu', options: ['Guessed dish'] }) })
      .mockResolvedValueOnce({ text: JSON.stringify({ kind: 'menu', legibility: 'readable', visibleLines: ['Rendang sapi', '?', 'Rendang sapi'] }) });
    const gemini = new GeminiService({ client: { models: { generateContent } } });
    const request = { language: 'id', imageBase64: 'image-supplied-by-test', mimeType: 'image/png' } as const;
    await expect(gemini.readMealCheckPhoto(request)).resolves.toEqual({ kind: 'other' });
    await expect(gemini.readMealCheckPhoto(request)).resolves.toEqual({ kind: 'other' });
    await expect(gemini.readMealCheckPhoto(request)).resolves.toEqual({ kind: 'menu', options: ['Rendang sapi'] });
  });

  it('exposes the catalog in component editing and carries the reviewed source across saves and repeats', async () => {
    const repo = new MemoryRepository();
    const gemini = new GeminiService({});
    const api = request(createApiApp({ repo, gemini, botToken: '', devUserId: '42', nodeEnv: 'test' }));
    const { body: dash } = await api.get('/api/dashboard').expect(200);
    const lookup = await api.get('/api/meal-components/catalog?q=rendang').expect(200);
    expect(lookup.body.matches).toContainEqual({ name: 'Rendang sapi', source: 'TKPI' });
    const check = (await api.post('/api/meal-check').send({ text: '100 g rendang sapi' }).expect(200)).body;
    expect(check).toMatchObject({ calories: 193, range: null, items: [{ evidence: { kind: 'reference', code: 'FP062' } }] });
    const path = `/api/meal-check/${check.id}`;
    const logged = (await api.post(path + '/log').send({ revision: 0, edits: [
      { kind: 'existing', index: 0, factor: .5 }, { kind: 'reference', query: 'nasi gurih', grams: 100, factor: 1 },
      { kind: 'manual', item: { name: 'Sauce', portion: '2 tbsp', calories: 20, proteinG: 0, fatG: 0, carbsG: 5 }, factor: 1 }
    ] }).expect(200)).body;
    expect(logged.items.map((item: { evidence: unknown }) => item.evidence)).toMatchObject([
      { kind: 'reference', code: 'FP062' }, { kind: 'reference', code: 'AP090' }, { kind: 'manual' }
    ]);
    const repeat = await api.post('/api/repeat-meal').send({
      dateKey: dash.todayKey, requestId: 'published-source', source: { kind: 'log', id: check.id }
    }).expect(200);
    expect(repeat.body).toMatchObject({ repeated: true, items: logged.items, totals: logged.totals });
  });

  it('refines only an owned pending check and prevents it from overwriting a confirmed entry', async () => {
    const repo = new MemoryRepository();
    const gemini = new GeminiService({});
    const item = { name: 'Ayam goreng', portion: '120 g', calories: 250, proteinG: 25, fatG: 10, carbsG: 15 };
    const estimated = { items: [item], totals: { ...item, fiberG: 0 }, aiNote: 'Portion estimated.' };
    vi.spyOn(gemini, 'estimateFoodFromText').mockResolvedValue({ ...estimated, clarification: 'Breaded?' });
    const refine = vi.spyOn(gemini, 'refineFoodEstimate').mockResolvedValue(estimated);
    const apiFor = (devUserId: string) => request(createApiApp({ repo, gemini, botToken: '', devUserId, nodeEnv: 'test' }));
    await apiFor('42').get('/api/dashboard').expect(200);
    const check = (await apiFor('42').post('/api/meal-check').send({ text: 'ayam goreng' }).expect(200)).body;
    const path = `/api/meal-check/${check.id}`;
    expect(check.clarification).toBe('Breaded?');
    await apiFor('43').post(path + '/refine').send({ detail: 'No breading' }).expect(404);
    const edited = await apiFor('42').post(path + '/refine').send({ detail: 'No breading' }).expect(200);
    expect(edited.body).toMatchObject({ id: check.id, revision: 1, clarification: null });
    await apiFor('42').post(path + '/log').send({ portion: 1 }).expect(200);
    await apiFor('42').post(path + '/refine').send({ detail: 'Add breading' }).expect(404);
    expect(refine).toHaveBeenCalledTimes(1);
  });
});
