import type { ReactNode } from 'react';

export function KalreMarkGlyph({ size = 20 }: { size?: number }) {
  // Twin-arc geometric K mark inspired by the mini brand kit
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="6.2" height="18" rx="3.1" fill="currentColor" />
      <path d="M11 11.5C11 7.2 14.5 3.6 19.2 3.2C19.9 3.1 20.5 3.7 20.5 4.4V6.2C20.5 8.8 18.6 11 16 11.5H11Z" fill="currentColor" />
      <path d="M11 12.5H16C18.6 13 20.5 15.2 20.5 17.8V19.6C20.5 20.3 19.9 20.9 19.2 20.8C14.5 20.4 11 16.8 11 12.5Z" fill="currentColor" />
    </svg>
  );
}

export function BrandMark({
  href,
  size = 'md',
  showWordmark = true,
  label = 'kalre'
}: {
  href?: string;
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  label?: string;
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
      <a className={`ds-brand-mark ${sizeClass}`} href={href} aria-label="Kalre">
        {content}
      </a>
    );
  }
  return <span className={`ds-brand-mark ${sizeClass}`}>{content}</span>;
}

export function BrandLatticeBackdrop({
  children,
  className = ''
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`ds-lattice-wrap ${className}`.trim()}>
      <svg className="ds-lattice-backdrop" width="100%" height="100%" aria-hidden="true">
        <defs>
          <pattern id="kalre-lattice-pattern" width="72" height="72" patternUnits="userSpaceOnUse">
            <rect x="6" y="10" width="12" height="52" rx="6" fill="currentColor" />
            <path d="M22 35C22 21 33 11 47 10V21C47 29 40 35 32 35H22Z" fill="currentColor" />
            <path d="M22 37H32C40 37 47 43 47 51V62C33 61 22 51 22 37Z" fill="currentColor" />
            <circle cx="59" cy="36" r="6" fill="currentColor" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#kalre-lattice-pattern)" />
      </svg>
      {children}
    </div>
  );
}
