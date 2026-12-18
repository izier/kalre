import type { ActivityIntensity, ActivityReference, Language } from '../types/domain.js';
import { isCoachingAge } from './nutrition.js';

export class EvidenceInputError extends Error {}

// Adult and Older Adult Compendia (2024). The older entries use a 2.7 mL/kg/min baseline.
// https://pacompendium.com/adult-compendium/ and https://pacompendium.com/older-adult-compendium/
const activities: Record<string, { label: string; adult: readonly [string, number]; older?: readonly [string, number] }> = {
  walk_easy: { label: 'easy, level walking', adult: ['17170', 3.0], older: ['1717060', 4.5] },
  walk_moderate: { label: 'moderate, level walking', adult: ['17190', 3.8], older: ['1719060', 5.3] },
  walk_brisk: { label: 'brisk, level walking', adult: ['17200', 4.8], older: ['1720060', 6.0] },
  jog: { label: 'general jogging (older adult reference is slow running at 3.6 mph)', adult: ['12020', 7.5], older: ['1202860', 8.5] },
  run: { label: 'running at about 7 mph', adult: ['12070', 11.0], older: ['1207060', 15.8] },
  cycle_easy: { label: 'easy outdoor cycling, under 10 mph', adult: ['01010', 4.0] },
  cycle: { label: 'general outdoor cycling', adult: ['01014', 7.0] },
  stationary_cycle: { label: 'general moderate stationary cycling', adult: ['01200', 6.8], older: ['0101060', 5.3] },
  strength: { label: 'weight training across multiple exercises', adult: ['02054', 3.5], older: ['0205460', 4.3] },
  strength_vigorous: { label: 'vigorous weight lifting', adult: ['02050', 6.0] },
  bodyweight: { label: 'moderate calisthenics', adult: ['02022', 3.8], older: ['0202260', 3.5] },
  yoga: { label: 'general yoga', adult: ['02175', 2.3], older: ['0219060', 2.5] },
  stretch: { label: 'mild stretching', adult: ['02101', 2.3] },
  swim: { label: 'leisure swimming, not lap swimming', adult: ['18310', 6.0] },
  swim_laps: { label: 'slow recreational freestyle laps', adult: ['18240', 5.8] },
  badminton: { label: 'social singles and doubles badminton', adult: ['15030', 5.5] },
  futsal_soccer: { label: 'casual recreational soccer or futsal', adult: ['15610', 7.0] },
  basketball: { label: 'general non-game or recreational basketball', adult: ['15055', 6.5] },
  tennis_padel: { label: 'general tennis or padel doubles/singles', adult: ['15675', 6.8] },
  pilates: { label: 'general Pilates exercises', adult: ['02105', 3.0] },
  boxing_martial: { label: 'boxing punching bag or martial arts padwork', adult: ['15100', 7.8] },
  hiking: { label: 'hiking at moderate pace on trails', adult: ['17080', 6.0] },
  stairs: { label: 'stair climbing at moderate pace', adult: ['17133', 4.0] },
  elliptical: { label: 'elliptical trainer at moderate effort', adult: ['02048', 5.0] },
  aerobics_zumba: { label: 'general aerobic dance or group fitness', adult: ['03015', 6.5] },
  sport_general: { label: 'general moderate recreational exercise', adult: ['15000', 5.0] }
};

export function activityChoices(age: number) {
  return Object.entries(activities).filter(([, entry]) => age < 60 || entry.older)
    .map(([key, value]) => ({ key, label: value.label }));
}

export function referenceActivity(key: string, age: number, weightKg: number, minutes: number, lang: Language): {
  caloriesBurned: number; intensity: ActivityIntensity; activityReference: ActivityReference;
} {
  if (!isCoachingAge(age) || !Number.isFinite(weightKg) || weightKg < 30 || weightKg > 300 ||
    !Number.isInteger(minutes) || minutes < 1 || minutes > 600) throw new EvidenceInputError(lang === 'id'
    ? 'Data profil atau durasi aktivitas belum valid.' : 'Check your profile and activity duration first.');
  const entry = Object.hasOwn(activities, key) ? activities[key] : undefined;
  const older = age >= 60;
  const match = older ? entry?.older : entry?.adult;
  if (!match) throw new EvidenceInputError(lang === 'id'
    ? 'Belum ada rujukan yang cocok untuk aktivitas ini. Perjelas jenis dan kecepatannya, atau catat angka dari perangkatmu di dasbor.'
    : 'There’s no matching reference for this activity. Specify the type and pace, or enter your device’s estimate in the dashboard.');

  const [code, met] = match;
  const oxygen = met * (older ? 2.7 : 3.5);
  const standardMet = oxygen / 3.5;
  return {
    caloriesBurned: Math.round(oxygen * weightKg * minutes / 200),
    intensity: standardMet < 3 ? 'low' : standardMet < 6 ? 'moderate' : 'high',
    activityReference: { code, met, compendium: older ? 'older-adult-2024' : 'adult-2024' }
  };
}

export function reuseActivityReference(reference: ActivityReference, age: number, weightKg: number, minutes: number, lang: Language) {
  const older = age >= 60;
  if (reference.compendium !== (older ? 'older-adult-2024' : 'adult-2024')) return undefined;
  const key = Object.entries(activities).find(([, entry]) => (older ? entry.older : entry.adult)?.[0] === reference.code)?.[0];
  return key ? referenceActivity(key, age, weightKg, minutes, lang) : undefined;
}

