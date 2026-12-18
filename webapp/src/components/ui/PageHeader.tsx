import type { ReactNode } from 'react';

export function PageHeader({
  leading,
  eyebrow,
  title,
  subtitle,
  actions
}: {
  leading?: ReactNode;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="ds-page-header">
      <div className="ds-page-header-left">
        {leading && <div className="ds-page-leading">{leading}</div>}
        <div className="ds-page-header-titles">
          {eyebrow && <span className="ds-page-eyebrow">{eyebrow}</span>}
          <h1 className="ds-page-title">{title}</h1>
          {subtitle && <p className="ds-page-subtitle">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="ds-page-actions">{actions}</div>}
    </header>
  );
}
