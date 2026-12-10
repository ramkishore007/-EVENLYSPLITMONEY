import { useEffect, useRef } from 'react';
import { btnDanger, btnPrimary, btnSoft, cx, textMain, textMuted } from '../utils/ui';

/** Centered dialog with a scrim (same style as the prototype's Delete Account modal). */
export default function Modal({ open, onClose, title, titleClass, children, labelledBy = 'modal-title' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement;
    const el = ref.current && ref.current.querySelector('input, textarea, select, button');
    if (el) el.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose && onClose(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (prev && prev.focus) prev.focus();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-light-scrim/50 flex items-center justify-center p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={labelledBy} className="w-full max-w-sm rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-5 flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
        {title && <h2 id={labelledBy} className={cx('font-headline text-headline-md', titleClass || textMain)}>{title}</h2>}
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title, body, confirmLabel = 'Confirm', danger, busy, onConfirm, onCancel, children }) {
  return (
    <Modal open={open} onClose={onCancel} title={title} titleClass={danger ? 'text-light-error dark:text-dark-error' : undefined}>
      {body && <p className={cx('font-body text-body-sm', textMuted)}>{body}</p>}
      {children}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className={cx(btnSoft, 'flex-1 text-label-md')}>Cancel</button>
        <button type="button" disabled={busy} onClick={onConfirm} className={cx(danger ? btnDanger : btnPrimary, 'flex-1 text-label-md')}>
          {busy ? 'Please wait…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
