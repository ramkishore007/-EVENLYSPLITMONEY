import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, ChevronRight, ListChecks, Scale } from 'lucide-react';
import type { GroupDetail, Member, PublicUser } from '../../types/api';
import { Groups, Payments, errMsg } from '../../services/api';
import { useAsync } from '../../hooks/useAsync';
import { useUser } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useRealtime } from '../../context/RealtimeContext';
import Avatar from '../Avatar';
import Modal from '../Modal';
import StatusBadge from '../StatusBadge';
import { Field, Input } from '../Form';
import { ErrorState, Skeleton } from '../StateViews';
import { inr } from '../../utils/money';
import { fmtShort } from '../../utils/date';
import { btnDanger, btnOutline, btnPrimary, btnSoft, card, cx, textMain, textMuted } from '../../styles/ui';

const STEPS = ['pending', 'initiated', 'awaiting_confirmation', 'confirmed'];

/**
 * Money in one place: member-wise balances, who pays whom with the pending-payment tracker,
 * payments waiting for MY confirmation (Confirm / Dispute), and the settlement history.
 */
export default function GroupBalances({ data, onPay, onReminders }: {
  data: GroupDetail;
  onPay: (to: Member | PublicUser, amountPaise: number) => void;
  onReminders: () => void;
}) {
  const g = data.group;
  const user = useUser();
  const toast = useToast();
  const { bump } = useRealtime();
  const { data: money, error, reload } = useAsync(() => Promise.all([Groups.tracker(g.id), Groups.summary(g.id)]).then(([tracker, summary]) => ({ tracker, summary })), [g.id]);
  const [busy, setBusy] = useState(false);
  const [dispute, setDispute] = useState<{ id: string; from: string } | null>(null);
  const [reason, setReason] = useState('');

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!money) return <Skeleton rows={4} />;
  const { tracker, summary } = money;
  const nm = (u: PublicUser) => (u.id === user.id ? 'You' : u.name.split(' ')[0]);
  const member = (u: PublicUser) => data.members.find((m) => m.id === u.id) || u;
  const toConfirm = tracker.payments.filter((p) => p.to.id === user.id && p.status === 'awaiting_confirmation');
  const owedToMe = tracker.edges.filter((e) => e.to.id === user.id).reduce((a, e) => a + e.amountPaise, 0);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok);
      bump();
      reload();
    } catch (e) {
      toast(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Waiting for my confirmation */}
      {toConfirm.length > 0 && (
        <section className={cx(card, 'p-4 flex flex-col gap-3 border-pending')} aria-label="Payments to confirm">
          <h2 className={cx('font-title text-title-md', textMain)}>Confirm payments you received</h2>
          {toConfirm.map((p) => (
            <div key={p.id} className="flex flex-col gap-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low p-3">
              <p className={cx('font-body text-body-md', textMain)}><b>{p.from.name}</b> says they paid you <b className="tabular-nums">{inr(p.amountPaise, { decimals: true })}</b></p>
              <p className={cx('font-mono text-body-sm', textMuted)}>“{p.note}” · {p.utr ? `UTR ${p.utr}` : p.method === 'cash' ? 'Cash' : p.method} · {fmtShort(p.date)}</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" disabled={busy} onClick={() => act(() => Payments.confirm(p.id), 'Receipt confirmed')} className={cx(btnPrimary, 'text-label-md')}>Confirm receipt</button>
                <button type="button" disabled={busy} onClick={() => { setReason(''); setDispute({ id: p.id, from: p.from.name }); }} className={cx(btnOutline, 'text-label-md')}>Dispute</button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Member-wise balances */}
      <section className={cx(card, 'p-4 flex flex-col gap-2')} aria-label="Member balances">
        <div className="flex items-center justify-between">
          <h2 className={cx('font-title text-title-md', textMain)}>Member balances</h2>
          <span className={cx('font-mono text-body-sm', textMuted)}>{inr(tracker.totalOutstandingPaise)} outstanding</span>
        </div>
        {tracker.members.map((m) => (
          <div key={m.user.id} className="flex items-center justify-between gap-2 py-1">
            <span className={cx('font-body text-body-md flex items-center gap-2 min-w-0', textMain)}><Avatar user={m.user} size="w-8 h-8" /><span className="truncate">{nm(m.user)}</span></span>
            <span className={cx('font-mono text-body-md tabular-nums', m.netPaise > 0 ? 'text-success' : m.netPaise < 0 ? 'text-light-error dark:text-dark-error' : textMuted)}>
              {m.netPaise === 0 ? 'settled' : m.netPaise > 0 ? `gets back ${inr(m.netPaise)}` : `owes ${inr(-m.netPaise)}`}
            </span>
          </div>
        ))}
      </section>

      {/* Who pays whom + pending payment tracker */}
      <section className="flex flex-col gap-2" aria-label="Pending payments">
        <div className="flex items-center justify-between">
          <h2 className={cx('font-title text-title-md', textMain)}>Pending payments</h2>
          <span className={cx('font-body text-body-sm', textMuted)}>{summary.naiveTransactionCount} → {summary.simplifiedTransactionCount} payments</span>
        </div>
        {tracker.edges.length === 0 && <p className={cx('font-body text-body-sm', textMuted)}>Everyone is settled up 🎉</p>}
        {tracker.edges.map((e) => {
          const step = e.status === 'disputed' ? 2 : Math.max(0, STEPS.indexOf(e.status));
          const mine = e.from.id === user.id;
          const toMe = e.to.id === user.id;
          return (
            <article key={`${e.from.id}-${e.to.id}`} className={cx(card, 'p-3.5 flex flex-col gap-2.5', (mine || toMe) && 'border-light-primary dark:border-dark-primary')}>
              <div className="flex items-center justify-between gap-2">
                <div className={cx('font-body text-body-md flex items-center gap-1.5 min-w-0', textMain)}>
                  <Avatar user={e.from} size="w-7 h-7" /> <b className="truncate">{nm(e.from)}</b> <span className={textMuted}>→</span> <Avatar user={e.to} size="w-7 h-7" /> <b className="truncate">{nm(e.to)}</b>
                </div>
                <span className={cx('font-mono text-body-md tabular-nums shrink-0', textMain)}>{inr(e.amountPaise, { decimals: true })}</span>
              </div>
              <div className="flex items-center gap-2">
                <ol className="flex-1 grid grid-cols-4 gap-1" aria-label={`Status: ${e.status.replace('_', ' ')}`}>
                  {STEPS.map((s, i) => <li key={s} className={cx('h-1.5 rounded-full', i <= step ? (e.status === 'disputed' && i === 2 ? 'bg-light-error dark:bg-dark-error' : 'bg-light-primary dark:bg-dark-primary') : 'bg-light-outline-variant dark:bg-dark-outline-variant')} />)}
                </ol>
                <StatusBadge status={e.status} />
              </div>
              {mine && e.status !== 'awaiting_confirmation' && (
                <button type="button" onClick={() => onPay(member(e.to), e.amountPaise)} className={cx(btnPrimary, 'text-label-md')}>Pay {inr(e.amountPaise)} by UPI</button>
              )}
              {toMe && e.status === 'pending' && (
                <button type="button" onClick={onReminders} className={cx(btnSoft, 'text-label-md inline-flex items-center justify-center gap-1.5')}><BellRing size={15} aria-hidden="true" /> Remind {nm(e.from)}</button>
              )}
            </article>
          );
        })}
      </section>

      <button type="button" onClick={onReminders} className={cx(card, 'min-h-[56px] p-3.5 flex items-center justify-between gap-2 text-left')}>
        <span className="flex items-center gap-3">
          <BellRing size={20} aria-hidden="true" className={textMain} />
          <span>
            <span className={cx('block font-title text-title-md', textMain)}>Auto-reminders</span>
            <span className={cx('block font-body text-body-sm', textMuted)}>{owedToMe ? `Remind people who owe you ${inr(owedToMe)} after a few days, friendly or harsh` : 'Friendly or harsh reminders when someone doesn’t pay you'}</span>
          </span>
        </span>
        <ChevronRight size={18} aria-hidden="true" className={textMuted} />
      </button>

      {/* Settlement history */}
      <section className={cx(card, 'p-4 flex flex-col gap-2')} aria-label="Settlement history">
        <h2 className={cx('font-title text-title-md', textMain)}>Settlement history</h2>
        {summary.history.length === 0 && <p className={cx('font-body text-body-sm', textMuted)}>No confirmed payments yet.</p>}
        {summary.history.map((s) => (
          <div key={s.id} className="flex items-start justify-between gap-2 py-1.5 border-t first:border-t-0 border-light-outline-variant dark:border-dark-outline-variant">
            <div className="min-w-0">
              <p className={cx('font-body text-body-md', textMain)}>{nm(s.from)} paid {nm(s.to)}</p>
              <p className={cx('font-body text-body-sm', textMuted)}>{fmtShort(s.settledAt)}{s.note ? ` · “${s.note}”` : ''}</p>
            </div>
            <span className="flex flex-col items-end gap-1 shrink-0">
              <span className={cx('font-mono text-body-md tabular-nums', textMain)}>{inr(s.amountPaise, { decimals: true })}</span>
              <StatusBadge status={s.kind} />
            </span>
          </div>
        ))}
        {tracker.payments.some((p) => ['disputed', 'initiated'].includes(p.status)) && (
          <p className={cx('font-body text-body-sm', textMuted)}>Disputed or unfinished payments can be resolved or re-submitted from <Link to="/balances" className="underline">Balances</Link>.</p>
        )}
      </section>

      <div className="grid gap-2 md:grid-cols-2">
        <Link to={`/tracker?group=${g.id}`} className={cx(card, 'min-h-[44px] p-3.5 flex items-center justify-between')}>
          <span className={cx('font-label text-label-md inline-flex items-center gap-2', textMain)}><ListChecks size={18} aria-hidden="true" /> Full payment tracker</span><ChevronRight size={18} aria-hidden="true" />
        </Link>
        <Link to={`/settlement-summary?group=${g.id}`} className={cx(card, 'min-h-[44px] p-3.5 flex items-center justify-between')}>
          <span className={cx('font-label text-label-md inline-flex items-center gap-2', textMain)}><Scale size={18} aria-hidden="true" /> Settlement summary</span><ChevronRight size={18} aria-hidden="true" />
        </Link>
      </div>

      <Modal open={!!dispute} onClose={() => setDispute(null)} title="Dispute this payment">
        <p className={cx('font-body text-body-sm', textMuted)}>{dispute?.from} will be told you didn't receive it, and it won't count until it's sorted out.</p>
        <Field label="What's wrong?" htmlFor="dispReason">
          <Input id="dispReason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="e.g., Not received in my account" />
        </Field>
        <div className="flex gap-2">
          <button type="button" onClick={() => setDispute(null)} className={cx(btnSoft, 'flex-1 text-label-md')}>Cancel</button>
          <button type="button" disabled={busy || reason.trim().length < 3} onClick={() => { const d = dispute!; setDispute(null); void act(() => Payments.dispute(d.id, reason.trim()), `Disputed. ${d.from} has been told.`); }} className={cx(btnDanger, 'flex-1 text-label-md')}>Dispute</button>
        </div>
      </Modal>
    </div>
  );
}
