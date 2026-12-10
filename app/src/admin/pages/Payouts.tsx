import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AdminApi } from '../api';
import { useAdmin } from '../AdminAuthContext';
import { FilterSelect, Loading, PageTitle, fmtDT, useAdminData } from '../ui';
import Modal from '../../components/Modal';
import { Field, Input } from '../../components/Form';
import { useToast } from '../../context/ToastContext';
import { copyText } from '../../services/platform';
import { errMsg } from '../../services/http';
import { inr } from '../../utils/money';
import { formatPhone } from '../../utils/phone';
import { btnPrimary, btnSoft, card, cx, textMain, textMuted } from '../../styles/ui';

/**
 * Money collected online sits in the EVENLY Razorpay account until it reaches the receiver.
 * With Route enabled this happens automatically; otherwise admins pay out here and record the reference.
 */
export default function AdminPayouts() {
  const { can } = useAdmin();
  const toast = useToast();
  const [status, setStatus] = useState('pending');
  const res = useAdminData(() => AdminApi.payouts(status), [status]);
  const [target, setTarget] = useState<{ name: string; ids: string[]; totalPaise: number } | null>(null);
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const mark = async () => {
    if (!target) return;
    setBusy(true); setErr('');
    try {
      const r = await AdminApi.markPaidOut(target.ids, ref.trim());
      toast(`Recorded payout for ${r.updated} payment(s)`);
      setTarget(null); setRef(''); res.reload();
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <PageTitle title="Payouts" sub="Online payments collected for users that must reach their bank account" actions={<FilterSelect label="Payout status" value={status} onChange={setStatus} options={[['pending', 'Pending'], ['paid_out', 'Paid out'], ['routed', 'Routed automatically']]} />} />
      {!res.data ? <Loading error={res.error} reload={res.reload} /> : res.data.receivers.length === 0 ? (
        <div className={cx(card, 'p-8 text-center font-body text-body-md', textMuted)}>{status === 'pending' ? 'Nothing to pay out 🎉' : 'No payouts in this state yet'}</div>
      ) : res.data.receivers.map((r) => (
        <div key={r.receiver.id} className={cx(card, 'p-4 flex flex-col gap-3')}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <Link to={`/admin/users/${r.receiver.id}`} className={cx('font-title text-title-lg underline', textMain)}>{r.receiver.name}</Link>
              <p className={cx('font-body text-body-sm', textMuted)}>{r.receiver.userCode} · {formatPhone(r.receiver.phone)}</p>
              <p className={cx('font-mono text-body-md', textMain)}>
                UPI: {r.receiver.upiId || <span className="text-light-error dark:text-dark-error">not set – ask the user to add one</span>}
                {r.receiver.upiId && <button type="button" onClick={async () => { if (await copyText(r.receiver.upiId!)) toast('UPI ID copied'); }} className="ml-2 underline font-label text-label-sm">Copy</button>}
              </p>
            </div>
            <div className="text-right">
              <p className={cx('font-label text-label-md', textMuted)}>{status === 'pending' ? 'To pay out' : 'Total'}</p>
              <p className="font-headline text-headline-md tabular-nums text-pending">{inr(r.totalPaise, { decimals: true })}</p>
              {status === 'pending' && can('payouts:manage') && <button type="button" onClick={() => { setTarget({ name: r.receiver.name, ids: r.payments.map((p) => p.id), totalPaise: r.totalPaise }); setErr(''); }} className={cx(btnPrimary, 'mt-2 px-4 text-label-md')}>Record payout</button>}
            </div>
          </div>
          <ul className={cx('flex flex-col gap-1 font-body text-body-sm border-t border-light-outline-variant dark:border-dark-outline-variant pt-2', textMuted)}>
            {r.payments.map((p) => (
              <li key={p.id} className="flex justify-between gap-2">
                <span>{fmtDT(p.confirmedAt)} · from {p.from?.name} · {p.group?.name} · “{p.note}” · <span className="font-mono">{p.razorpayPaymentId}</span>{p.payoutReference ? ` · ref ${p.payoutReference}` : ''}</span>
                <span className={cx('tabular-nums', textMain)}>{inr(p.amountPaise, { decimals: true })}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}

      <Modal open={!!target} onClose={() => setTarget(null)} title="Record payout">
        <p className={cx('font-body text-body-sm', textMuted)}>Send {target && inr(target.totalPaise, { decimals: true })} to {target?.name} from your bank / UPI, then enter the transfer reference. This marks {target?.ids.length} payment(s) as paid out and is recorded in the audit log.</p>
        <Field label="Payout reference (UTR / bank ref)" htmlFor="poRef" error={err}><Input id="poRef" value={ref} onChange={(e) => setRef(e.target.value)} className="font-mono" /></Field>
        <div className="flex gap-2">
          <button type="button" onClick={() => setTarget(null)} className={cx(btnSoft, 'flex-1 text-label-md')}>Cancel</button>
          <button type="button" disabled={busy || ref.trim().length < 3} onClick={() => void mark()} className={cx(btnPrimary, 'flex-1 text-label-md')}>Mark as paid out</button>
        </div>
      </Modal>
    </>
  );
}
