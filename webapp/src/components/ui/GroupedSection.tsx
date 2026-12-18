import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

export function GroupedSection({
  title,
  children,
  className = ''
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`ds-grouped-wrap ${className}`.trim()}>
      {title && <h2 className="ds-grouped-label">{title}</h2>}
      <div className="ds-grouped-list">{children}</div>
    </section>
  );
}

export function ListRow({
  icon,
  iconTone = 'brand',
  title,
  subtitle,
  trailing,
  showChevron,
  onClick,
  className = ''
}: {
  icon?: ReactNode;
  iconTone?: 'brand' | 'neutral';
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  showChevron?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const inner = (
    <>
      <span className="ds-list-row-left">
        {icon && (
          <span className={`ds-squircle-icon${iconTone === 'neutral' ? ' ds-squircle-icon--neutral' : ''}`}>
            {icon}
          </span>
        )}
        <span className="ds-list-row-text">
          <span className="ds-list-row-title">{title}</span>
          {subtitle && <span className="ds-list-row-sub">{subtitle}</span>}
        </span>
      </span>
      {(trailing || showChevron) && (
        <span className="ds-list-row-right">
          {trailing}
          {showChevron && <ChevronRight size={16} aria-hidden="true" />}
        </span>
      )}
    </>
  );

  if (onClick) {
    return (
      <button type="button" className={`ds-list-row ${className}`.trim()} onClick={onClick}>
        {inner}
      </button>
    );
  }
  return <div className={`ds-list-row ${className}`.trim()}>{inner}</div>;
}
