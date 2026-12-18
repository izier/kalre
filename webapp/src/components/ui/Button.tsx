import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'ink' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

function buildButtonClasses(variant: ButtonVariant, size: ButtonSize, fullWidth?: boolean, className = '') {
  const variantClass = `ds-btn--${variant}`;
  const sizeClass = size === 'md' ? '' : `ds-btn--${size}`;
  const fullClass = fullWidth ? 'ds-btn--full' : '';
  return ['ds-btn', variantClass, sizeClass, fullClass, className].filter(Boolean).join(' ');
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type={type}
      className={buildButtonClasses(variant, size, fullWidth, className)}
      {...rest}
    >
      {children}
    </button>
  );
}

export function LinkButton({
  variant = 'primary',
  size = 'md',
  fullWidth,
  className,
  children,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  children: ReactNode;
}) {
  return (
    <a className={buildButtonClasses(variant, size, fullWidth, className)} {...rest}>
      {children}
    </a>
  );
}

export function IconCircleButton({
  active,
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type={type}
      className={`ds-icon-circle${active ? ' is-active' : ''}${className ? ` ${className}` : ''}`}
      {...rest}
    >
      {children}
    </button>
  );
}
