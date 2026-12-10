import { useState, type ReactNode } from 'react';
import type { BalanceEdge, Payment } from '../types/api';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, ListChecks } from 'lucide-react';
import { Payments, errMsg } from '../services/api';
import { useAsync } from '../hooks/useAsync';
import { useUser } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { useRealtime } from '../context/RealtimeContext';
import BalanceCard from '../components/BalanceCard';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import NotesInput from '../components/NotesInput';
import { Field, Input } from '../components/Form';
import { EmptyState, ErrorState, Skeleton } from '../components/StateViews';
import { PAYMENT_NOTE_SUGGESTIONS } from '../utils/constants';
import { inr, paiseToInput, tryPaise } from '../utils/money';
import { fmtShort } from '../utils/date';
import { btnDanger, btnPrimary, btnSoft, card, cx, pageMain, textMain, textMuted } from '../styles/ui';

function Row({ title, sub, extra, badgeEl, children }: { title: string; sub: string; extra?: string; badgeEl?: ReactNode; children?: ReactNode }) {
  return (
    <article className={cx(card, 'p-4 flex flex-col gap-3')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className={cx('font-title text-title-md', textMain)}>{title}</h3>
          <p className={cx('font-body text-body-sm', textMuted)}>{sub}</p>
          {extra && <p className={cx('font-body text-body-sm italic', textMuted)}>{extra}</p>}
        </div>
        {badgeEl}
      </div>
      {children}
    </article>
  );
}

const Heading = ({ children }: { children: ReactNode }) => <h2 className={cx('font-mono text-mono-md uppercase tracking-wide pt-1', textMuted)}>{children}</h2>;

/** VIEW 4: Balances – Pending → Awaiting confirmation → Confirmed / Disputed → Resolved, all live */
export default function Balances() {
  const navigate = useNavigate();
  const user = useUser();
  const { t } = useSettings();
  const toast = useToast();
  const { bump } = useRealtime();
  const { data, error, reload } = useAsync(() => Payments.balances(), []);
  type ModalState = { kind: 'dispute' | 'cash' | 'resolve' | 'resubmit'; edge?: BalanceEdge; payment?: Payment };
  const [modal, setModal] = useState<ModalState | null>(null);
  const [form, setForm] = useState<{ reason?: string; amount?: string; note?: string; utr?: string }>({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const uid = user.id;

  const open = (kind: ModalState['kind'], ctx: Omit<ModalState, 'kind'>, initial: typeof form = {}) => { setModal({ kind, ...ctx }); setForm(initial); setFormError(''); };
  const close = () => setModal(null);

  const act = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    setFormError('');
    try {
      await fn();
      toast(okMsg);
      close();
      bump();
    } catch (e) {
      if (modal) setFormError(errMsg(e));
      else toast(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <main className={pageMain}><ErrorState title="Couldn't load balances" message={error} onRetry={reload} /></main>;
  if (!data) return <main className={pageMain}><Skeleton rows={4} /></main>;

  const pays = data.payments;
  const inflightFor = (e: BalanceEdge) => pays.find((p) => p.groupId === e.groupId && p.from.id === e.from.id && p.to.id === e.to.id && ['initiated', 'awaiting_confirmation', 'disputed'].includes(p.status));
  const youOwe = data.edges.filter((e) => e.from.id === uid);
  const owedToYou = data.edges.filter((e) => e.to.id === uid);
  const toConfirm = pays.filter((p) => p.to.id === uid && p.status === 'awaiting_confirmation');
  const outgoing = pays.filter((p) => p.from.id === uid && ['initiated', 'awaiting_confirmation'].includes(p.status));
  const disputed = pays.filter((p) => p.status === 'disputed');
  const done = pays.filter((p) => ['confirmed', 'resolved'].includes(p.status)).slice(0, 8);
  const nothing = !youOwe.length && !owedToYou.length && !toConfirm.length && !outgoing.length && !disputed.length && !done.length;

  return (
    <main className={pageMain}>
      <BalanceCard owePaise={data.owePaise} owedPaise={data.owedPaise} variant="cards" />

      <div className="grid gap-2 md:grid-cols-2">
        <button type="button" onClick={() => navigate('/settlement-summary')} className="min-h-[44px] rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-3.5 flex items-center justify-between text-left">
          <span className={cx('font-title text-title-md', textMain)}>View Final Settlement Summary</span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <button type="button" onClick={() => navigate('/tracker')} className="min-h-[44px] rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-3.5 flex items-center justify-between text-left">
          <span className={cx('font-title text-title-md inline-flex items-center gap-2', textMain)}><ListChecks size={18} aria-hidden="true" /> {t('Payment Tracker')}</span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>

      {nothing && <EmptyState icon={ListChecks} title="All settled up" body="No one owes anything right now. New expenses will show up here." />}

      {toConfirm.length > 0 && <Heading>Waiting for your confirmation</Heading>}
      {toConfirm.map((p) => (
        <Row key={p.id} title={`${p.from.name} · ${p.groupName}`} sub={`${p.method === 'cash' ? 'Cash / marked paid' : `UPI Ref: ${p.utr}`} · ${inr(p.amountPaise, { decimals: true })}`} extra={`"${p.note}"`} badgeEl={<StatusBadge status="awaiting_confirmation" />}>
          <p className={cx('font-body text-body-sm', textMuted)}>Check your bank / UPI app first – balances update only after you confirm.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => act(() => Payments.confirm(p.id), 'Receipt confirmed!')} className={cx(btnPrimary, 'py-2.5 text-label-md')}>{t('Confirm Receipt')}</button>
            <button type="button" onClick={() => open('dispute', { payment: p }, { reason: '' })} className={cx(btnDanger, 'py-2.5 text-label-md')}>{t('Dispute')}</button>
          </div>
        </Row>
      ))}

      {youOwe.length > 0 && <Heading>{t('You owe')}</Heading>}
      {youOwe.map((e) => {
        const f = inflightFor(e);
        return (
          <Row key={`${e.groupId}-${e.to.id}`} title={`${e.to.name} · ${e.groupName}`} sub={`You owe ${inr(e.amountPaise, { decimals: true })}`} badgeEl={<StatusBadge status={f ? f.status : 'pending'} />}>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => navigate(`/settle?group=${e.groupId}&to=${e.to.id}&amount=${e.amountPaise}`)} className={cx(btnPrimary, 'py-2.5 text-label-md')}>{t('Pay via UPI')}</button>
              <button type="button" onClick={() => open('cash', { edge: e }, { amount: paiseToInput(e.amountPaise), note: '' })} className={cx(btnSoft, 'py-2.5 text-label-md')}>{t('Mark Paid')}</button>
            </div>
          </Row>
        );
      })}

      {outgoing.length > 0 && <Heading>Your payments in progress</Heading>}
      {outgoing.map((p) => (
        <Row key={p.id} title={`To ${p.to.name} · ${p.groupName}`} sub={`${inr(p.amountPaise, { decimals: true })}${p.utr ? ` · UPI Ref: ${p.utr}` : ''} · ${fmtShort(p.date ?? Date.now())}`} extra={`"${p.note}"`} badgeEl={<StatusBadge status={p.status} />}>
          <div className="grid grid-cols-2 gap-2">
            {p.status === 'initiated' && p.method === 'razorpay' ? (
              <button type="button" onClick={() => navigate(`/settle?group=${p.groupId}&to=${p.to.id}&amount=${p.amountPaise}`)} className={cx(btnPrimary, 'py-2.5 text-label-md')}>Retry payment</button>
            ) : p.status === 'initiated' ? (
              <button type="button" onClick={() => navigate(`/settle?payment=${p.id}`)} className={cx(btnPrimary, 'py-2.5 text-label-md')}>Add UPI reference</button>
            ) : (
              <span className={cx('self-center font-body text-body-sm', textMuted)}>Waiting for {p.to.name} to confirm</span>
            )}
            <button type="button" disabled={busy} onClick={() => act(() => Payments.cancel(p.id), 'Payment cancelled')} className={cx(btnSoft, 'py-2.5 text-label-md')}>Cancel</button>
          </div>
        </Row>
      ))}

      {owedToYou.length > 0 && <Heading>{t('Owed to you')}</Heading>}
      {owedToYou.map((e) => {
        const f = inflightFor(e);
        return (
          <Row key={`${e.groupId}-${e.from.id}`} title={`${e.from.name} · ${e.groupName}`} sub={`Owes you ${inr(e.amountPaise, { decimals: true })}`} badgeEl={<StatusBadge status={f ? f.status : 'pending'} />}>
            <button type="button" onClick={() => navigate(`/reminders?debtor=${e.from.id}&group=${e.groupId}`)} className={cx(btnSoft, 'py-2.5 text-label-md')}>Send Reminder</button>
          </Row>
        );
      })}

      {disputed.length > 0 && <Heading>{t('Disputed')}</Heading>}
      {disputed.map((p) => {
        const mineToFix = p.from.id === uid;
        return (
          <Row key={p.id} title={`${mineToFix ? `To ${p.to.name}` : p.from.name} · ${p.groupName}`} sub={p.disputeReason || 'Disputed'} extra={`${inr(p.amountPaise, { decimals: true })} · "${p.note}"`} badgeEl={<StatusBadge status="disputed" />}>
            {mineToFix ? (
              <button type="button" onClick={() => open('resubmit', { payment: p }, { amount: paiseToInput(p.amountPaise), utr: '', note: p.note })} className={cx(btnSoft, 'py-2.5 text-label-md')}>Correct &amp; Re-submit</button>
            ) : (
              <button type="button" onClick={() => open('resolve', { payment: p }, { amount: paiseToInput(p.amountPaise), note: '' })} className={cx(btnSoft, 'py-2.5 text-label-md')}>Resolve &amp; Re-confirm</button>
            )}
          </Row>
        );
      })}

      {done.length > 0 && <Heading>Recently settled</Heading>}
      {done.map((p) => (
        <Row
          key={p.id}
          title={`${p.groupName} · ${p.from.id === uid ? `You → ${p.to.name}` : `${p.from.name} → You`}`}
          sub={p.status === 'resolved' ? `Adjusted to ${inr(p.resolvedAmountPaise ?? p.amountPaise, { decimals: true })} · Dispute closed ${fmtShort(p.date ?? Date.now())}` : `${inr(p.amountPaise, { decimals: true })} confirmed on ${fmtShort(p.date ?? Date.now())}`}
          extra={`"${p.note}"`}
          badgeEl={<StatusBadge status={p.status} />}
        >
          <button type="button" onClick={() => navigate(`/settlement-summary?group=${p.groupId}`)} className={cx(btnSoft, 'py-2.5 text-label-md')}>View Settlement Log</button>
        </Row>
      ))}

      {/* ── Modals ── */}
      <Modal open={!!modal && modal.kind === 'dispute'} onClose={close} title="Dispute payment" titleClass="text-light-error dark:text-dark-error">
        <p className={cx('font-body text-body-sm', textMuted)}>Tell {modal && modal.payment && modal!.payment!.from.name} what's wrong. The amount won't count until it is resolved.</p>
        <Field label="Reason" htmlFor="dReason" error={formError}>
          <Input id="dReason" value={form.reason || ''} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="e.g., Not received in my bank account" />
        </Field>
        <div className="flex gap-2">
          <button type="button" onClick={close} className={cx(btnSoft, 'flex-1 text-label-md')}>Cancel</button>
          <button type="button" disabled={busy || (form.reason || '').trim().length < 3} onClick={() => act(() => Payments.dispute(modal!.payment!.id, (form.reason || '').trim()), `Flagged as disputed — ${modal!.payment!.from.name} notified`)} className={cx(btnDanger, 'flex-1 text-label-md')}>{t('Dispute')}</button>
        </div>
      </Modal>

      <Modal open={!!modal && modal.kind === 'cash'} onClose={close} title="Mark as paid">
        <p className={cx('font-body text-body-sm', textMuted)}>For cash or other off-app payments. {modal && modal.edge && modal!.edge!.to.name} will be asked to confirm before your balance changes.</p>
        <Field label="Amount (₹)" htmlFor="cAmt">
          <Input id="cAmt" type="number" inputMode="decimal" step="0.01" value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="font-mono" />
        </Field>
        <Field label="Payment note *" htmlFor="cNote" error={formError}>
          <NotesInput id="cNote" value={form.note || ''} onChange={(v) => setForm({ ...form, note: v })} extra={PAYMENT_NOTE_SUGGESTIONS} placeholder="e.g., Electricity bill" invalid={!!formError} />
        </Field>
        <div className="flex gap-2">
          <button type="button" onClick={close} className={cx(btnSoft, 'flex-1 text-label-md')}>Cancel</button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if ((form.note || '').trim().length < 2) return setFormError('Please add a short note for this payment.');
              if (!tryPaise(form.amount)) return setFormError('Enter a valid amount.');
              return act(() => Payments.cash({ groupId: modal!.edge!.groupId, toUserId: modal!.edge!.to.id, amount: form.amount || '', note: (form.note || '').trim() }), `Marked paid — awaiting ${modal!.edge!.to.name}'s confirmation`);
            }}
            className={cx(btnPrimary, 'flex-1 text-label-md')}
          >
            {t('Mark Paid')}
          </button>
        </div>
      </Modal>

      <Modal open={!!modal && modal.kind === 'resolve'} onClose={close} title="Resolve dispute">
        <p className={cx('font-body text-body-sm', textMuted)}>Enter the amount you actually received. It will count as settled; anything left stays outstanding.</p>
        <Field label="Amount received (₹)" htmlFor="rAmt">
          <Input id="rAmt" type="number" inputMode="decimal" step="0.01" value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="font-mono" />
        </Field>
        <Field label="Note (optional)" htmlFor="rNote" error={formError}>
          <Input id="rNote" value={form.note || ''} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="e.g., Received ₹300 in cash" />
        </Field>
        <div className="flex gap-2">
          <button type="button" onClick={close} className={cx(btnSoft, 'flex-1 text-label-md')}>Cancel</button>
          <button type="button" disabled={busy || !tryPaise(form.amount)} onClick={() => act(() => Payments.resolve(modal!.payment!.id, form.amount || '', form.note || undefined), 'Dispute marked resolved')} className={cx(btnPrimary, 'flex-1 text-label-md')}>Resolve</button>
        </div>
      </Modal>

      <Modal open={!!modal && modal.kind === 'resubmit'} onClose={close} title="Correct & re-submit">
        <Field label="Amount (₹)" htmlFor="sAmt">
          <Input id="sAmt" type="number" inputMode="decimal" step="0.01" value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="font-mono" />
        </Field>
        <Field label="New UPI Reference ID (optional, 12 digits)" htmlFor="sUtr">
          <Input id="sUtr" inputMode="numeric" maxLength={12} value={form.utr || ''} onChange={(e) => setForm({ ...form, utr: e.target.value.replace(/\D/g, '') })} className="font-mono" />
        </Field>
        <Field label="Payment note *" htmlFor="sNote" error={formError}>
          <NotesInput id="sNote" value={form.note || ''} onChange={(v) => setForm({ ...form, note: v })} extra={PAYMENT_NOTE_SUGGESTIONS} />
        </Field>
        <div className="flex gap-2">
          <button type="button" onClick={close} className={cx(btnSoft, 'flex-1 text-label-md')}>Cancel</button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if ((form.note || '').trim().length < 2) return setFormError('Please add a short note for this payment.');
              if (form.utr && form.utr.length !== 12) return setFormError('UPI reference must be 12 digits.');
              return act(() => Payments.resubmit(modal!.payment!.id, { amount: form.amount || undefined, note: (form.note || '').trim(), ...(form.utr ? { utr: form.utr } : {}) }), 'Re-submitted for confirmation');
            }}
            className={cx(btnPrimary, 'flex-1 text-label-md')}
          >
            Re-submit
          </button>
        </div>
      </Modal>
    </main>
  );
}
