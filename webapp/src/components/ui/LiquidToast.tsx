import { useEffect, useState } from 'react';
import { CheckCircle2, Info, XCircle } from 'lucide-react';

export type ToastTone = 'info' | 'success' | 'error';

export function LiquidToast({
  open,
  message,
  tone = 'info',
  durationMs = 3000,
  onClose
}: {
  open: boolean;
  message: string;
  tone?: ToastTone;
  durationMs?: number;
  onClose: () => void;
}) {
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(open);

  useEffect(() => {
    if (open) {
      setRendered(true);
      const reduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        setVisible(true);
      } else {
        const raf = requestAnimationFrame(() => setVisible(true));
        const timer = window.setTimeout(onClose, durationMs);
        return () => {
          cancelAnimationFrame(raf);
          window.clearTimeout(timer);
        };
      }
      const timer = window.setTimeout(onClose, durationMs);
      return () => window.clearTimeout(timer);
    }

    setVisible(false);
    if (!rendered) return;
    const timer = window.setTimeout(() => setRendered(false), 200);
    return () => window.clearTimeout(timer);
  }, [open, durationMs, onClose, rendered]);

  if (!rendered) return null;

  const Icon = tone === 'success' ? CheckCircle2 : tone === 'error' ? XCircle : Info;

  return (
    <div className="ds-toast-anchor" role="status" aria-live="polite">
      <button
        type="button"
        className={`ds-toast ds-toast--${tone}${visible ? ' is-open' : ''}`}
        onClick={onClose}
      >
        <Icon size={17} aria-hidden="true" />
        <span>{message}</span>
      </button>
    </div>
  );
}
