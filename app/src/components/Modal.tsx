import { useEffect, useRef, type ReactNode } from 'react';
import { btnDanger, btnPrimary, btnSoft, cx, textMain, textMuted } from '../styles/ui';

interface ModalProps { open: boolean; onClose?: () => void; title?: string; titleClass?: string; children?: ReactNode }

/**
 * Reusable dialog. Mobile: bottom sheet (native feel). Tablet/desktop: centred dialog
 * (the prototype's Delete Account modal style).
 */
export default function Modal({ open, onClose, title, titleClass, children }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input, textarea, select, button')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-light-scrim/50 flex items-end sm:items-center justify-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="modal-title" className="w-full sm:max-w-sm rounded-t-xl sm:rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
        {title && <h2 id="modal-title" className={cx('font-headline text-headline-md', titleClass || textMain)}>{title}</h2>}
        {children}
      </div>
    </div>
  );
}

interface ConfirmProps { open: boolean; title: string; body?: string; confirmLabel?: string; danger?: boolean; busy?: boolean; onConfirm: () => void; onCancel: () => void; children?: ReactNode }

export function ConfirmDialog({ open, title, body, confirmLabel = 'Confirm', danger, busy, onConfirm, onCancel, children }: ConfirmProps) {
  return (
    <Modal open={open} onClose={onCancel} title={title} titleClass={danger ? 'text-light-error dark:text-dark-error' : undefined}>
      {body && <p className={cx('font-body text-body-sm', textMuted)}>{body}</p>}
      {children}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className={cx(btnSoft, 'flex-1 text-label-md')}>Cancel</button>
        <button type="button" disabled={busy} onClick={onConfirm} className={cx(danger ? btnDanger : btnPrimary, 'flex-1 text-label-md')}>{busy ? 'Please wait…' : confirmLabel}</button>
      </div>
    </Modal>
  );
}
