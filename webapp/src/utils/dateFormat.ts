import type { Language } from '../i18n/translations';

export function shiftDateKey(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

/**
 * Returns the 7 dateKeys (Monday -> Sunday) for the week containing `dateKey`.
 */
export function getWeekMondayToSunday(dateKey: string): string[] {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const jsDay = dt.getUTCDay(); // 0=Sun..6=Sat
  const offsetFromMonday = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = shiftDateKey(dateKey, offsetFromMonday);
  return Array.from({ length: 7 }, (_, i) => shiftDateKey(monday, i));
}

export function shortWeekday(dateKey: string, lang: Language): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
    weekday: 'short',
    timeZone: 'UTC'
  }).format(dt);
}

export function longWeekday(dateKey: string, lang: Language): string {
  return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', { weekday: 'long', timeZone: 'UTC' })
    .format(new Date(`${dateKey}T00:00:00Z`));
}

export function formatDisplayDate(
  dateKey: string,
  lang: Language,
  todayKey?: string
): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const formatted = new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(dt);

  if (todayKey && dateKey === todayKey) {
    return `${lang === 'id' ? 'Hari ini' : 'Today'}, ${formatted.replace(/^[^,]+,\s*/, '')}`;
  }
  return formatted;
}

export function formatShortDate(dateKey: string, lang: Language): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC'
  }).format(dt);
}

export function formatMonthYear(dateKey: string, lang: Language): string {
  return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${dateKey}T00:00:00Z`));
}

export function formatDateRange(startKey: string, endKey: string, lang: Language): string {
  const [y, m, d] = endKey.split('-').map(Number);
  const endDt = new Date(Date.UTC(y, m - 1, d));
  const year = endDt.getUTCFullYear();
  return `${formatShortDate(startKey, lang)} – ${formatShortDate(endKey, lang)} ${year}`;
}
