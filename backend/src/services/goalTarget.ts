import type { GoalType, Language } from '../types/domain.js';

export function parseTargetWeightKg(input: string): number | null {
  const value = input.trim();
  if (!/^\d{1,3}(?:[.,]\d{1,2})?$/.test(value)) return null;
  const weight = Number(value.replace(',', '.'));
  return weight >= 30 && weight <= 300 ? weight : null;
}

export function goalTargetConflict(goal: GoalType, target: number | null | undefined, current: number | undefined): boolean {
  if (target == null || current == null || goal === 'maintain') return false;
  return goal === 'gain' ? target <= current : target >= current;
}

export function goalTargetMessage(goal: GoalType, lang: Language): string {
  return lang === 'id'
    ? `Untuk ${goal === 'gain' ? 'menaikkan' : 'menurunkan'} berat, masukkan target yang lebih ${goal === 'gain' ? 'tinggi' : 'rendah'} dari berat saat ini, atau pilih Pertahankan berat.`
    : `To ${goal === 'gain' ? 'gain' : 'lose'} weight, enter a target ${goal === 'gain' ? 'above' : 'below'} your current weight, or choose Maintain weight.`;
}

export class GoalTargetConflictError extends Error {
  constructor(goal: GoalType, lang: Language) {
    super(goalTargetMessage(goal, lang));
  }
}
