import type { HTMLAttributes, ReactNode } from 'react';

export function SurfaceCard({
  variant = 'default',
  interactive = false,
  className = '',
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & {
  variant?: 'default' | 'stage' | 'muted';
  interactive?: boolean;
  children: ReactNode;
}) {
  const classes = [
    'ds-card',
    variant === 'stage' ? 'ds-card--stage' : variant === 'muted' ? 'ds-card--muted' : '',
    interactive ? 'ds-card--interactive' : '',
    className
  ].filter(Boolean).join(' ');

  return (
    <div className={classes} {...rest}>
      {children}
    </div>
  );
}
