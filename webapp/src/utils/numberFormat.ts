import type { Language } from '../i18n/translations';

const formatters = {
  id: new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }),
  en: new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
};

export function formatNumber(value: number, lang: Language): string {
  return formatters[lang].format(value);
}

export function formatRupiah(value: number, lang: Language): string {
  return new Intl.NumberFormat(lang === 'id' ? 'id-ID' : 'en-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(value);
}
