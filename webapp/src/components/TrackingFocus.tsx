import type { DashboardPayload } from '../api/client';
import type { Language } from '../i18n/translations';
import type { TrackingMode } from '../../../backend/src/types/personalCoaching';
import { formatNumber } from '../utils/numberFormat';

export function TrackingFocus({ data, lang }: {
  mode?: TrackingMode;
  data: DashboardPayload;
  lang: Language;
  onOpenPlans?: () => void;
  onOpenMealCheck?: () => void;
}) {
  const id = lang === 'id';
  const { proteinEatenG, proteinTargetG } = data.selectedDateProgress;
  const pct = Math.min(100, Math.round((proteinEatenG / Math.max(1, proteinTargetG)) * 100));
  const label = id ? 'Protein hari ini' : 'Protein today';

  return (
    <section className="card coach-card">
      <div className="dashboard-card-heading" style={{ marginBottom: 6 }}>
        <h2>{label}</h2>
        <span className="section-meta">{pct}%</span>
      </div>
      <p className="focus-value">
        <strong>{formatNumber(proteinEatenG, lang)}</strong> / {formatNumber(proteinTargetG, lang)} g
      </p>
      <div
        className="kalre-meter"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={proteinTargetG}
        aria-valuenow={Math.round(proteinEatenG)}
      >
        <div className="kalre-meter-fill" style={{ width: `${pct}%` }} />
      </div>
    </section>
  );
}
