import type { ReactNode } from 'react';

export interface FilterChipOption<T extends string> {
  value: T;
  label: ReactNode;
  count?: number;
}

export function FilterChipBar<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = ''
}: {
  options: readonly FilterChipOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div className={`ds-chip-bar ${className}`.trim()} role="group" aria-label={ariaLabel}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            className={`ds-chip${active ? ' is-active' : ''}`}
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
          >
            <span>{opt.label}</span>
            {opt.count !== undefined && <span className="tabular-nums">({opt.count})</span>}
          </button>
        );
      })}
    </div>
  );
}
