import { useEffect, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Footprints, Scale, Utensils } from 'lucide-react';
import { api, type HistoryPayload } from '../api/client';
import type { Language } from '../i18n/translations';
import { activityDurationLabel } from '../i18n/labels';
import { formatDisplayDate, shiftDateKey } from '../utils/dateFormat';
import { formatNumber } from '../utils/numberFormat';
import { CoachingSettings } from './CoachingSettings';

export function ReadOnlyHistory({ lang }: { lang: Language }) {
  const id = lang === 'id';
  const [end, setEnd] = useState<string>();
  const [latest, setLatest] = useState<string>();
  const [history, setHistory] = useState<HistoryPayload>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void api.getHistory(undefined, end, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      setHistory(data);
      if (!end) setLatest(data.end);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [end, retry]);

  const change = (date?: string) => { setHistory(undefined); setError(false); setEnd(date); };
  const kcalUnit = id ? 'kkal' : 'kcal';
  const rows = history ? [
    ...history.foodLogs.map((log) => ({ key: `food-${log.id}`, date: log.dateKey, Icon: Utensils,
      title: log.items.map((item) => item.name).join(', ') || (id ? 'Makanan' : 'Meal'),
      value: `${formatNumber(log.totals.calories, lang)} ${kcalUnit} · ${formatNumber(log.totals.proteinG, lang)} g protein` })),
    ...history.activityLogs.map((log) => ({ key: `activity-${log.id}`, date: log.dateKey, Icon: Footprints, title: log.name,
      value: `${activityDurationLabel(log, lang)} · ${formatNumber(log.caloriesBurned, lang)} ${kcalUnit}` })),
    ...(history.weightLogs ?? []).map((log) => ({ key: `weight-${log.dateKey}`, date: log.dateKey, Icon: Scale,
      title: id ? 'Berat badan' : 'Weigh-in', value: `${formatNumber(log.weightKg, lang)} kg` }))
  ].sort((a, b) => b.date.localeCompare(a.date)) : [];

  return <section className="card read-only-history" aria-labelledby="history-title">
    <h2 id="history-title" tabIndex={-1}>{id ? 'Riwayatmu' : 'Your history'}</h2>
    {error ? <p role="alert">{id ? 'Riwayat belum termuat.' : 'Could not load your history.'} <button className="btn btn-secondary" type="button" onClick={() => { setError(false); setRetry((n) => n + 1); }}>{id ? 'Coba lagi' : 'Try again'}</button></p>
      : !history ? <p role="status">{id ? 'Memuat riwayat…' : 'Loading history…'}</p> : <>
        <div className="history-period">
          <button className="pill-btn" type="button" aria-label={id ? '30 hari sebelumnya' : 'Previous 30 days'} onClick={() => change(shiftDateKey(history.start, -1))}><ChevronLeft size={17} /></button>
          <p>{history.start} – {history.end}</p>
          <button className="pill-btn" type="button" disabled={!latest || history.end >= latest} aria-label={id ? '30 hari berikutnya' : 'Next 30 days'} onClick={() => {
            const next = shiftDateKey(history.end, 30);
            change(latest && next < latest ? next : undefined);
          }}><ChevronRight size={17} /></button>
        </div>
        {rows.length ? <ul>{rows.map(({ key, date, Icon, title, value }) => <li key={key}>
          <Icon size={18} aria-hidden="true" /><div><strong>{title}</strong><span className="muted">{formatDisplayDate(date, lang, latest ?? history.end)} · {value}</span></div>
        </li>)}</ul> : <p className="muted">{id ? 'Belum ada catatan pada periode ini.' : 'No entries in this period.'}</p>}
      </>}
    <div className="meal-tools-disclosure">
      <button type="button" className="disclosure-btn" aria-expanded={showSettings} onClick={() => setShowSettings((v) => !v)}>
        <span>{id ? 'Privasi dan pengingat' : 'Privacy and reminders'}</span>
        <ChevronDown size={16} className={showSettings ? 'is-open' : ''} aria-hidden="true" />
      </button>
      {showSettings && <CoachingSettings lang={lang} privacyOnly />}
    </div>
  </section>;
}
