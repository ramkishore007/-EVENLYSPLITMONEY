import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, ChevronDown, CreditCard, Info, QrCode, Send } from 'lucide-react';
import type { Payment, PublicUser } from '../../types/api';
import { Groups, Payments, errCode, errMsg } from '../../services/api';
import { openExternal, platform } from '../../services/platform';
import { isDemo } from '../../services/config';
import { useProviders } from '../../hooks/useProviders';
import { useToast } from '../../context/ToastContext';
import { useRealtime } from '../../context/RealtimeContext';
import Modal from '../Modal';
import UpiQr from '../UpiQr';
import NotesInput from '../NotesInput';
import { Field, Input } from '../Form';
import { PAYMENT_NOTE_SUGGESTIONS } from '../../utils/constants';
import { inr, paiseToInput, tryPaise } from '../../utils/money';
import { UPI_APPS, canOpenUpiApps, isValidUtr, upiAppLink, type UpiApp } from '../../utils/upi';
import { btnOutline, btnPrimary, btnSecondary, btnSoft, cx, textError, textMain, textMuted } from '../../styles/ui';

export interface PayTarget { groupId: string; groupName: string; to: PublicUser & { hasUpi?: boolean }; amountPaise: number }

const APP_STYLE: Record<UpiApp, string> = {
  gpay: 'bg-[#1a73e8] text-white',
  phonepe: 'bg-[#5f259f] text-white',
  paytm: 'bg-[#00baf2] text-white',
  any: 'bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container',
};
const VPA_RE = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9.\-]{1,64}$/;

/**
 * Pay one person straight from the group page:
 *   1) amount (part payments allowed) + mandatory note
 *   2) tap "Pay with Google Pay" (or PhonePe / Paytm / any UPI app): the app opens with the
 *      receiver's UPI ID, amount and note already filled in
 *   3) back in EVENLY, tap "I've paid" (the 12-digit reference is optional)
 * It counts once the receiver confirms, as before. If the receiver has no UPI ID yet, ask them to
 * add one or enter the UPI ID they gave you. On a computer, the QR code is shown instead.
 */
