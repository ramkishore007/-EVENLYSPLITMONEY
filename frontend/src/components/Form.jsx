import { cx, input, label as labelCls, textError } from '../utils/ui';

/** Label + control + error message, matching the prototype's form layout */
export function Field({ label, htmlFor, error, hint, children, className = '' }) {
  return (
    <div className={cx('flex flex-col gap-1', className)}>
      {label && (
        <label htmlFor={htmlFor} className={labelCls}>
          {label}
        </label>
      )}
      {children}
      {hint && !error && <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{hint}</p>}
      {error && <p role="alert" className={cx('font-body text-body-sm', textError)}>{error}</p>}
    </div>
  );
}

export function Input({ className = '', invalid, ...props }) {
  return <input aria-invalid={invalid || undefined} className={cx(input, invalid && '!border-light-error dark:!border-dark-error', className)} {...props} />;
}

export function Select({ className = '', children, ...props }) {
  return (
    <select className={cx(input, 'pl-3 pr-9 py-2 truncate', className)} {...props}>
      {children}
    </select>
  );
}
