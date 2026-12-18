import type { DailyTargets, GoalType, Language } from '../types/domain.js';

export interface MealScoreReason {
  tone: 'good' | 'warn' | 'bad';
  text: string;
}

export interface MealScore {
  score: number;
  tone: 'good' | 'moderate' | 'caution';
  reasons: MealScoreReason[];
}

export function scoreMealForGoal(params: {
  totals: { calories: number; proteinG: number; carbsG?: number; fatG?: number; fiberG?: number; sugarG?: number };
  targets?: Pick<DailyTargets, 'calories' | 'proteinG' | 'fatG' | 'fiberG'>;
  goal?: GoalType;
  lang: Language;
}): MealScore {
  const id = params.lang === 'id';
  const calories = Math.max(0, Math.round(params.totals.calories));
  const proteinG = Math.max(0, params.totals.proteinG);
  const fatG = Math.max(0, params.totals.fatG ?? 0);
  const fiberG = Math.max(0, params.totals.fiberG ?? 0);
  const sugarG = params.totals.sugarG;
  const targetKcal = Math.max(1200, params.targets?.calories ?? 2000);
  const targetProtein = Math.max(60, params.targets?.proteinG ?? 120);
  const goal = params.goal ?? 'maintain';

  if (calories <= 15) {
    return {
      score: 92,
      tone: 'good',
      reasons: [{
        tone: 'good',
        text: id ? 'Hampir tanpa kalori, aman dinikmati kapan saja.' : 'Virtually zero calories—easy fit anytime.'
      }]
    };
  }

  let score = 70;
  const reasons: MealScoreReason[] = [];

  const targetProteinRatio = (targetProtein * 4) / targetKcal;
  const mealProteinRatio = (proteinG * 4) / calories;
  const fatRatio = (fatG * 9) / calories;
  const kcalShare = calories / targetKcal;

  // Protein density check
  if (proteinG >= 22 && mealProteinRatio >= Math.max(0.2, targetProteinRatio * 0.85)) {
    score += 14;
    reasons.push({
      tone: 'good',
      text: id
        ? `Protein tinggi (${Math.round(proteinG)} g), bantu kenyang lebih lama.`
        : `Strong protein (${Math.round(proteinG)} g) helps keep you fuller longer.`
    });
  } else if (proteinG >= 12 && mealProteinRatio >= 0.14) {
    score += 6;
    reasons.push({
      tone: 'good',
      text: id
        ? `Asupan protein cukup baik (${Math.round(proteinG)} g).`
        : `Solid protein contribution (${Math.round(proteinG)} g).`
    });
  } else if (calories >= 250 && proteinG < 10) {
    score -= 14;
    reasons.push({
      tone: 'warn',
      text: id
        ? 'Protein masih rendah—padukan dengan telur, ayam, ikan, tahu, atau tempe.'
        : 'Low on protein—consider pairing with eggs, chicken, fish, tofu, or tempeh.'
    });
  }

  // Calorie proportion vs goal
  if (goal === 'lose' && kcalShare > 0.45) {
    score -= 16;
    reasons.push({
      tone: 'bad',
      text: id
        ? `Porsi cukup padat (${Math.round(kcalShare * 100)}% target harian); seimbangkan di makan berikutnya.`
        : `Calorie-dense (${Math.round(kcalShare * 100)}% of daily target)—keep your next meal lighter.`
    });
  } else if (goal === 'lose' && kcalShare <= 0.35 && proteinG >= 18) {
    score += 6;
  } else if (goal === 'gain' && calories >= 450 && proteinG >= 24) {
    score += 8;
  }

  // Fat density check
  if (calories >= 250 && fatRatio > 0.45) {
    score -= 12;
    reasons.push({
      tone: 'warn',
      text: id
        ? 'Kandungan lemak cukup tinggi (minyak/santan/gorengan)—perhatikan porsi kuah atau minyak.'
        : 'Relatively high in fat—watch added oils, sauces, or fried sides.'
    });
  }

  // Sugar density check (only when sugar estimate is provided)
  if (sugarG !== undefined && (sugarG > 30 || (calories >= 200 && sugarG >= 20 && (sugarG * 4) / calories > 0.16))) {
    score -= 12;
    if (reasons.length < 2) {
      reasons.push({
        tone: 'warn',
        text: id
          ? `Kandungan gula relatif tinggi (~${Math.round(sugarG)} g)—perhatikan minuman manis atau saus kental.`
          : `Relatively high in sugar (~${Math.round(sugarG)} g)—watch sweetened drinks or glazes.`
      });
    }
  }

  // Fiber bonus / gentle tip
  if (fiberG >= 6) {
    score += 8;
    if (reasons.length < 2) {
      reasons.push({
        tone: 'good',
        text: id
          ? `Kaya serat (${Math.round(fiberG)} g) untuk pencernaan dan kenyang lebih stabil.`
          : `Good fiber (${Math.round(fiberG)} g) supports fullness and steady energy.`
      });
    }
  } else if (calories >= 350 && fiberG < 3 && reasons.length < 2) {
    score -= 4;
    reasons.push({
      tone: 'warn',
      text: id
        ? 'Serat masih minim—tambahkan sayur segar atau buah potong bila sempat.'
        : 'Light on fiber—add a side of veggies or fruit when you can.'
    });
  }

  if (reasons.length === 0) {
    reasons.push({
      tone: 'good',
      text: id
        ? 'Porsi dan keseimbangan makronya cukup pas untuk target harianmu.'
        : 'Balanced portion and macros for your daily target.'
    });
  }

  const finalScore = Math.max(25, Math.min(98, Math.round(score)));
  const tone: MealScore['tone'] = finalScore >= 75 ? 'good' : finalScore >= 55 ? 'moderate' : 'caution';
  return { score: finalScore, tone, reasons: reasons.slice(0, 2) };
}
