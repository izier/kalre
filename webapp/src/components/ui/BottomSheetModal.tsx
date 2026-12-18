import { X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { IconCircleButton } from './Button';

const SHEET_CLOSE_MS = 240;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function BottomSheetModal({
  open,
  onClose,
  title,
  closeLabel = 'Close',
  children
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel?: string;
  children: ReactNode;
}) {
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(open);

  useEffect(() => {
    if (open) {
      setRendered(true);
      if (prefersReducedMotion()) {
        setVisible(true);
        return;
      }
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setVisible(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    setVisible(false);
    if (!rendered) return;
    if (prefersReducedMotion()) {
      setRendered(false);
      return;
    }
    const timer = window.setTimeout(() => setRendered(false), SHEET_CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!rendered) return null;

  return (
    <div
      className={`ds-sheet-backdrop${visible ? ' is-open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div className="ds-sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="ds-sheet-handle" aria-hidden="true" />
        <div className="ds-sheet-head">
          <h2 className="ds-sheet-title">{title}</h2>
          <IconCircleButton onClick={onClose} aria-label={closeLabel}>
            <X size={18} aria-hidden="true" />
          </IconCircleButton>
        </div>
        {children}
      </div>
    </div>
  );
}
