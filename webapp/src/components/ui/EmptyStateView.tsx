import type { ReactNode } from 'react';
import { BrandLatticeBackdrop } from './BrandMark';

export function EmptyStateView({
  icon,
  title,
  subtitle,
  action
}: {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <BrandLatticeBackdrop className="ds-empty-state">
      <div className="ds-empty-icon">{icon}</div>
      <h2 style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.025em', margin: 0 }}>{title}</h2>
      {subtitle && <p style={{ maxWidth: '42ch', color: 'var(--muted)', fontSize: 14.5, margin: 0 }}>{subtitle}</p>}
      {action && <div style={{ marginTop: 4 }}>{action}</div>}
    </BrandLatticeBackdrop>
  );
}

export function StatusBanner({
  tone = 'info',
  role,
  children,
  action
}: {
  tone?: 'info' | 'error' | 'success';
  role?: 'alert' | 'status';
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      role={role ?? (tone === 'error' ? 'alert' : 'status')}
      className={`ds-status-banner ds-status-banner--${tone}`}
    >
      <div style={{ minWidth: 0, flex: 1 }}>{children}</div>
      {action}
    </div>
  );
}
