import type { ReactNode } from 'react';

export function MetricTile({
  label,
  value,
  sublabel,
  className = ''
}: {
  label: ReactNode;
  value: ReactNode;
  sublabel?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`ds-metric-tile ${className}`.trim()}>
      <span className="ds-metric-label">{label}</span>
      <strong className="ds-metric-value">{value}</strong>
      {sublabel && <span className="ds-metric-sub">{sublabel}</span>}
    </div>
  );
}

export function MacroProgressBar({
  label,
  valueLabel,
  ratio,
  color = 'var(--brand-orange)'
}: {
  label: string;
  valueLabel: string;
  ratio: number;
  color?: string;
}) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  return (
    <div className="ds-macro-bar">
      <div className="ds-macro-bar-head">
        <span>{label}</span>
        <strong>{valueLabel}</strong>
      </div>
      <div className="ds-macro-track" aria-hidden="true">
        <div className="ds-macro-fill" style={{ width: `${Math.round(clamped * 100)}%`, background: color }} />
      </div>
    </div>
  );
}
