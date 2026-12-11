import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, FileText, History, Lock, Paperclip, Pencil, ReceiptText, StickyNote } from 'lucide-react';
import type { AuditEntry, Expense, GroupDetail } from '../../types/api';
import { Expenses, errMsg } from '../../services/api';
import { openExternal } from '../../services/platform';
import { useToast } from '../../context/ToastContext';
import Avatar from '../Avatar';
import SecureImage from '../SecureImage';
import { EmptyState, Skeleton } from '../StateViews';
import { inr } from '../../utils/money';
import { fmtShort, timeAgo } from '../../utils/date';
import { badge, btnOutline, btnPrimary, card, cx, textMain, textMuted } from '../../styles/ui';

const SPLIT_LABEL: Record<string, string> = { equal: 'Split equally', exact: 'Exact amounts', percent: 'By percentage', shares: 'By shares' };
const ACTION_LABEL: Record<string, string> = {
  created: 'added it',
  updated: 'edited it',
  corrected: 'replaced it with a correction',
  correction_created: 'recorded this correction',
  deleted: 'deleted it',
  attachment_added: 'attached a file',
  attachment_removed: 'removed a file',
};

/**
 * Every expense the user may see (the server already applies the private-expense rule).
 * Tap a row to expand it: who paid, how it was split, notes, receipts and the edit history.
 */
export default function GroupExpenses({ data }: { data: GroupDetail }) {
  const navigate = useNavigate();
  const g = data.group;
  const [open, setOpen] = useState<string | null>(null);

  if (data.expenses.length === 0 && data.hiddenPrivateCount === 0) {
    return (
      <EmptyState icon={ReceiptText} title="No expenses yet" body="Add the first bill to start splitting.">
        <button type="button" onClick={() => navigate(`/expenses/new?group=${g.id}`)} className={cx(btnPrimary, 'mt-1 px-6 text-label-md')}>Add first expense</button>
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => navigate(`/expenses/new?group=${g.id}`)} className={cx(btnPrimary, 'w-full py-3 text-label-md')}>+ Add expense</button>
      {data.expenses.map((e) => (
        <article key={e.id} className={cx(card, 'overflow-hidden')}>
          <button type="button" onClick={() => setOpen(open === e.id ? null : e.id)} aria-expanded={open === e.id} className="w-full min-h-[56px] p-3.5 flex items-center justify-between gap-3 text-left">
            <div className="min-w-0">
              <p className={cx('font-title text-title-md flex items-center gap-1.5', textMain)}>
                <span className="truncate">{e.title}</span>
                {e.isPrivate && <Lock size={13} aria-label="Private" className="shrink-0" />}
                {e.attachmentCount > 0 && <Paperclip size={13} aria-label={`${e.attachmentCount} receipt${e.attachmentCount > 1 ? 's' : ''}`} className="shrink-0" />}
              </p>
              <p className={cx('font-body text-body-sm', textMuted)}>
                {e.paidBy.name.split(' ')[0]} paid · {fmtShort(e.date)} · {e.category}{e.mySharePaise ? ` · your share ${inr(e.mySharePaise)}` : ''}
              </p>
              {e.notes && <p className={cx('font-body text-body-sm italic truncate', textMuted)}>“{e.notes}”</p>}
            </div>
            <span className="flex items-center gap-2 shrink-0">
              <span className={cx('font-mono text-body-md tabular-nums', textMain)}>{inr(e.amountPaise, { decimals: true })}</span>
              <ChevronDown size={18} aria-hidden="true" className={cx('transition-transform', open === e.id && 'rotate-180', textMuted)} />
            </span>
          </button>
          {open === e.id && <ExpenseDetails id={e.id} />}
        </article>
      ))}
      {data.hiddenPrivateCount > 0 && (
        <p className={cx('font-body text-body-sm inline-flex items-start gap-1.5 px-1', textMuted)}>
          <Lock size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          {data.hiddenPrivateCount} private expense{data.hiddenPrivateCount > 1 ? 's' : ''} between other members {data.hiddenPrivateCount > 1 ? 'are' : 'is'} counted in the totals but hidden from you.
        </p>
      )}
    </div>
  );
}

