import { useMemo, useState } from 'react';
import { Search, SearchX } from 'lucide-react';
import { Activity as ActivityApi } from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { useSettings } from '../context/SettingsContext';
import ExpenseCard from '../components/ExpenseCard';
import { ErrorState, Skeleton } from '../components/StateViews';
import { card, chipActive, chipIdle, cx, label, pageMain, textMain, textMuted } from '../styles/ui';
import { dayLabel, toISODate } from '../utils/date';

const FILTERS = [
  ['all', 'All'],
  ['pending', 'Pending'],
  ['awaiting', 'Awaiting'],
  ['settled', 'Settled'],
  ['disputed', 'Disputed'],
];

/** VIEW 3: Activity – search, filter chips, grouped by date; updates live */
export default function Activity() {
  const { t } = useSettings();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const { data, loading, error, reload } = useAsync(() => ActivityApi.list(), []);

  const groups = useMemo(() => {
    if (!data) return [];
    const needle = q.trim().toLowerCase();
    const items = data.items.filter((it) => {
      if (filter !== 'all' && it.bucket !== filter) return false;
      if (!needle) return true;
      const hay = [it.title, it.groupName, it.notes, it.category, it.paidBy && it.paidBy.name, it.from && it.from.name, it.to && it.to.name, it.utr].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(needle);
    });
    const byDay = new Map<string, { label: string; items: typeof items }>();
    items.forEach((it) => {
      const k = toISODate(it.date);
      if (!byDay.has(k)) byDay.set(k, { label: dayLabel(it.date), items: [] });
      byDay.get(k)!.items.push(it);
    });
    return [...byDay.values()];
  }, [data, q, filter]);

  return (
    <main className={pageMain}>
      <div className="flex flex-col gap-1">
        <label htmlFor="activitySearch" className={label}>{t('Search expenses')}</label>
        <div className="relative">
          <Search size={18} className={cx('absolute left-3.5 top-1/2 -translate-y-1/2', textMuted)} aria-hidden="true" />
          <input id="activitySearch" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title, group, or person..." className={cx('w-full min-h-[44px] rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant pl-10 pr-4 py-2.5 font-body text-body-md', textMain)} />
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter activity">
        {FILTERS.map(([k, l]) => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={filter === k ? chipActive : chipIdle}>{t(l)}</button>
        ))}
      </div>

      {loading && !data && <Skeleton rows={4} />}
      {error && <ErrorState title="Couldn't load activity" message={error} onRetry={reload} />}

      {data && groups.length > 0 && (
        <div className="flex flex-col gap-4">
          {groups.map((g) => (
            <div key={g.label} className="flex flex-col gap-2.5">
              <h2 className={cx('font-mono text-mono-md uppercase tracking-wide', textMuted)}>{g.label}</h2>
              {g.items.map((it) => <ExpenseCard key={`${it.kind}-${it.id}`} item={it} />)}
            </div>
          ))}
        </div>
      )}

      {data && groups.length === 0 && (
        <div className={cx(card, 'p-8 text-center flex flex-col items-center gap-2')}>
          <SearchX size={28} className={textMuted} aria-hidden="true" />
          <p className={cx('font-title text-title-md', textMain)}>{data.items.length ? 'No matching expenses' : 'No activity yet'}</p>
          <p className={cx('font-body text-body-sm', textMuted)}>{data.items.length ? 'Try clearing your search or choosing "All".' : 'Expenses and payments from your groups will show up here.'}</p>
        </div>
      )}
    </main>
  );
}
