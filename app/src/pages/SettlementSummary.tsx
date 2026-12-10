import { useNavigate } from 'react-router-dom';
import { Scale } from 'lucide-react';
import { Groups } from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { useUser } from '../context/AuthContext';
import type { PublicUser } from '../types/api';
import { useSettings } from '../context/SettingsContext';
import { usePageMeta } from '../context/PageContext';
import GroupPicker, { useSelectedGroup } from '../components/GroupPicker';
import StatusBadge from '../components/StatusBadge';
import { EmptyState, ErrorState, Skeleton } from '../components/StateViews';
import { inr } from '../utils/money';
import { fmtDate } from '../utils/date';
import { btnPrimary, card, cx, pageMain, textMain, textMuted } from '../styles/ui';

/** TASK VIEW 11: Settlement summary – simplified "who pays whom" + settlement history log */
export default function SettlementSummary() {
  const navigate = useNavigate();
  const user = useUser();
  const { t } = useSettings();
  const { groups, selected, select } = useSelectedGroup();
  const { data, loading, error, reload } = useAsync(() => (selected ? Groups.summary(selected) : Promise.resolve(null)), [selected]);
  usePageMeta(t('Settlement Summary'), data ? data.group.name : '');
  const name = (u: PublicUser) => (u.id === user.id ? `${u.name} (You)` : u.name);

  if (groups.data && groups.data.groups.length === 0) return <main className={pageMain}><EmptyState icon={Scale} title="No groups yet" body="Create a group to start splitting." /></main>;

  return (
    <main className={pageMain}>
      <GroupPicker groups={groups.data && groups.data.groups} selected={selected} onSelect={select} />
      {error && <ErrorState message={error} onRetry={reload} />}
      {(loading || !data) && !error && <Skeleton rows={3} />}
      {data && (
        <>
          <div className={cx(card, 'p-4 flex items-center justify-between')}>
            <div>
              <p className={cx('font-body text-body-sm', textMuted)}>Total group expenses</p>
              <p className={cx('font-display text-display-lg-mobile tabular-nums', textMain)}>{inr(data.totalSpentPaise)}</p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low font-mono text-label-sm text-light-primary dark:text-dark-primary" title="Direct debts → simplified transfers">
              {data.naiveTransactionCount} → {data.simplifiedTransactionCount} txns
            </span>
          </div>

          <div className={cx(card, 'p-4 flex flex-col gap-2')}>
            {data.plan.length === 0 && <p className={cx('font-body text-body-md', textMain)}>Everyone in {data.group.name} is settled up 🎉</p>}
            {data.plan.map((e) => {
              const mine = e.from.id === user.id;
              const toMe = e.to.id === user.id;
              const text = `${name(e.from)} → ${name(e.to)}: ${toMe ? '+' : ''}${inr(e.amountPaise)}`;
              return e.inflightStatus ? (
                <p key={`${e.from.id}-${e.to.id}`} className="font-body text-body-md text-on-pending-container bg-pending-container px-3 py-2 rounded-md">
                  {text} ({e.inflightStatus === 'disputed' ? 'Disputed' : `Awaiting confirmation · ${inr(e.inflightAmountPaise)}`})
                </p>
              ) : (
                <div key={`${e.from.id}-${e.to.id}`} className="flex items-center justify-between gap-2">
                  <p className={cx('font-body text-body-md', textMain)}>{text}</p>
                  {mine && <button type="button" onClick={() => navigate(`/settle?group=${data.group.id}&to=${e.to.id}&amount=${e.amountPaise}`)} className={cx(btnPrimary, 'px-3 py-1.5 text-label-sm')}>Pay</button>}
                </div>
              );
            })}
          </div>

          <h2 className={cx('font-mono text-mono-md uppercase tracking-wide pt-1', textMuted)}>Settlement log</h2>
          {data.history.length === 0 && <p className={cx('font-body text-body-sm', textMuted)}>No confirmed settlements yet.</p>}
          {data.history.map((s) => (
            <article key={s.id} className={cx(card, 'p-4 flex items-center justify-between gap-3')}>
              <div>
                <h3 className={cx('font-title text-title-md', textMain)}>{name(s.from)} → {name(s.to)}</h3>
                <p className={cx('font-body text-body-sm', textMuted)}>{inr(s.amountPaise, { decimals: true })} · {fmtDate(s.settledAt)}{s.note ? ` · “${s.note}”` : ''}</p>
              </div>
              <StatusBadge status={s.kind} />
            </article>
          ))}
        </>
      )}
    </main>
  );
}
