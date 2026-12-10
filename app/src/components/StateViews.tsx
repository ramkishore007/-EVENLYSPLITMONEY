import type { ReactNode } from 'react';
import { CloudOff, Loader2, type LucideIcon } from 'lucide-react';
import { btnPrimary, card, cx, textMain, textMuted } from '../styles/ui';
import { useSettings } from '../context/SettingsContext';

/** Loading skeleton cards (prototype's animate-pulse placeholders) */
export function Skeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-4 animate-pulse flex flex-col gap-2">
          <div className="h-4 w-36 rounded bg-light-surface-container dark:bg-dark-surface-container" />
          <div className="h-3 w-48 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low" />
        </div>
      ))}
    </div>
  );
}

export function ErrorState({ title = "Couldn't load this", message, onRetry }: { title?: string; message?: string | null; onRetry?: () => void }) {
  const { t } = useSettings();
  return (
    <div role="alert" className="rounded-xl bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container p-5 text-center flex flex-col items-center gap-3">
      <CloudOff size={28} aria-hidden="true" />
      <p className="font-title text-title-md">{title}</p>
      {message && <p className="font-body text-body-sm">{message}</p>}
      {onRetry && <button type="button" onClick={onRetry} className={cx(btnPrimary, 'px-5 py-2.5 text-label-md')}>{t('Retry')}</button>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, body, children }: { icon?: LucideIcon; title: string; body?: string; children?: ReactNode }) {
  return (
    <div className={cx(card, 'p-8 text-center flex flex-col items-center gap-3')}>
      {Icon && (
        <div className="w-12 h-12 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low flex items-center justify-center">
          <Icon size={24} className="text-light-primary dark:text-dark-primary" aria-hidden="true" />
        </div>
      )}
      <h2 className={cx('font-headline text-headline-md', textMain)}>{title}</h2>
      {body && <p className={cx('font-body text-body-sm', textMuted)}>{body}</p>}
      {children}
    </div>
  );
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <Loader2 size={size} className="animate-spin" aria-hidden="true" />;
}

export function PageLoader() {
  return (
    <div className="flex-1 flex items-center justify-center py-16 text-light-on-surface-variant dark:text-dark-on-surface-variant">
      <Spinner size={24} />
    </div>
  );
}
