import type { FoodItem, Language } from '../types/domain.js';

export const foodSourceUrls = {
  TKPI: 'https://repository.kemkes.go.id/book/777',
  USDA: 'https://fdc.nal.usda.gov/download-datasets/'
} as const;

export function foodEvidenceLabel(item: FoodItem, language: Language): string {
  const id = language === 'id';
  const evidence = item.evidence;
  if (evidence?.kind === 'reference') return evidence.source;
  if (evidence?.kind === 'catalog') {
    if (evidence.source === 'TKPI') return 'TKPI';
    if (evidence.source === 'USDA') return 'USDA';
    return 'Katalog Kalre';
  }
  if (evidence?.kind === 'barcode') return id ? 'BPOM / Barcode' : 'Barcode';
  if (evidence?.kind === 'manual') return id ? 'Diisi sendiri' : 'User-entered';
  if (evidence?.kind === 'estimate') return id ? 'Estimasi AI' : 'AI estimate';
  if (item.referenceId !== undefined) return 'USDA FoodData Central';
  return id ? 'Nilai tercatat' : 'Recorded value';
}

export function foodEvidenceDetail(item: FoodItem): string | undefined {
  const evidence = item.evidence;
  if (!evidence) return undefined;
  if (evidence.kind === 'reference') {
    return `${evidence.source} ${evidence.version} · ${evidence.code}${evidence.page ? ` · p. ${evidence.page}` : ''}`;
  }
  if (evidence.kind === 'catalog') return `${evidence.source} · ${evidence.code}`;
  if (evidence.kind === 'barcode') return `${evidence.source} · ${evidence.code}`;
  return undefined;
}

export function isReferenceItem(item: FoodItem): boolean {
  return item.evidence?.kind === 'reference' || item.referenceId !== undefined;
}

export const foodDetailOptions = ['portion', 'preparation', 'additions'] as const;
export type FoodDetail = typeof foodDetailOptions[number];

const detailQuestions = {
  id: {
    portion: 'Berapa berat porsi yang dimakan, atau kira-kira berapa sendok, potong, atau mangkuk?',
    preparation: 'Bagaimana makanan ini dimasak, misalnya digoreng dengan tepung, dibakar, atau direbus?',
    additions: 'Ada tambahan seperti saus, santan, minyak, gula, atau topping?'
  },
  en: {
    portion: 'How much did you eat in grams, or roughly how many spoonfuls, pieces, or bowls?',
    preparation: 'How was it prepared, for example breaded and fried, grilled, or boiled?',
    additions: 'Were there additions such as sauce, coconut milk, oil, sugar, or toppings?'
  }
} as const;

export function foodDetailQuestion(detail: FoodDetail, lang: Language): string {
  return detailQuestions[lang][detail];
}

export function specificFoodQuestion(text: string, lang: Language): string | undefined {
  const short = text.toLowerCase().trim().replace(/[.!?]+$/, '').replace(/^\d+(?:[.,]\d+)?\s*(?:g|gr|grm|grams?|ml)\s+/i, '')
    .replace(/\s+\d+(?:[.,]\d+)?\s*(?:g|gr|grm|grams?|ml)$/i, '').replace(/\s+/g, ' ');
  if (/^(?:nasi padang|nasi warteg|soto|bakso|gado[ -]gado|ketoprak)$/.test(short)) {
    return lang === 'id' ? 'Apa saja yang termasuk dalam porsimu, misalnya nasi, lauk, mi, atau saus?' :
      'What came with your serving, such as rice, sides, noodles, or sauce?';
  }
  if (/^(?:es teh|es teh manis|kopi susu|es kopi susu|es kopi susu gula aren)$/.test(short)) {
    return lang === 'id' ? 'Berapa ukuran minumannya dan apakah ada tambahan gula atau susu?' :
      'What size was the drink, and did it contain added sugar or milk?';
  }
  if (/^(?:ayam goreng|ayam tepung)$/.test(short)) {
    return lang === 'id' ? 'Ayamnya digoreng dengan tepung atau tanpa tepung?' : 'Was the chicken fried with or without breading?';
  }
  return undefined;
}
