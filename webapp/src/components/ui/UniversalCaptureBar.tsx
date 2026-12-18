import { ArrowUp, Camera } from 'lucide-react';
import type { FormEvent, RefObject } from 'react';
import { IconCircleButton } from './Button';

export function UniversalCaptureBar({
  value,
  onChange,
  onSubmit,
  placeholder,
  submitLabel,
  cameraLabel,
  onCameraClick,
  busy = false,
  inputRef,
  className = ''
}: {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  placeholder: string;
  submitLabel: string;
  cameraLabel?: string;
  onCameraClick?: () => void;
  busy?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
  className?: string;
}) {
  return (
    <form className={`ds-capture-bar ${className}`.trim()} onSubmit={onSubmit}>
      <input
        ref={inputRef}
        className="ds-capture-input"
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        disabled={busy}
      />
      {onCameraClick && (
        <IconCircleButton
          aria-label={cameraLabel ?? 'Photo'}
          title={cameraLabel ?? 'Photo'}
          onClick={onCameraClick}
          disabled={busy}
        >
          <Camera size={18} aria-hidden="true" />
        </IconCircleButton>
      )}
      <button
        type="submit"
        className="ds-icon-circle"
        style={{ background: 'var(--brand-orange)', color: '#09090b', borderColor: 'transparent' }}
        aria-label={submitLabel}
        title={submitLabel}
        disabled={busy || !value.trim()}
      >
        <ArrowUp size={18} aria-hidden="true" />
      </button>
    </form>
  );
}