/** Loaded on expand: the same data as the Expense detail screen, with the same privacy checks. */
function ExpenseDetails({ id }: { id: string }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [state, setState] = useState<{ expense: Expense; audit: AuditEntry[] } | null>(null);
  const [error, setError] = useState('');
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([Expenses.get(id), Expenses.audit(id)])
      .then(([e, a]) => { if (alive) setState({ expense: e.expense, audit: a.entries }); })
      .catch((err) => { if (alive) setError(errMsg(err)); });
    return () => { alive = false; };
  }, [id]);

  const openPdf = async (attId: string) => {
    try {
      const blob = await Expenses.attachment(id, attId);
      openExternal(URL.createObjectURL(blob));
    } catch (err) {
      toast(errMsg(err));
    }
  };

  if (error) return <p className={cx('px-4 pb-4 font-body text-body-sm', textMuted)}>{error}</p>;
  if (!state) return <div className="px-4 pb-4"><Skeleton rows={2} /></div>;
  const e = state.expense;
  const pct = (p: Expense['participants'][number]) => (e.splitMode === 'percent' && p.inputValue != null ? ` · ${p.inputValue}%` : e.splitMode === 'shares' && p.inputValue != null ? ` · ${p.inputValue} share${p.inputValue === 1 ? '' : 's'}` : '');

  return (
    <div className="px-4 pb-4 flex flex-col gap-3 border-t border-light-outline-variant dark:border-dark-outline-variant pt-3">
      <div className="flex flex-wrap gap-1.5">
        <span className={badge.neutral}>{SPLIT_LABEL[e.splitMode] || e.splitMode}</span>
        {e.isPrivate && <span className={badge.neutral}>Private</span>}
        {e.correctionOf && <span className={badge.pending}>Correction</span>}
        {e.source === 'ocr' && <span className={badge.neutral}>Scanned receipt</span>}
      </div>

      <div>
        <p className={cx('font-label text-label-sm uppercase tracking-wide mb-1', textMuted)}>Paid by</p>
        <div className={cx('font-body text-body-md flex items-center gap-2', textMain)}><Avatar user={e.paidBy} size="w-6 h-6" /> {e.paidBy.name} · {inr(e.amountPaise, { decimals: true })}</div>
      </div>

      <div>
        <p className={cx('font-label text-label-sm uppercase tracking-wide mb-1', textMuted)}>Split</p>
        <ul className="flex flex-col gap-1">
          {e.participants.map((p) => (
            <li key={p.user.id} className="flex items-center justify-between gap-2">
              <span className={cx('font-body text-body-md flex items-center gap-2 min-w-0', textMain)}><Avatar user={p.user} size="w-6 h-6" /><span className="truncate">{p.user.name}{pct(p)}</span></span>
              <span className={cx('font-mono text-body-sm tabular-nums', textMain)}>{inr(p.amountPaise, { decimals: true })}</span>
            </li>
          ))}
        </ul>
      </div>

      {e.notes && (
        <p className={cx('font-body text-body-md flex gap-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low p-2.5', textMain)}>
          <StickyNote size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {e.notes}
        </p>
      )}

      {e.attachments.length > 0 && (
        <div>
          <p className={cx('font-label text-label-sm uppercase tracking-wide mb-1', textMuted)}>Receipts</p>
          <div className="grid grid-cols-3 gap-2">
            {e.attachments.map((a) => (a.mimeType === 'application/pdf' ? (
              <button key={a.id} type="button" onClick={() => openPdf(a.id)} className={cx(btnOutline, 'h-24 !rounded-md flex flex-col items-center justify-center gap-1 text-label-sm')}>
                <FileText size={22} aria-hidden="true" /> <span className="truncate max-w-full px-1">{a.originalName}</span>
              </button>
            ) : (
              <button key={a.id} type="button" onClick={() => navigate(`/expenses/${e.id}`)} className="h-24 rounded-md overflow-hidden border border-light-outline-variant dark:border-dark-outline-variant" aria-label={`Open ${a.originalName}`}>
                <SecureImage expenseId={e.id} attachment={a} className="w-full h-full object-cover" />
              </button>
            )))}
          </div>
        </div>
      )}

      <div>
        <button type="button" onClick={() => setShowHistory((s) => !s)} className={cx('inline-flex items-center gap-1.5 font-label text-label-md', textMain)} aria-expanded={showHistory}>
          <History size={16} aria-hidden="true" /> Expense history ({state.audit.length})
        </button>
        {showHistory && (
          <ol className="mt-2 flex flex-col gap-1.5 border-l-2 border-light-outline-variant dark:border-dark-outline-variant pl-3">
            {state.audit.map((a) => (
              <li key={a.id} className={cx('font-body text-body-sm', textMuted)}>
                <span className={textMain}>{a.actor?.name || 'Someone'}</span> {ACTION_LABEL[a.action] || a.action} · {timeAgo(a.at)}
                {a.changes.length > 0 && <span className="block">{a.changes.map((c) => c.field).join(', ')} changed</span>}
                {a.reason && <span className="block italic">“{a.reason}”</span>}
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="flex gap-2">
        <button type="button" onClick={() => navigate(`/expenses/${e.id}`)} className={cx(btnOutline, 'flex-1 text-label-md')}>Open details</button>
        {e.canEdit && (
          <button type="button" onClick={() => navigate(`/expenses/${e.id}/edit`)} className={cx(btnOutline, 'flex-1 text-label-md inline-flex items-center justify-center gap-1.5')}>
            <Pencil size={15} aria-hidden="true" /> Edit
          </button>
        )}
      </div>
    </div>
  );
}
