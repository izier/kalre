import type { ReactNode } from 'react';

export function BrandMark({
  href,
  size = 'md',
  showWordmark = true,
  label = 'kalre',
  onClick
}: {
  href?: string;
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  label?: string;
  onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const sizeClass = size === 'sm' ? 'ds-brand-mark--sm' : size === 'lg' ? 'ds-brand-mark--lg' : '';
  const content = (
    <>
      <span className="ds-brand-badge">
        <img src="/logo.png" alt="" className="ds-brand-logo-img" />
      </span>
      {showWordmark && <span className="ds-brand-wordmark">{label}</span>}
    </>
  );

  if (href) {
    return (
      <a className={`ds-brand-mark ${sizeClass}`} href={href} onClick={onClick} aria-label="Kalre">
        {content}
      </a>
    );
  }
  return <span className={`ds-brand-mark ${sizeClass}`}>{content}</span>;
}

/**
 * Clean ambient backdrop slot (Liquid Native v3.0).
 * Removes the retired synthetic logo grid and reserves `patternOverlay` for
 * a future Batik tessellation traced from the Kalre brand master.
 */
export function BrandBackdropSlot({
  children,
  className = '',
  patternOverlay
}: {
  children?: ReactNode;
  className?: string;
  patternOverlay?: ReactNode;
}) {
  return (
    <div className={`ds-backdrop-slot ${className}`.trim()}>
      <div className="ds-backdrop-ambient" aria-hidden="true">
        {patternOverlay}
      </div>
      {children}
    </div>
  );
}

export const BrandLatticeBackdrop = BrandBackdropSlot;
