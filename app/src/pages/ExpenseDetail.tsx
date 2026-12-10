import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FileText, History, Lock, Pencil, Trash2 } from 'lucide-react';
import { Expenses, errMsg } from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { usePageMeta } from '../context/PageContext';
import { useToast } from '../context/ToastContext';
import { useRealtime } from '../context/RealtimeContext';
import { openExternal } from '../services/platform';
import Avatar from '../components/Avatar';
import SecureImage from '../components/SecureImage';
import { ConfirmDialog } from '../components/Modal';
import { Field, Input } from '../components/Form';
import { ErrorState, PageLoader } from '../components/StateViews';
import { inr } from '../utils/money';
import type { Attachment, Expense } from '../types/api';
import { fmtDate, timeAgo } from '../utils/date';
import { badge, btnDanger, btnOutline, btnSoft, card, cx, pageMain, textMain, textMuted, textPrimary } from '../styles/ui';

const ACTION_LABEL: Record<string, string> = {
  created: 'created this expense',
  updated: 'edited',
  corrected: 'replaced this expense with a correction',
  correction_created: 'recorded this correction',
  deleted: 'deleted this expense',
  attachment_added: 'attached a file',
  attachment_removed: 'removed a file',
};

/** Expense details: splits, private attachments, host-only edit/delete, audit history (Feature 4) */
export default function ExpenseDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { bump } = useRealtime();
  const { data, error, reload } = useAsync(() => Promise.all([Expenses.get(id), Expenses.audit(id)]).then(([e, a]) => ({ ...e, audit: a.entries })), [id]);
  const [confirmDel, setConfirmDel] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [delError, setDelError] = useState('');
  const e = data && data.expense;
  usePageMeta(e ? e.title : 'Expense', e ? e.groupName : '');

  if (error) return <main className={pageMain}><ErrorState title="Expense not available" message={error} onRetry={reload} /></main>;
  if (!data || !e) return <PageLoader />;

  const openPdf = async (att: Attachment) => {
    try {
      const blob = await Expenses.attachment(e.id, att.id);
      const url = URL.createObjectURL(blob);
      openExternal(url);
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      toast(errMsg(err));
    }
  };

  const del = async () => {
    setBusy(true);
    setDelError('');
    try {
      await Expenses.remove(e.id, reason.trim());
      toast('Expense deleted');
      bump();
      navigate(`/groups/${e.groupId}`, { replace: true });
    } catch (err) {
      setDelError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const valueLabel = (p: Expense['participants'][number]) => {
    if (e.splitMode === 'percent') return `${p.inputValue}%`;
    if (e.splitMode === 'shares') return `${p.inputValue} share${p.inputValue === 1 ? '' : 's'}`;
    return null;
  };

  return (
    <main className={pageMain}>
      {e.status !== 'active' && (
        <div className="rounded-xl bg-pending-container text-on-pending-container p-4 font-body text-body-sm">
          {e.status === 'corrected' ? (
            <>This expense was corrected and no longer counts. <Link className="underline font-label" to={`/expenses/${e.correctedBy}`}>View the correction →</Link></>
          ) : (
            <>This expense was deleted{e.deleteReason ? ` (“${e.deleteReason}”)` : ''} and no longer counts towards balances.</>
          )}
        </div>
      )}
      {e.correctionOf && (
        <p className={cx('font-body text-body-sm', textMuted)}>Correction of <Link className={cx('underline', textPrimary)} to={`/expenses/${e.correctionOf}`}>the original expense</Link>.</p>
      )}

      <div className={cx(card, 'p-5 flex flex-col gap-3')}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className={cx('font-body text-body-sm', textMuted)}>{e.category} · {fmtDate(e.date)}</p>
            <p className={cx('font-display text-display-lg-mobile tabular-nums', textMain)}>{inr(e.amountPaise, { decimals: true })}</p>
          </div>
          {e.isPrivate && <span className={cx(badge.neutral, 'inline-flex items-center gap-1')}><Lock size={12} aria-hidden="true" /> Private</span>}
        </div>
        <div className="flex items-center gap-2">
          <Avatar user={e.paidBy} size="w-8 h-8" />
          <p className={cx('font-body text-body-md', textMain)}>Paid by <strong>{e.paidBy.name}</strong> · added by {e.createdBy.name}</p>
        </div>
        <p className={cx('font-body text-body-md rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low px-3 py-2', textMain)}>“{e.notes}”</p>
        {e.mySharePaise > 0 && <p className={cx('font-label text-label-md', textMuted)}>Your share: <span className={textMain}>{inr(e.mySharePaise, { decimals: true })}</span></p>}
      </div>

      <div className={cx(card, 'p-4 flex flex-col gap-2.5')}>
        <h2 className={cx('font-title text-title-md', textMain)}>Split · {e.splitMode[0].toUpperCase() + e.splitMode.slice(1)}</h2>
        {e.participants.map((p, i) => (
          <div key={p.user.id} className={cx('flex items-center justify-between py-1', i && 'border-t border-light-outline-variant dark:border-dark-outline-variant')}>
            <span className={cx('font-body text-body-md', textMain)}>{p.user.name}{valueLabel(p) ? <span className={textMuted}> · {valueLabel(p)}</span> : null}</span>
            <span className={cx('font-mono text-body-md tabular-nums', textMain)}>{inr(p.amountPaise, { decimals: true })}</span>
          </div>
        ))}
      </div>

      {e.attachments.length > 0 && (
        <div className={cx(card, 'p-4 flex flex-col gap-3')}>
          <h2 className={cx('font-title text-title-md', textMain)}>Bill proof</h2>
          <div className="flex flex-wrap gap-2">
            {e.attachments.map((a) => (a.mimeType === 'application/pdf' ? (
              <button key={a.id} type="button" onClick={() => openPdf(a)} className={cx(btnSoft, 'px-3 py-2 text-label-sm inline-flex items-center gap-1.5')}><FileText size={16} aria-hidden="true" /> {a.originalName}</button>
            ) : (
              <button key={a.id} type="button" onClick={() => openPdf(a)} aria-label={`Open ${a.originalName}`} className="w-28 h-28 rounded-md overflow-hidden border border-light-outline-variant dark:border-dark-outline-variant">
                <SecureImage expenseId={e.id} attachment={a} className="w-full h-full object-cover" />
              </button>
            )))}
          </div>
          <p className={cx('font-body text-body-sm', textMuted)}>{e.isPrivate ? 'Only participants and the host can open these files.' : 'Visible to members of this group.'}</p>
        </div>
      )}

      {e.canEdit ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => navigate(`/expenses/${e.id}/edit`)} className={cx(btnOutline, 'py-3 text-label-md inline-flex items-center justify-center gap-2')}><Pencil size={16} aria-hidden="true" /> Edit</button>
          <button type="button" onClick={() => { setDelError(''); setConfirmDel(true); }} className={cx(btnDanger, 'py-3 text-label-md inline-flex items-center justify-center gap-2')}><Trash2 size={16} aria-hidden="true" /> Delete</button>
        </div>
      ) : (
        e.status === 'active' && <p className={cx('font-body text-body-sm text-center', textMuted)}>Only the group host can edit or delete expenses.</p>
      )}

      <div className={cx(card, 'p-4 flex flex-col gap-3')}>
        <h2 className={cx('font-title text-title-md inline-flex items-center gap-2', textMain)}><History size={18} aria-hidden="true" /> Edit history</h2>
        {data.audit.map((a) => (
          <div key={a.id} className="flex gap-3">
            <Avatar user={a.actor} size="w-8 h-8" />
            <div className="min-w-0">
              <p className={cx('font-body text-body-sm', textMain)}><strong>{a.actor ? a.actor.name : 'Someone'}</strong> {ACTION_LABEL[a.action] || a.action} · <span className={textMuted}>{timeAgo(a.at)}</span></p>
              {a.reason && <p className={cx('font-body text-body-sm italic', textMuted)}>“{a.reason}”</p>}
              {['updated', 'corrected', 'correction_created'].includes(a.action) && a.changes.map((c) => (
                <p key={c.field} className={cx('font-mono text-body-sm break-words', textMuted)}>{c.field}: {String(c.from ?? '—')} → {String(c.to ?? '—')}</p>
              ))}
            </div>
          </div>
        ))}
      </div>

      <ConfirmDialog open={confirmDel} danger title="Delete expense?" body="It will stop counting towards balances. The record and its history are kept for transparency and everyone involved is notified." confirmLabel="Delete" busy={busy} onCancel={() => setConfirmDel(false)} onConfirm={del}>
        <Field label="Reason" htmlFor="delReason" error={delError}>
          <Input id="delReason" value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="e.g., Added twice by mistake" />
        </Field>
      </ConfirmDialog>
    </main>
  );
}
