import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { DiaryEditReceipt, FoodLog, Language, MacroTotals } from '../types/domain.js';
import { roundMacro } from '../services/nutrition.js';

export const editGuardFields = {
  revision: z.number().int().nonnegative().optional(),
  editRequestId: z.string().uuid().optional()
};

type EditGuard = z.infer<z.ZodObject<typeof editGuardFields>>;
type RevisedEntry = { revision?: number; editReceipt?: DiaryEditReceipt };

export function diaryEditGuard(input: unknown) {
  const parsed = z.object(editGuardFields).refine(({ revision, editRequestId }) =>
    editRequestId === undefined || revision !== undefined).safeParse(input);
  if (!parsed.success) return null;
  const { revision, editRequestId } = parsed.data;
  const receipt = editRequestId === undefined ? undefined : {
    requestId: editRequestId,
    fingerprint: createHash('sha256').update(JSON.stringify(input, (_key, value: unknown) => {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
      }
      return value;
    })).digest('hex')
  };
  return { revision, receipt };
}

export function diaryEditState(entry: RevisedEntry, guard: { receipt?: DiaryEditReceipt } & Pick<EditGuard, 'revision'>) {
  const currentRevision = entry.revision ?? 0;
  if (guard.receipt && entry.editReceipt?.requestId === guard.receipt.requestId) {
    return entry.editReceipt.fingerprint === guard.receipt.fingerprint && guard.revision === currentRevision - 1
      ? 'replay' : 'conflict';
  }
  return guard.revision === undefined || guard.revision === currentRevision ? 'edit' : 'conflict';
}

export function diaryEditConflict(lang: Language) {
  return { code: 'DIARY_EDIT_STALE', error: lang === 'id'
    ? 'Catatan ini sudah berubah. Buka kembali untuk melihat versi terbaru.'
    : 'This entry changed. Reopen the editor to review the latest version.' };
}

export function overrideConfirmation(lang: Language) {
  return { code: 'DIARY_OVERRIDE_ACTIVE', error: lang === 'id'
    ? 'Konfirmasi bahwa kamu ingin mengganti total manual dengan perhitungan dari bahan.'
    : 'Confirm that you want to replace the manual total with nutrition from the ingredients.' };
}

const grams = z.number().nonnegative().max(2000);
export const submittedMealTotals = z.object({
  calories: z.number().nonnegative().max(10000),
  proteinG: grams, carbsG: grams, fatG: grams, fiberG: grams, sugarG: grams.optional()
}).refine((totals) => totals.fiberG <= totals.carbsG && (totals.sugarG ?? 0) <= totals.carbsG);

export function manualTotalsPatch(log: FoodLog, totals: MacroTotals): Partial<FoodLog> {
  const sugarG = totals.sugarG ?? log.totals.sugarG;
  const rounded: MacroTotals = {
    calories: Math.round(totals.calories), proteinG: roundMacro(totals.proteinG),
    carbsG: roundMacro(totals.carbsG), fatG: roundMacro(totals.fatG), fiberG: roundMacro(totals.fiberG),
    ...(sugarG !== undefined && sugarG <= totals.carbsG && { sugarG: roundMacro(sugarG) })
  };
  const keys = ['calories', 'proteinG', 'carbsG', 'fatG', 'fiberG', 'sugarG'] as const;
  if (keys.every((key) => rounded[key] === log.totals[key])) return {};
  return {
    totals: rounded,
    nutritionOverride: log.nutritionOverride ?? { originalTotals: log.totals }
  };
}
