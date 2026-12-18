import { z } from 'zod';
import { componentTotals, scaleComponent } from '../services/foodComponents.js';
import { referenceFood } from '../services/referenceFoods.js';
import type { FoodItem, Language } from '../types/domain.js';

const factor = z.number().finite().min(0.05).max(5);
export const referenceInput = z.object({
  query: z.string().trim().min(1).max(120), grams: z.number().finite().min(1).max(2000)
});
const gramsOfNutrient = z.number().finite().min(0).max(2000);
const manualItem = z.object({
  name: z.string().trim().min(1).max(120), portion: z.string().trim().min(1).max(80),
  calories: z.number().finite().min(0).max(10000),
  proteinG: gramsOfNutrient, carbsG: gramsOfNutrient, fatG: gramsOfNutrient,
  fiberG: gramsOfNutrient.optional()
});

export const componentEdits = z.array(z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('existing'), index: z.number().int().min(0).max(99), factor }),
    referenceInput.extend({ kind: z.literal('reference'), factor }),
    z.object({ kind: z.literal('manual'), item: manualItem, factor })
])).min(1).max(30).superRefine((edits, ctx) => {
  const used = new Set<number>();
  for (const [position, edit] of edits.entries()) {
    if (edit.kind === 'existing') {
      if (used.has(edit.index)) ctx.addIssue({ code: 'custom', path: [position], message: 'Duplicate component' });
      used.add(edit.index);
    }
    if (edit.kind === 'manual' && (edit.item.fiberG ?? 0) > edit.item.carbsG) {
      ctx.addIssue({ code: 'custom', path: [position], message: 'Fiber exceeds carbohydrates' });
    }
  }
});

export const componentInput = z.object({ revision: z.number().int().nonnegative(), edits: componentEdits });

export function lookupComponent(input: z.infer<typeof referenceInput>, language: Language) {
  return referenceFood(`${input.grams} g ${input.query}`, language);
}

export function editedComponents(items: FoodItem[], input: Pick<z.infer<typeof componentInput>, 'edits'>, language: Language) {
  const edited: FoodItem[] = [];
  for (const edit of input.edits) {
    const item = edit.kind === 'existing' ? items[edit.index]
      : edit.kind === 'reference' ? lookupComponent(edit, language) : ({ ...edit.item, evidence: { kind: 'manual' } } as const);
    if (!item) return null;
    const updated = scaleComponent(item, edit.factor);
    if ((!Number.isFinite(updated.calories)) || updated.calories > 50000 ||
      (updated.portionFactor !== undefined && (updated.portionFactor > 100 || updated.portionFactor < 0.001))) return null;
    edited.push(updated);
  }
  return { items: edited, totals: componentTotals(edited) };
}
