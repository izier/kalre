import type { Language } from './translations';

const sources = {
  trial: { id: 'Uji coba gratis', en: 'Free trial' },
  manual: { id: 'Akses manual', en: 'Manual grant' },
  request: { id: 'Permintaan disetujui', en: 'Approved request' },
  stars: { id: 'Telegram Stars', en: 'Telegram Stars' },
  iap: { id: 'Toko aplikasi', en: 'App store' }
};

export function accessSourceLabel(source: string | null | undefined, lang: Language) {
  return source && Object.hasOwn(sources, source) ? sources[source as keyof typeof sources][lang]
    : lang === 'id' ? 'Tidak diketahui' : 'Unknown';
}

export function storeReceiptStatus(status: string, lang: Language) {
  const labels = {
    active: ['Aktif', 'Active'], grace: ['Masa tenggang', 'Grace period'], canceled: ['Dibatalkan', 'Canceled'],
    refunded: ['Dana dikembalikan', 'Refunded'], expired: ['Kedaluwarsa', 'Expired']
  } as const;
  return Object.hasOwn(labels, status) ? labels[status as keyof typeof labels][lang === 'id' ? 0 : 1]
    : lang === 'id' ? 'Tidak diketahui' : 'Unknown';
}

export function accountSettingsHref(pane: 'account' | 'membership', returnToMembership = false) {
  const url = new URL(location.href);
  url.searchParams.set('tab', pane);
  if (returnToMembership) url.searchParams.set('from', 'membership');
  else url.searchParams.delete('from');
  return url.pathname + url.search + (url.hash === '#history-title' ? '' : url.hash);
}
