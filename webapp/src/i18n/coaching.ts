import type { Language } from './translations';

export const coachingText = {
  en: {
    goal: { lose: 'Lose weight', maintain: 'Maintain weight', gain: 'Build muscle / gain weight' },
    editGoal: 'Edit goal',
    goalLabel: 'Nutrition goal',
    targetWeight: 'Target weight (kg, optional)',
    save: 'Save goal',
    cancel: 'Cancel',
    maintenance: 'Estimated maintenance',
    proteinLeft: 'g protein left',
    workoutBurn: 'Est. workout burn',
    suggestMeal: 'Suggest a meal',
    findingMeal: 'Finding a meal…',
    noMeal: 'No suggestion fits today’s remaining calories. Try again later.',
    targetMet: 'You’ve reached today’s calorie target.',
    estimatedNutrition: 'Estimated nutrition',
    average: '7-day average',
    weighIns: 'Weigh-ins',
    weeklyChange: 'Change vs. previous 7 days',
    needWeights: 'Log at least 3 weigh-ins in 7 days to see an average.',
    reviewTarget: 'Review calorie target',
    targetReason: 'Uses weigh-ins from the last two weeks and intake from days marked complete.',
    apply: 'Apply target',
    keep: 'Keep current target',
    targetKept: 'Current target kept. Suggestions will resume in 7 days.',
    targetApplied: 'Daily target updated.',
    tryAgain: 'Couldn’t complete that action. Try again.'
  },
  id: {
    goal: { lose: 'Turunkan berat badan', maintain: 'Jaga berat badan ideal', gain: 'Naikkan massa otot / berat badan' },
    editGoal: 'Ubah tujuan',
    goalLabel: 'Tujuan nutrisi',
    targetWeight: 'Target berat badan (kg, opsional)',
    save: 'Simpan tujuan',
    cancel: 'Batal',
    maintenance: 'Kalori pemeliharaan',
    proteinLeft: 'g protein tersisa',
    workoutBurn: 'Perkiraan kalori olahraga',
    suggestMeal: 'Sarankan makanan',
    findingMeal: 'Mencari saran makanan…',
    noMeal: 'Belum ada saran yang sesuai sisa kalori hari ini. Coba lagi nanti.',
    targetMet: 'Target kalori hari ini sudah tercapai.',
    estimatedNutrition: 'Estimasi nutrisi',
    average: 'Rata-rata 7 hari',
    weighIns: 'Catatan berat badan',
    weeklyChange: 'Perubahan dari 7 hari sebelumnya',
    needWeights: 'Catat berat badan min. 3 kali dalam 7 hari untuk melihat rata-rata.',
    reviewTarget: 'Tinjau target kalori',
    targetReason: 'Berdasarkan timbangan dua minggu terakhir dan catatan makan di hari lengkap.',
    apply: 'Terapkan target',
    keep: 'Pertahankan target',
    targetKept: 'Target dipertahankan. Saran baru muncul paling cepat 7 hari lagi.',
    targetApplied: 'Target kalori harian diperbarui.',
    tryAgain: 'Permintaan gagal. Coba lagi.'
  }
} as const;

export function signedWeight(value: number, lang: Language): string {
  return new Intl.NumberFormat(lang === 'id' ? 'id-ID' : 'en-US', {
    signDisplay: 'exceptZero', maximumFractionDigits: 1
  }).format(value);
}
