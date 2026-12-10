import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';
import { cx, input, label as labelCls, textError } from '../styles/ui';

/** Label + control + hint/error, matching the prototype's form layout */
export function Field({ label, htmlFor, error, hint, children, className = '' }: { label?: ReactNode; htmlFor?: string; error?: string | null; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx('flex flex-col gap-1', className)}>
      {label && <label htmlFor={htmlFor} className={labelCls}>{label}</label>}
      {children}
      {hint && !error && <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{hint}</p>}
      {error && <p role="alert" className={cx('font-body text-body-sm', textError)}>{error}</p>}
    </div>
  );
}

export function Input({ className = '', invalid, ...props }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input aria-invalid={invalid || undefined} className={cx(input, invalid && '!border-light-error dark:!border-dark-error', className)} {...props} />;
}

export function Select({ className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cx(input, 'pl-3 pr-9 py-2 truncate', className)} {...props}>{children}</select>;
}
