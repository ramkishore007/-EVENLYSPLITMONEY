import { useEffect, useState } from 'react';
import type { BalanceEdge, Payment } from '../types/api';
import { isNative, openExternal, platform } from '../services/platform';
import { UPI_APPS, canOpenUpiApps, upiAppLink } from '../utils/upi';
import { openCheckout } from '../services/razorpay';
import { useProviders } from '../hooks/useProviders';
import { isDemo } from '../services/config';
import { brand } from '../styles/tokens';
import { CreditCard } from 'lucide-react';

type Edge = Pick<BalanceEdge, 'groupId' | 'groupName' | 'to' | 'amountPaise' | 'toHasUpi'>;
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ExternalLink, Info } from 'lucide-react';
import { Payments, errCode, errMsg } from '../services/api';
import { useSettings } from '../context/SettingsContext';
import { useUser } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { usePageMeta } from '../context/PageContext';
import { useRealtime } from '../context/RealtimeContext';
import { Field, Input } from '../components/Form';
import NotesInput from '../components/NotesInput';
import UpiQr from '../components/UpiQr';
import StatusBadge from '../components/StatusBadge';
import { copyText } from '../components/InviteCard';
import { EmptyState, ErrorState, PageLoader } from '../components/StateViews';
import { PAYMENT_NOTE_SUGGESTIONS } from '../utils/constants';
import { inr, paiseToInput, tryPaise } from '../utils/money';
import { btnOutline, btnPrimary, btnSecondary, btnSoft, card, cx, pageMain, textError, textMain, textMuted } from '../styles/ui';

/**
 * TASK VIEW 9: Settle balance via UPI.
 * 1) amount + mandatory note → 2) UPI intent (open Google Pay / PhonePe / Paytm, or QR) → 3) "I've paid" (UTR optional)
 * → "Awaiting confirmation". The balance changes only when the RECEIVER confirms.
 */
