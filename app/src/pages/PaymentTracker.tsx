import { useNavigate } from 'react-router-dom';
import { ListChecks } from 'lucide-react';
import { Groups } from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { useUser } from '../context/AuthContext';
import type { PublicUser } from '../types/api';
import { useSettings } from '../context/SettingsContext';
import { usePageMeta } from '../context/PageContext';
import GroupPicker, { useSelectedGroup } from '../components/GroupPicker';
import StatusBadge from '../components/StatusBadge';
import Avatar from '../components/Avatar';
import { EmptyState, ErrorState, Skeleton } from '../components/StateViews';
import { inr } from '../utils/money';
import { fmtShort } from '../utils/date';
import { btnPrimary, card, cx, pageMain, textMain, textMuted } from '../styles/ui';

const STEPS = ['pending', 'initiated', 'awaiting_confirmation', 'confirmed'];

/** Feature 5: Pending Payment Tracker – member-wise breakdown, status pipeline, references & history */
export default function PaymentTracker() {
  const navigate = useNavigate();
  const user = useUser();
  const { t } = useSettings();
  const { groups, selected, select } = useSelectedGroup();
  const { data, loading, error, reload } = useAsync(() => (selected ? Groups.tracker(selected) : Promise.resolve(null)), [selected]);
  usePageMeta(t('Payment Tracker'), data ? data.group.name : '');
  const nm = (u: PublicUser | null | undefined) => (u && u.id === user.id ? 'You' : u ? u.name : '—');

  if (groups.data && groups.data.groups.length === 0) return <main className={pageMain}><EmptyState icon={ListChecks} title="No groups yet" body="Create a group to start tracking payments." /></main>;

  return (
    <main className={pageMain}>
      <GroupPicker groups={groups.data && groups.data.groups} selected={selected} onSelect={select} />
      {error && <ErrorState message={error} onRetry={reload} />}
      {(loading || !data) && !error && <Skeleton rows={3} />}
      {data && (
        <>
          <div className={cx(card, 'p-4 flex items-center justify-between')}>
            <div>
              <p className={cx('font-body text-body-sm', textMuted)}>Total outstanding in group</p>
              <p className={cx('font-display text-display-lg-mobile tabular-nums', data.totalOutstandingPaise ? 'text-light-error dark:text-dark-error' : 'text-success')}>{inr(data.totalOutstandingPaise)}</p>
            </div>
            <span className={cx('font-mono text-label-sm', textMuted)}>{data.edges.length} open</span>
          </div>

          {/* Member-wise breakdown */}
          <div className={cx(card, 'p-4 flex flex-col gap-2')}>
            <h2 className={cx('font-title text-title-md', textMain)}>Member-wise breakdown</h2>
            <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-2 items-center">
              <span className={cx('font-label text-label-sm', textMuted)}>Member</span>
              <span className={cx('font-label text-label-sm text-right', textMuted)}>Owes</span>
              <span className={cx('font-label text-label-sm text-right', textMuted)}>Receives</span>
              {data.members.map((m) => (
                <div key={m.user.id} className="contents">
                  <span className={cx('font-body text-body-md flex items-center gap-2 min-w-0', textMain)}><Avatar user={m.user} size="w-7 h-7" /><span className="truncate">{nm(m.user)}</span></span>
                  <span className={cx('font-mono text-body-sm text-right tabular-nums', m.owesPaise ? 'text-light-error dark:text-dark-error' : textMuted)}>{inr(m.owesPaise)}</span>
                  <span className={cx('font-mono text-body-sm text-right tabular-nums', m.receivablePaise ? 'text-success' : textMuted)}>{inr(m.receivablePaise)}</span>
                </div>
              ))}
            </div>
          </div>

          <h2 className={cx('font-mono text-mono-md uppercase tracking-wide pt-1', textMuted)}>Outstanding payments</h2>
          {data.edges.length === 0 && <p className={cx('font-body text-body-sm', textMuted)}>Nothing pending – everyone is settled.</p>}
          {data.edges.map((e) => {
            const stepIdx = e.status === 'disputed' ? 2 : STEPS.indexOf(e.status);
            const lp = e.latestPayment;
            return (
              <article key={`${e.from.id}-${e.to.id}`} className={cx(card, 'p-4 flex flex-col gap-3')}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className={cx('font-title text-title-md', textMain)}>{nm(e.from)} → {nm(e.to)}</h3>
                    <p className={cx('font-body text-body-sm', textMuted)}>{inr(e.amountPaise, { decimals: true })} outstanding</p>
                  </div>
                  <StatusBadge status={e.status} />
                </div>
                <ol className="grid grid-cols-4 gap-1" aria-label="Payment progress">
                  {['Pending', 'Initiated', 'Awaiting', 'Confirmed'].map((s, i) => (
                    <li key={s} className="flex flex-col gap-1">
                      <span className={cx('h-1.5 rounded-full', i <= stepIdx ? (e.status === 'disputed' && i === 2 ? 'bg-light-error dark:bg-dark-error' : 'bg-light-primary dark:bg-dark-primary') : 'bg-light-outline-variant dark:bg-dark-outline-variant')} />
                      <span className={cx('font-label text-[11px]', i <= stepIdx ? textMain : textMuted)}>{s}</span>
                    </li>
                  ))}
                </ol>
                {lp && (
                  <p className={cx('font-mono text-body-sm', textMuted)}>
                    Last: {inr(lp.amountPaise)} · {lp.status.replace('_', ' ')} · {fmtShort(lp.date)}{lp.utr ? ` · Ref ${lp.utr}` : lp.method === 'cash' ? ' · cash' : ''}
                  </p>
                )}
                {e.from.id === user.id && e.status !== 'awaiting_confirmation' && (
                  <button type="button" onClick={() => navigate(`/settle?group=${data.group.id}&to=${e.to.id}&amount=${e.amountPaise}`)} className={cx(btnPrimary, 'py-2.5 text-label-md')}>Pay {inr(e.amountPaise)}</button>
                )}
                {e.to.id === user.id && e.status === 'awaiting_confirmation' && (
                  <button type="button" onClick={() => navigate('/balances')} className={cx(btnPrimary, 'py-2.5 text-label-md')}>Review &amp; confirm</button>
                )}
              </article>
            );
          })}

          <h2 className={cx('font-mono text-mono-md uppercase tracking-wide pt-1', textMuted)}>Transaction history</h2>
          {data.payments.length === 0 && <p className={cx('font-body text-body-sm', textMuted)}>No payments recorded yet.</p>}
          {data.payments.map((p) => (
            <article key={p.id} className={cx(card, 'p-4 flex items-start justify-between gap-3')}>
              <div className="min-w-0">
                <h3 className={cx('font-title text-title-md', textMain)}>{nm(p.from)} → {nm(p.to)} · {inr(p.status === 'resolved' ? p.resolvedAmountPaise ?? p.amountPaise : p.amountPaise, { decimals: true })}</h3>
                <p className={cx('font-body text-body-sm', textMuted)}>“{p.note}”</p>
                <p className={cx('font-mono text-body-sm', textMuted)}>{fmtShort(p.date)} · {p.utr ? `Ref ${p.utr}` : p.method === 'cash' ? 'Cash' : 'UPI'}{p.disputeReason ? ` · ${p.disputeReason}` : ''}</p>
              </div>
              <StatusBadge status={p.status} />
            </article>
          ))}
        </>
      )}
    </main>
  );
}
