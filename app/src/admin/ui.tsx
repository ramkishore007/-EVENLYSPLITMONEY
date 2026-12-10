import { useEffect, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { errMsg } from '../services/http';
import { badge, card, cx, input, textMain, textMuted } from '../styles/ui';
import { ErrorState, Skeleton } from '../components/StateViews';

/** Load admin data with loading/error state; re-runs when deps change */
export function useAdminData<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fn().then((data) => alive && setState({ data, error: null, loading: false })).catch((e) => alive && setState({ data: null, error: errMsg(e), loading: false }));
    return () => { alive = false; };
  }, [...deps, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, reload: () => setTick((t) => t + 1) };
}

/** Debounced value for search boxes */
export function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => { const id = setTimeout(() => setV(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return v;
}

export function PageTitle({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className={cx('font-headline text-headline-lg', textMain)}>{title}</h1>
        {sub && <p className={cx('font-body text-body-md', textMuted)}>{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'success' | 'error' | 'pending' }) {
  const color = tone === 'success' ? 'text-success' : tone === 'error' ? 'text-light-error dark:text-dark-error' : tone === 'pending' ? 'text-pending' : textMain;
  return (
    <div className={cx(card, 'p-4 flex flex-col gap-1')}>
      <p className={cx('font-label text-label-md', textMuted)}>{label}</p>
      <p className={cx('font-headline text-headline-md tabular-nums', color)}>{value}</p>
      {sub && <p className={cx('font-body text-body-sm', textMuted)}>{sub}</p>}
    </div>
  );
}

const STATUS_TONE: Record<string, keyof typeof badge> = {
  active: 'success', confirmed: 'success', resolved: 'success', paid_out: 'success', routed: 'success', credited: 'success',
  invited: 'neutral', not_applicable: 'neutral', cancelled: 'neutral', disabled: 'neutral', deleted: 'neutral', left: 'neutral',
  initiated: 'pending', awaiting_confirmation: 'pending', pending: 'pending',
  suspended: 'error', disputed: 'error', failed: 'error',
};
export function Status({ value }: { value: string }) {
  return <span className={badge[STATUS_TONE[value] || 'neutral']}>{value.replace(/_/g, ' ')}</span>;
}

export interface Column<T> { key: string; header: string; render: (row: T) => ReactNode; className?: string }

/** Responsive table: a real table on tablet/desktop, stacked cards on phones */
export function DataTable<T>({ rows, columns, onRowClick, empty = 'Nothing found', rowKey }: { rows: T[]; columns: Column<T>[]; onRowClick?: (r: T) => void; empty?: string; rowKey: (r: T) => string }) {
  if (!rows.length) return <div className={cx(card, 'p-8 text-center font-body text-body-md', textMuted)}>{empty}</div>;
  return (
    <>
      <div className={cx(card, 'hidden md:block overflow-x-auto')}>
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant">
              {columns.map((c) => <th key={c.key} className={cx('px-4 py-3 font-label text-label-md whitespace-nowrap', textMuted, c.className)}>{c.header}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cx('border-b last:border-0 border-light-outline-variant dark:border-dark-outline-variant', onRowClick && 'cursor-pointer hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low')}>
                {columns.map((c) => <td key={c.key} className={cx('px-4 py-3 font-body text-body-md align-top', textMain, c.className)}>{c.render(r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="md:hidden flex flex-col gap-2">
        {rows.map((r) => (
          <div key={rowKey(r)} role={onRowClick ? 'button' : undefined} tabIndex={onRowClick ? 0 : undefined} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cx(card, 'p-3 flex flex-col gap-1')}>
            {columns.map((c) => (
              <div key={c.key} className="flex justify-between gap-3 font-body text-body-sm">
                <span className={textMuted}>{c.header}</span>
                <span className={cx('text-right', textMain)}>{c.render(r)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

export function Pager({ page, pages, total, onPage }: { page: number; pages: number; total: number; onPage: (p: number) => void }) {
  return (
    <div className={cx('flex items-center justify-between gap-2 font-body text-body-sm', textMuted)}>
      <span>{total.toLocaleString('en-IN')} result{total === 1 ? '' : 's'}</span>
      <div className="flex items-center gap-1">
        <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page" className="w-10 h-10 rounded-full flex items-center justify-center disabled:opacity-30 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"><ChevronLeft size={18} /></button>
        <span className="tabular-nums">Page {page} / {pages}</span>
        <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page" className="w-10 h-10 rounded-full flex items-center justify-center disabled:opacity-30 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"><ChevronRight size={18} /></button>
      </div>
    </div>
  );
}

export function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={cx(input, '!w-auto pl-3 pr-9 py-2')}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

export function FilterDate({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <input type="date" aria-label={label} title={label} value={value} onChange={(e) => onChange(e.target.value)} className={cx(input, '!w-auto px-3 py-2')} />;
}

/** Simple accessible bar chart (no chart library) */
export function BarChart({ data, format, label }: { data: { x: string; y: number }[]; format: (n: number) => string; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.y));
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className={cx('font-label text-label-md', textMuted)}>{label}</figcaption>
      <div className="flex items-end gap-[2px] h-36" role="img" aria-label={`${label}: total ${format(data.reduce((a, d) => a + d.y, 0))}`}>
        {data.map((d) => (
          <div key={d.x} className="flex-1 min-w-0 h-full flex flex-col justify-end group relative">
            <div className="rounded-t-sm bg-light-primary/80 dark:bg-dark-primary/80 group-hover:bg-light-primary dark:group-hover:bg-dark-primary" style={{ height: `${(d.y / max) * 100}%`, minHeight: d.y ? 2 : 0 }} />
            <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block whitespace-nowrap rounded bg-light-inverse-surface text-light-inverse-on-surface px-2 py-1 font-mono text-[11px] z-10">{d.x}: {format(d.y)}</span>
          </div>
        ))}
      </div>
      <div className={cx('flex justify-between font-mono text-[11px]', textMuted)}><span>{data[0]?.x}</span><span>{data[data.length - 1]?.x}</span></div>
    </figure>
  );
}

export function Loading({ error, reload }: { error: string | null; reload: () => void }) {
  return error ? <ErrorState message={error} onRetry={reload} /> : <Skeleton rows={4} />;
}

export const fmtDT = (d: string | null | undefined) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
