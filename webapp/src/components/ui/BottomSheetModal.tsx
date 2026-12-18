import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { IconCircleButton } from './Button';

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
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="ds-sheet-backdrop" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="ds-sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="ds-sheet-handle" aria-hidden="true" />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em', margin: 0 }}>{title}</h2>
          <IconCircleButton onClick={onClose} aria-label={closeLabel}>
            <X size={18} aria-hidden="true" />
          </IconCircleButton>
        </div>
        {children}
      </div>
    </div>
  );
}