export default function PaySheet({ target, onClose }: { target: PayTarget | null; onClose: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { bump } = useRealtime();
  const providers = useProviders();
  const online = !isDemo() && !!providers?.razorpay;
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [payment, setPayment] = useState<Payment | null>(null);
  const [usedApp, setUsedApp] = useState<UpiApp>('gpay');
  const [utr, setUtr] = useState('');
  const [showUtr, setShowUtr] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<'' | 'upi' | 'cash'>('');
  const [noUpi, setNoUpi] = useState(false);
  const [payeeUpi, setPayeeUpi] = useState('');
  const [typeUpi, setTypeUpi] = useState(false);
  const [asked, setAsked] = useState(false);

  useEffect(() => {
    if (!target) return;
    setAmount(paiseToInput(target.amountPaise));
    setNote('');
    setPayment(null);
    setUtr('');
    setShowUtr(false);
    setShowQr(false);
    setErrors({});
    setDone('');
    setNoUpi(target.to.hasUpi === false);
    setPayeeUpi('');
    setTypeUpi(false);
    setAsked(false);
  }, [target]);

  if (!target) return null;
  const first = target.to.name.split(' ')[0];
  const paise = tryPaise(amount) || 0;
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const phone = canOpenUpiApps(platform, ua);
  const canPayUpi = !noUpi || VPA_RE.test(payeeUpi.trim());
  const appLabel = UPI_APPS.find((a) => a.id === usedApp)?.label || 'your UPI app';

  const validate = () => {
    const errs: Record<string, string> = {};
    const p = tryPaise(amount);
    if (!p) errs.amount = 'Enter a valid amount';
    else if (p > target.amountPaise) errs.amount = `You can pay at most ${inr(target.amountPaise, { decimals: true })}`;
    if (note.trim().length < 2) errs.note = 'A short payment note is required (e.g., Dinner payment)';
    if (noUpi && typeUpi && !VPA_RE.test(payeeUpi.trim())) errs.upi = 'Enter a valid UPI ID, e.g. name@okicici';
    setErrors(errs);
    return !Object.keys(errs).length;
  };
  const body = () => ({ groupId: target.groupId, toUserId: target.to.id, amount, note: note.trim() });

  const openApp = (p: Payment, app: UpiApp) => {
    if (!p.upiUrl) return;
    try {
      openExternal(upiAppLink(p.upiUrl, app, platform, ua));
    } catch (e) {
      toast(errMsg(e));
    }
  };

  /** One tap: create the payment, then jump straight into the chosen UPI app. */
  const payWith = async (app: UpiApp) => {
    setUsedApp(app);
    if (payment) { openApp(payment, app); return; }
    if (!validate()) return;
    setBusy(true);
    try {
      const r = await Payments.intent({ ...body(), ...(noUpi ? { payeeUpiId: payeeUpi.trim() } : {}) });
      setPayment(r.payment);
      if (phone) openApp(r.payment, app);
      else setShowQr(true);
    } catch (e) {
      if (errCode(e) === 'RECIPIENT_NO_UPI') setNoUpi(true);
      setErrors({ form: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const askForUpi = async () => {
    setBusy(true);
    try {
      await Groups.requestUpi(target.groupId, target.to.id);
      setAsked(true);
      toast(`Asked ${first} to add their UPI ID. You'll be able to pay once they do.`);
    } catch (e) {
      if (errCode(e) === 'HAS_UPI') setNoUpi(false);
      toast(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const markCash = async () => {
    if (!validate()) return;
    setBusy(true);
    try {
      await Payments.cash(body());
      bump();
      setDone('cash');
    } catch (e) {
      setErrors({ form: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const confirmPaid = async () => {
    if (!payment) return;
    if (utr && !isValidUtr(utr)) { setErrors({ utr: 'A UPI reference has 12 digits. Leave it empty if you don’t have it.' }); return; }
    setBusy(true);
    try {
      await Payments.submit(payment.id, utr || undefined);
      bump();
      setDone('upi');
    } catch (e) {
      setErrors({ utr: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const cancelIntent = async () => {
    if (payment) await Payments.cancel(payment.id).catch(() => undefined);
    setPayment(null);
    setShowQr(false);
    toast('Payment cancelled. Nothing was recorded.');
  };

  if (done) {
    return (
      <Modal open onClose={onClose}>
        <div className="flex flex-col items-center text-center gap-2">
          <CheckCircle2 size={44} className="text-success" aria-hidden="true" />
          <h2 id="modal-title" className={cx('font-headline text-headline-md', textMain)}>Payment sent for confirmation</h2>
          <p className={cx('font-body text-body-sm', textMuted)}>{first} has been asked to confirm {inr(paise, { decimals: true })}. Your balance updates as soon as they confirm{done === 'cash' ? ' they received it' : ' it arrived'}.</p>
        </div>
        <button type="button" onClick={onClose} className={cx(btnPrimary, 'w-full text-label-md')}>Done</button>
      </Modal>
    );
  }

  /* ── Step 2: came back from Google Pay / PhonePe ── */
  if (payment) {
    return (
      <Modal open onClose={onClose} title={phone ? `Paid in ${appLabel}?` : `Pay ${first}`}>
        <p className={cx('-mt-2 font-body text-body-sm', textMuted)}>
          {phone
            ? `Finish paying ${inr(payment.amountPaise, { decimals: true })} to ${first} in ${appLabel}, then come back here.`
            : `Scan with Google Pay, PhonePe or any UPI app on your phone to pay ${inr(payment.amountPaise, { decimals: true })}.`}
        </p>
        {payment.toUpiId && <p className={cx('font-mono text-body-sm', textMuted)}>To {payment.toUpiId}</p>}

        {(showQr || !phone) && payment.upiUrl && (
          <div className="flex justify-center"><UpiQr value={payment.upiUrl} label={`UPI QR code to pay ${target.to.name}`} /></div>
        )}

        <button type="button" disabled={busy} onClick={confirmPaid} className={cx(btnPrimary, 'w-full text-label-lg inline-flex items-center justify-center gap-2')}>
          <CheckCircle2 size={18} aria-hidden="true" /> {busy ? 'Saving…' : 'Yes, I’ve paid'}
        </button>
        <button type="button" onClick={() => setShowUtr((s) => !s)} aria-expanded={showUtr} className={cx('-mt-1 inline-flex items-center justify-center gap-1 font-label text-label-sm', textMuted)}>
          Add UPI reference (optional) <ChevronDown size={14} className={cx('transition-transform', showUtr && 'rotate-180')} aria-hidden="true" />
        </button>
        {showUtr && (
          <Field label="12-digit UPI reference (UTR)" htmlFor="payUtr" error={errors.utr} hint="Shown in your UPI app after paying. Helps the receiver find it.">
            <Input id="payUtr" inputMode="numeric" maxLength={12} value={utr} onChange={(e) => { setUtr(e.target.value.replace(/\D/g, '')); setErrors({}); }} placeholder="e.g., 434298112045" className="font-mono text-mono-md" invalid={!!errors.utr} />
          </Field>
        )}
        {!showUtr && errors.utr && <p role="alert" className={cx('font-body text-body-sm', textError)}>{errors.utr}</p>}

        {phone && (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => openApp(payment, usedApp)} className={cx(btnOutline, 'text-label-md')}>Open {UPI_APPS.find((a) => a.id === usedApp)?.short} again</button>
            <button type="button" onClick={() => setShowQr((s) => !s)} className={cx(btnOutline, 'text-label-md inline-flex items-center justify-center gap-1.5')}><QrCode size={15} aria-hidden="true" /> {showQr ? 'Hide QR' : 'Show QR'}</button>
          </div>
        )}
        <button type="button" disabled={busy} onClick={cancelIntent} className={cx(btnSoft, 'w-full text-label-md')}>Payment failed / cancel</button>
        <p className={cx('font-body text-body-sm', textMuted)}>EVENLY never marks a UPI payment as done on its own: {first} confirms it arrived before balances change.</p>
      </Modal>
    );
  }

  /* ── Step 1: amount, note, choose app ── */
  return (
    <Modal open onClose={onClose} title={`Pay ${first}`}>
      <p className={cx('-mt-2 font-body text-body-sm', textMuted)}>{target.groupName} · you owe {inr(target.amountPaise, { decimals: true })}</p>

      <Field label="Amount (₹)" htmlFor="payAmt" error={errors.amount} hint="You can pay part of it now; the rest stays pending.">
        <Input id="payAmt" type="number" inputMode="decimal" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="font-mono" invalid={!!errors.amount} />
      </Field>
      <Field label="Payment note *" htmlFor="payNote" error={errors.note}>
        <NotesInput id="payNote" value={note} onChange={setNote} extra={PAYMENT_NOTE_SUGGESTIONS} placeholder="e.g., Dinner payment" invalid={!!errors.note} />
      </Field>

      {noUpi && (
        <div className="rounded-xl bg-pending-container text-on-pending-container p-3 flex flex-col gap-2 font-body text-body-sm">
          <p className="flex gap-2"><Info size={18} className="shrink-0" aria-hidden="true" /> {first} hasn't added a UPI ID to EVENLY yet.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy || asked} onClick={askForUpi} className={cx(btnOutline, 'text-label-sm inline-flex items-center justify-center gap-1')}><Send size={14} aria-hidden="true" /> {asked ? 'Asked ✓' : `Ask ${first}`}</button>
            <button type="button" onClick={() => setTypeUpi(true)} className={cx(btnOutline, 'text-label-sm')}>I know their UPI ID</button>
          </div>
          {typeUpi && (
            <Field label={`${first}'s UPI ID`} htmlFor="payeeUpi" error={errors.upi}>
              <Input id="payeeUpi" value={payeeUpi} onChange={(e) => { setPayeeUpi(e.target.value.trim()); setErrors({}); }} placeholder="e.g., name@okicici" autoCapitalize="off" autoCorrect="off" className="font-mono" invalid={!!errors.upi} />
            </Field>
          )}
        </div>
      )}

      {errors.form && <p role="alert" className={cx('font-body text-body-sm', textError)}>{errors.form}</p>}

      {canPayUpi && (
        <>
          <button type="button" disabled={busy} onClick={() => void payWith('gpay')} className={cx('min-h-[52px] w-full rounded-full font-label text-label-lg disabled:opacity-40', APP_STYLE.gpay)}>
            {busy ? 'Opening…' : phone ? `Pay ${inr(paise, { decimals: true })} with Google Pay` : `Pay ${inr(paise, { decimals: true })} by UPI (QR)`}
          </button>
          {phone && (
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Other UPI apps">
              {UPI_APPS.filter((a) => a.id !== 'gpay').map((a) => (
                <button key={a.id} type="button" disabled={busy} onClick={() => void payWith(a.id)} className={cx('min-h-[44px] rounded-full font-label text-label-sm disabled:opacity-40', APP_STYLE[a.id])}>{a.short}</button>
              ))}
            </div>
          )}
        </>
      )}
      {online && (
        <button type="button" disabled={busy} onClick={() => { if (validate()) navigate(`/settle?group=${target.groupId}&to=${target.to.id}&amount=${paise}`); }} className={cx(btnSecondary, 'w-full text-label-md inline-flex items-center justify-center gap-2')}>
          <CreditCard size={16} aria-hidden="true" /> Pay online (card, net banking)
        </button>
      )}
      <button type="button" disabled={busy} onClick={markCash} className={cx(btnSoft, 'w-full text-label-md')}>Paid in cash / other way</button>
    </Modal>
  );
}
