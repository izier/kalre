import { describe, expect, it } from 'vitest';
import { handoffToSharedIntake, parseHandoffV1 } from '../utils/shareTarget';

describe('parseHandoffV1 & handoffToSharedIntake', () => {
  it('parses valid handoff=v1 JSON payload with nutrition, ingredients, and https sourceUrl', () => {
    const payload = {
      v: '1',
      sourceApp: 'slera',
      recipeId: 'rec_123',
      title: 'Soto Ayam Lamongan',
      servings: 2,
      portionMultiplier: 1.5,
      ingredients: [
        { name: 'Dada ayam rebus', ingredientId: 'chicken_breast', quantity: 150, unit: 'g', grams: 150, note: null },
        { name: 'Kuah soto', ingredientId: null, quantity: 1, unit: 'mangkuk', grams: 250, note: 'tanpa koya berlebih' }
      ],
      nutrition: {
        calories: 420,
        protein: 34,
        carbohydrates: 28,
        fat: 18,
        fiber: 3,
        sodium: 680,
        basis: 'per_serving',
        source: 'ai_estimate',
        confidence: 'medium'
      },
      sourceUrl: 'https://slera.web.app/recipe/rec_123'
    };
    const search = `?handoff=v1&payload=${encodeURIComponent(JSON.stringify(payload))}`;
    const parsed = parseHandoffV1(search);

    expect(parsed).not.toBeNull();
    expect(parsed).toMatchObject({
      v: '1',
      sourceApp: 'slera',
      recipeId: 'rec_123',
      title: 'Soto Ayam Lamongan',
      servings: 2,
      portionMultiplier: 1.5,
      sourceUrl: 'https://slera.web.app/recipe/rec_123'
    });
    expect(parsed?.ingredients).toHaveLength(2);
    expect(parsed?.nutrition?.protein).toBe(34);
  });

  it('parses flat query parameter handoffs cleanly', () => {
    const search =
      '?handoff=v1&title=Nasi%20Ayam%20Bakar&servings=1&portionMultiplier=0.5&calories=520&protein=36&carbs=52&fat=16&fiber=4&ingredients=Nasi%20putih,Ayam%20bakar&sourceUrl=https://slera.web.app/r/1';
    const parsed = parseHandoffV1(search);

    expect(parsed).not.toBeNull();
    expect(parsed?.title).toBe('Nasi Ayam Bakar');
    expect(parsed?.servings).toBe(1);
    expect(parsed?.portionMultiplier).toBe(0.5);
    expect(parsed?.nutrition).toMatchObject({
      calories: 520,
      protein: 36,
      carbohydrates: 52,
      fat: 16,
      fiber: 4
    });
    expect(parsed?.ingredients.map((i) => i.name)).toEqual(['Nasi putih', 'Ayam bakar']);
    expect(parsed?.sourceUrl).toBe('https://slera.web.app/r/1');
  });

  it('clamps servings (0.25..100) and portionMultiplier (0.1..20) and defaults missing values to 1', () => {
    const low = parseHandoffV1('?handoff=v1&title=Bubur&servings=0.05&portionMultiplier=0.01');
    expect(low?.servings).toBe(0.25);
    expect(low?.portionMultiplier).toBe(0.1);

    const high = parseHandoffV1('?handoff=v1&title=Tumpeng&servings=500&portionMultiplier=99');
    expect(high?.servings).toBe(100);
    expect(high?.portionMultiplier).toBe(20);

    const defaulted = parseHandoffV1('?handoff=v1&title=Tempe%20Bacem');
    expect(defaulted?.servings).toBe(1);
    expect(defaulted?.portionMultiplier).toBe(1);
  });

  it('ignores whitespace strings and non-numeric JSON types such as empty arrays for numeric fields', () => {
    const wsPortions = parseHandoffV1('?handoff=v1&title=Soto&servings=%20%20%20&portionMultiplier=%20%20');
    expect(wsPortions).not.toBeNull();
    expect(wsPortions?.servings).toBe(1);
    expect(wsPortions?.portionMultiplier).toBe(1);

    const wsCalories = parseHandoffV1('?handoff=v1&title=Soto&calories=%20%20');
    expect(wsCalories).not.toBeNull();
    expect(wsCalories?.nutrition).toBeNull();

    const emptyArrayPayload = parseHandoffV1(
      `?handoff=v1&payload=${encodeURIComponent(JSON.stringify({ title: 'Soto', servings: [], nutrition: { calories: [] } }))}`
    );
    expect(emptyArrayPayload).not.toBeNull();
    expect(emptyArrayPayload?.servings).toBe(1);
    expect(emptyArrayPayload?.nutrition).toBeNull();
  });

  it('rejects missing, blank, >200-char titles, malformed JSON, and non-v1 handoffs', () => {
    expect(parseHandoffV1('?title=Nasi%20Goreng')).toBeNull();
    expect(parseHandoffV1('?handoff=v2&title=Nasi%20Goreng')).toBeNull();
    expect(parseHandoffV1('?handoff=v1')).toBeNull();
    expect(parseHandoffV1('?handoff=v1&title=%20%20%20')).toBeNull();
    expect(parseHandoffV1(`?handoff=v1&title=${'a'.repeat(201)}`)).toBeNull();
    expect(parseHandoffV1('?handoff=v1&payload=%7Bbad-json')).toBeNull();
    expect(parseHandoffV1('?handoff=v1&title=Soto&sourceApp=other')).toBeNull();
  });

  it('strips non-https sourceUrl values safely', () => {
    const httpUrl = parseHandoffV1('?handoff=v1&title=Gado-gado&sourceUrl=http://example.com/r');
    expect(httpUrl?.sourceUrl).toBeNull();

    const jsUrl = parseHandoffV1('?handoff=v1&title=Gado-gado&sourceUrl=javascript:alert(1)');
    expect(jsUrl?.sourceUrl).toBeNull();
  });

  it('formats passive SharedIntake with source="handoff"', () => {
    const payload = parseHandoffV1(
      '?handoff=v1&title=Pepes%20Ikan&servings=2&portionMultiplier=1.5&calories=380&protein=32&carbs=14&fat=20&ingredients=Ikan%20kembung,Kemangi'
    )!;
    const intake = handoffToSharedIntake(payload);

    expect(intake.source).toBe('handoff');
    expect(intake.handoff).toEqual(payload);
    expect(intake.file).toBeUndefined();
    expect(intake.text).toContain('Pepes Ikan');
    expect(intake.text).toContain('1.5x');
    expect(intake.text).toContain('380 kcal');
    expect(intake.text).toContain('32g P');
    expect(intake.text).toContain('Ikan kembung');
  });
});