export default function Settle() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useSettings();
  const user = useUser();
  const toast = useToast();
  const { bump } = useRealtime();
  usePageMeta(t('Settle Balance'), 'Pay via UPI · receiver confirms');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [choices, setChoices] = useState<BalanceEdge[]>([]);
  const [edge, setEdge] = useState<Edge | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [utr, setUtr] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [paidOnline, setPaidOnline] = useState(false);
  const providers = useProviders();
  const online = !isDemo() && !!providers?.razorpay;

  useEffect(() => {
    (async () => {
      try {
        if (params.get('payment')) {
          const { payment: p } = await Payments.get(params.get('payment') || '');
          if (p.status === 'awaiting_confirmation') setDone(true);
          else if (p.status !== 'initiated') throw new Error(`This payment is already ${p.status.replace('_', ' ')}.`);
          setPayment(p);
          setEdge({ groupId: p.groupId, groupName: p.groupName, to: p.to, amountPaise: p.amountPaise, toHasUpi: !!p.toUpiId });
          setAmount(paiseToInput(p.amountPaise));
          setNote(p.note);
        } else {
          const b = await Payments.balances();
          const groupId = params.get('group');
          const to = params.get('to');
          // only edges where *I* am the payer can be settled from here
          const canPay = b.edges.filter((e) => e.from.id === user.id);
          const target = canPay.find((e) => e.groupId === groupId && e.to.id === to);
          const inGroup = canPay.filter((e) => !groupId || e.groupId === groupId);
          if (target) {
            selectEdge(target, params.get('amount'));
          } else {
            setChoices(inGroup);
            if (inGroup.length === 1) selectEdge(inGroup[0], null);
          }
        }
      } catch (e) {
        setLoadError(errMsg(e));
      } finally {
        setLoading(false);
      }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function selectEdge(e: Edge, amountParam?: string | null) {
    setEdge(e);
    const req = amountParam ? Math.min(Number(amountParam) || e.amountPaise, e.amountPaise) : e.amountPaise;
    setAmount(paiseToInput(req));
  }

  const validate = () => {
    if (!edge) return false;
    const errs: Record<string, string> = {};
    const p = tryPaise(amount);
    if (!p) errs.amount = 'Enter a valid amount';
    else if (p > edge.amountPaise) errs.amount = `You can pay at most ${inr(edge.amountPaise, { decimals: true })}`;
    if (note.trim().length < 2) errs.note = 'A short payment note is required (e.g., Dinner payment)';
    setErrors(errs);
    return !Object.keys(errs).length;
  };

  /** Razorpay: create order → Checkout (UPI / card / net banking) → server verifies signature & capture */
  const payOnline = async () => {
    if (!edge || !validate()) return;
    setBusy(true);
    setErrors({});
    let paymentId = '';
    try {
      const order = await Payments.razorpayOrder({ groupId: edge.groupId, toUserId: edge.to.id, amount, note: note.trim() });
      paymentId = order.payment.id;
      const res = await openCheckout(order.checkout, brand.navy);
      await Payments.razorpayVerify({ paymentId, razorpayOrderId: res.razorpay_order_id, razorpayPaymentId: res.razorpay_payment_id, razorpaySignature: res.razorpay_signature });
      bump();
      setPaidOnline(true);
      setDone(true);
    } catch (e) {
      const cancelled = (e as { cancelled?: boolean }).cancelled;
      if (paymentId) void Payments.razorpayFailed(paymentId, cancelled ? 'Cancelled by user' : errMsg(e)).catch(() => undefined);
      if (cancelled) toast('Payment cancelled – nothing was charged');
      else setErrors({ form: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const startUpi = async () => {
    if (!edge || !validate()) return;
    setBusy(true);
    try {
      const r = await Payments.intent({ groupId: edge.groupId, toUserId: edge.to.id, amount, note: note.trim() });
      setPayment(r.payment);
      // Phones (native app or mobile browser): hand the upi:// intent to the installed UPI app
      if (r.payment.upiUrl && (isNative || /Android|iPhone|iPad/i.test(navigator.userAgent))) openExternal(r.payment.upiUrl);
      else toast('Scan the QR with any UPI app, then enter the reference ID below');
    } catch (e) {
      if (errCode(e) === 'RECIPIENT_NO_UPI') setEdge({ ...edge, toHasUpi: false });
      setErrors({ form: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const markCash = async () => {
    if (!edge || !validate()) return;
    setBusy(true);
    try {
      await Payments.cash({ groupId: edge.groupId, toUserId: edge.to.id, amount, note: note.trim() });
      bump();
      setDone(true);
    } catch (e) {
      setErrors({ form: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const submitUtr = async () => {
    if (!payment || !edge) return;
    if (utr && !/^\d{12}$/.test(utr)) {
      setErrors({ utr: 'A UPI reference has 12 digits. Leave it empty if you don’t have it.' });
      return;
    }
    setBusy(true);
    try {
      const r = await Payments.submit(payment.id, utr || undefined);
      setPayment(r.payment);
      bump();
      setDone(true);
      toast(`Submitted — awaiting ${edge.to.name}'s confirmation`);
    } catch (e) {
      setErrors({ utr: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <PageLoader />;
  if (loadError) return <main className={pageMain}><ErrorState message={loadError} /></main>;

  if (done) {
    return (
      <main className={pageMain}>
        <div className={cx(card, 'p-6 text-center flex flex-col items-center gap-3')}>
          <CheckCircle2 size={40} className="text-success" aria-hidden="true" />
          <h2 className={cx('font-headline text-headline-md', textMain)}>{paidOnline ? 'Payment successful' : 'Payment submitted'}</h2>
          <StatusBadge status={paidOnline ? 'confirmed' : 'awaiting_confirmation'} />
          <p className={cx('font-body text-body-sm', textMuted)}>
            {paidOnline
              ? `${inr(tryPaise(amount) || 0, { decimals: true })} paid to ${edge?.to.name ?? 'the receiver'} and verified with Razorpay. Your balance is already updated.`
              : `${edge?.to.name ?? 'The receiver'} has been asked to confirm ${inr(tryPaise(amount) || 0, { decimals: true })}. Your balance updates as soon as they confirm receipt.`}
          </p>
        </div>
        <button type="button" onClick={() => navigate('/balances', { replace: true })} className={cx(btnPrimary, 'w-full py-3.5 text-label-lg')}>Back to Balances</button>
      </main>
    );
  }

  if (!edge) {
    return (
      <main className={pageMain}>
        {choices.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="Nothing to settle" body="You don't owe anyone here right now.">
            <button type="button" onClick={() => navigate('/balances')} className={cx(btnSoft, 'px-5 py-2.5 text-label-md')}>View Balances</button>
          </EmptyState>
        ) : (
          <>
            <h2 className={cx('font-title text-title-md', textMain)}>Who are you paying?</h2>
            {choices.map((e) => (
              <button key={`${e.groupId}-${e.to.id}`} type="button" onClick={() => selectEdge(e, null)} className={cx(card, 'min-h-[44px] p-4 flex items-center justify-between text-left')}>
                <span><span className={cx('block font-title text-title-md', textMain)}>{e.to.name}</span><span className={cx('block font-body text-body-sm', textMuted)}>{e.groupName}</span></span>
                <span className="font-label text-label-lg text-light-error dark:text-dark-error tabular-nums">{inr(e.amountPaise, { decimals: true })}</span>
              </button>
            ))}
          </>
        )}
      </main>
    );
  }

  const intentReady = payment && payment.status === 'initiated';
  return (
    <main className={pageMain}>
      <div className={cx(card, 'p-5 text-center flex flex-col items-center gap-3')}>
        <p className={cx('font-body text-body-md', textMuted)}>Paying {edge.to.name} · {edge.groupName}</p>
        <p className={cx('font-display text-display-lg-mobile tabular-nums', textMain)}>{inr(tryPaise(amount) || 0, { decimals: true })}</p>
        {intentReady && payment.upiUrl && (
          <>
            <UpiQr value={payment.upiUrl} label={`UPI QR Code for ${edge.to.name}`} />
            <div className="w-full flex items-center justify-between gap-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low px-3 py-2">
              <span className={cx('font-mono text-mono-md truncate', textMain)}>{payment.toUpiId}</span>
              <button type="button" onClick={async () => { if (payment.toUpiId && (await copyText(payment.toUpiId))) toast(`Copied ${payment.toUpiId}`); }} className={cx(btnOutline, 'px-3 text-label-sm')}>Copy</button>
            </div>
          </>
        )}
      </div>

      {!intentReady && (
        <div className={cx(card, 'p-4 flex flex-col gap-3')}>
          <Field label={`Amount (₹) · outstanding ${inr(edge.amountPaise, { decimals: true })}`} htmlFor="stAmt" error={errors.amount} hint="You can pay part of it now – the rest stays pending.">
            <Input id="stAmt" type="number" inputMode="decimal" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="font-mono" invalid={!!errors.amount} />
          </Field>
          <Field label="Payment note *" htmlFor="stNote" error={errors.note}>
            <NotesInput id="stNote" value={note} onChange={setNote} extra={PAYMENT_NOTE_SUGGESTIONS} placeholder="e.g., Dinner payment" invalid={!!errors.note} />
          </Field>
        </div>
      )}

      {errors.form && <p role="alert" className={cx('font-body text-body-sm', textError)}>{errors.form}</p>}

      {!intentReady && online && (
        <button type="button" disabled={busy} onClick={() => void payOnline()} className={cx(btnPrimary, 'w-full py-3.5 text-label-lg inline-flex items-center justify-center gap-2')}>
          <CreditCard size={18} aria-hidden="true" /> {busy ? 'Opening payment…' : `Pay now · ${inr(tryPaise(amount) || 0, { decimals: true })}`}
        </button>
      )}
      {!intentReady && online && <p className={cx('-mt-2 text-center font-body text-body-sm', textMuted)}>UPI, cards, net banking & wallets via Razorpay · confirmed instantly</p>}
      {!intentReady && edge.toHasUpi !== false && (
        <button type="button" disabled={busy} onClick={startUpi} className={cx(online ? btnSecondary : btnPrimary, 'w-full py-3.5 text-label-lg')}>
          {busy ? 'Preparing…' : `Pay via UPI app · ${inr(tryPaise(amount) || 0, { decimals: true })}`}
        </button>
      )}
      {!intentReady && edge.toHasUpi === false && (
        <div className="rounded-xl bg-pending-container text-on-pending-container p-4 flex gap-2 font-body text-body-sm">
          <Info size={18} className="shrink-0" aria-hidden="true" />
          <span>{edge.to.name} hasn't added a UPI ID yet. Pay them in cash or another way, then use “Mark as paid” – they'll confirm it.</span>
        </div>
      )}
      {!intentReady && (
        <button type="button" disabled={busy} onClick={markCash} className={cx(btnSoft, 'w-full py-3 text-label-md')}>Mark as paid (cash / other)</button>
      )}

      {intentReady && (
        <>
          {payment.upiUrl && canOpenUpiApps(platform, navigator.userAgent) && (
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Pay with">
              {UPI_APPS.map((a) => (
                <button key={a.id} type="button" onClick={() => openExternal(upiAppLink(payment.upiUrl!, a.id, platform, navigator.userAgent))} className={cx(a.id === 'any' ? btnSecondary : btnPrimary, 'py-3 text-label-md inline-flex items-center justify-center gap-1.5')}>
                  <ExternalLink size={16} aria-hidden="true" /> {a.label}
                </button>
              ))}
            </div>
          )}
          <div className={cx(card, 'p-4 flex flex-col gap-3')}>
            <Field label="UPI Reference ID (12-digit UTR) · optional" htmlFor="utr" error={errors.utr} hint="Shown in your UPI app after paying. You can leave it empty.">
              <Input id="utr" inputMode="numeric" maxLength={12} value={utr} onChange={(e) => { setUtr(e.target.value.replace(/\D/g, '')); setErrors({}); }} placeholder="e.g., 434298112045" className="font-mono text-mono-md" invalid={!!errors.utr} />
            </Field>
            <button type="button" disabled={busy} onClick={submitUtr} className={cx(btnPrimary, 'w-full py-3 text-label-md')}>{busy ? 'Saving…' : 'Yes, I’ve paid'}</button>
            <p className={cx('font-body text-body-sm', textMuted)}>EVENLY never marks a payment as successful on its own – {edge.to.name} confirms receipt before balances change.</p>
          </div>
        </>
      )}
    </main>
  );
}