export function activityDuration(text: string, lang: Language, existingMinutes?: number): number {
  const matches = [...text.matchAll(/(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)?)\s*(hours?|hrs?|jam|h|j|minutes?|mins?|menit|mnt|m)(?=$|[\s),;.!/?])(?!\s*(?:\/|per\b))/giu)];
  if (matches.length === 0 && existingMinutes !== undefined) return existingMinutes;
  const beforeDuration = text.slice(0, matches[0]?.index ?? 0);
  const decrease = /(?:-\s*$|\b(?:subtract|remove|reduce by|kurangi)\s*$)/i.test(beforeDuration);
  const increase = /(?:\+\s*$|\b(?:add|increase by|tambah)\s*$)/i.test(beforeDuration);
  let hours = false;
  let minutes = false;
  let total = 0;
  for (const [, amount, unit] of matches) {
    const isHours = /^(h|j)/i.test(unit);
    if ((isHours && hours) || (!isHours && minutes)) {
      total = 0;
      break;
    }
    if (isHours) hours = true;
    else minutes = true;
    total += Number(amount.replace(',', '.')) * (isHours ? 60 : 1);
  }
  if (/setengah/i.test(text) && /\bjam\b/i.test(text)) {
    total += 30;
  }
  if (total > 0 && existingMinutes !== undefined && (increase || decrease)) {
    total = existingMinutes + (decrease ? -total : total);
  } else if (decrease) {
    total = 0;
  }
  const duration = Math.round(total);
  if (duration < 1 || duration > 600) throw new EvidenceInputError(lang === 'id'
    ? 'Masukkan durasi untuk satu aktivitas, misalnya “jalan kaki 30 menit”.'
    : 'Enter the duration for one activity, such as “walk 30 minutes”.');
  return duration;
}

export function estimatedFoodEnergy(macros: {
  proteinG: number; carbsG: number; fatG: number; fiberG?: number; alcoholG?: number;
}): number {
  const fiber = macros.fiberG ?? 0;
  return Math.round(4 * macros.proteinG + 4 * (macros.carbsG - fiber) + 9 * macros.fatG + 2 * fiber + 7 * (macros.alcoholG ?? 0));
}

export const guidanceReferences = {
  energy: {
    summary: 'Estimated energy requirements vary with age, body size and physical activity. They are starting estimates.',
    url: 'https://www.nationalacademies.org/read/26818/chapter/2'
  },
  nutrients: {
    summary: 'Adult Dietary Reference Intakes include macronutrient ranges, an adult protein RDA of 0.8 g/kg, and fiber guidance based on 14 g per 1,000 kcal.',
    url: 'https://www.nationalacademies.org/read/10490/chapter/2'
  },
  strength: {
    summary: 'In healthy adults doing resistance training, a meta-analysis found a plateau near 1.6 g protein/kg/day on average. It was not an individual prescription.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/28698222/'
  },
  activity: {
    summary: 'WHO recommends regular aerobic and muscle-strengthening activity, adapted to a person’s abilities.',
    url: 'https://www.who.int/publications/i/item/9789240015128/'
  },
  balancedEating: {
    summary: 'A balanced eating pattern includes vegetables, fruit, whole grains and a variety of proteins. Everyday protein sources include beans, lentils, soy foods (such as tofu and tempeh), eggs, plain yogurt, fish and lean meat, as tolerated.',
    url: 'https://www.cdc.gov/healthy-weight-growth/healthy-eating/index.html'
  },
  gradualWeightLoss: {
    summary: 'When weight loss is appropriate, gradual, sustainable changes to eating and activity are preferable to drastic diets. Individual circumstances matter.',
    url: 'https://www.cdc.gov/healthy-weight-growth/losing-weight/index.html'
  },
  indigestion: {
    summary: 'Maag is commonly used for indigestion symptoms and does not identify a specific condition. People with indigestion may note which foods or drinks worsen their own symptoms. Triggers vary between people and may include high-fat foods or caffeine.',
    url: 'https://www.niddk.nih.gov/health-information/digestive-diseases/indigestion-dyspepsia/eating-diet-nutrition'
  },
  regularMeals: {
    summary: 'For indigestion symptoms, eating regular meals and trying smaller portions if large meals cause discomfort may help. People with recurring or worsening symptoms should seek medical assessment.',
    url: 'https://www.uclh.nhs.uk/patients-and-visitors/patient-information-pages/dietary-management-functional-dyspepsia-and-gastroparesis'
  }
} as const;

export function urgentNutritionQuestion(question: string): boolean {
  return /\b(?:muntah darah|vomit(?:ing|ed)? blood|blood in (?:my |the )?vomit|(?:bab|feses|tinja) hitam|black (?:and )?(?:tarry )?stools?|nyeri dada|chest pain|pingsan|faint(?:ed|ing)|severe (?:and constant )?(?:abdominal|stomach) pain|(?:nyeri perut|sakit perut) (?:hebat|parah))\b/i.test(question);
}

export function clinicalNutritionQuestion(question: string): boolean {
  return /\b(?:allerg\w*|alerg\w*|anafilaks\w*|anaphyla\w*|pancreatit\w*|diabet\w*|insulin|medicat\w*|dosis|dosage|prescri\w*|obat|pregnan\w*|breastfeed\w*|hamil|menyusui|dialysis|dialisis|kidney disease|gagal ginjal|celiac|coeliac|eating disorder|anorexi\w*|bulimi\w*|gangguan makan|diagnos\w*|vomit\w*|muntah|faint\w*|pingsan|chest pain|nyeri dada)\b/i.test(question);
}
