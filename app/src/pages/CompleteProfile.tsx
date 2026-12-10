import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Wallet } from 'lucide-react';
import { Users, errMsg } from '../services/api';
import { useAuth, useUser } from '../context/AuthContext';
import { Field, Input } from '../components/Form';
import { ThemeToggle } from '../navigation/Headers';
import { btnPrimary, card, cx, textMain, textMuted } from '../styles/ui';

/** First sign-in: create the user profile (name + optional UPI ID) */
export default function CompleteProfile() {
  const { setUser, logout } = useAuth();
  const user = useUser();
  const navigate = useNavigate();
  const location = useLocation();
  const [name, setName] = useState(user.name || '');
  const [upiId, setUpiId] = useState(user.upiId || '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (name.trim().length < 2) errs.name = 'Please enter your name (at least 2 characters)';
    if (upiId && !/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/.test(upiId.trim())) errs.upiId = 'Enter a valid UPI ID, e.g. name@okicici';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const r = await Users.update({ name: name.trim(), upiId: upiId.trim() });
      setUser(r.user);
      navigate((location.state as { from?: string } | null)?.from || '/', { replace: true });
    } catch (err) {
      setErrors({ form: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex-1 px-page-margin py-8 flex flex-col gap-8 min-h-screen">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary flex items-center justify-center"><Wallet size={20} aria-hidden="true" /></div>
          <p className={cx('font-title text-title-md', textMain)}>EVENLY</p>
        </div>
        <ThemeToggle />
      </div>
      <div className="flex flex-col gap-2">
        <h1 className={cx('font-display text-display-lg-mobile', textMain)}>Create your profile</h1>
        <p className={cx('font-body text-body-md', textMuted)}>Your name is shown to group members. Add your UPI ID so friends can pay you back in one tap.</p>
      </div>
      <form onSubmit={submit} className={cx(card, 'p-5 flex flex-col gap-4')}>
        <Field label="Full Name" htmlFor="cpName" error={errors.name}>
          <Input id="cpName" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="e.g., Ram Kishore" invalid={!!errors.name} />
        </Field>
        <Field label="UPI ID (optional)" htmlFor="cpUpi" error={errors.upiId} hint="You can add or change this later in Profile.">
          <Input id="cpUpi" value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="name@okicici" className="font-mono text-mono-md" invalid={!!errors.upiId} />
        </Field>
        {errors.form && <p role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">{errors.form}</p>}
        <button type="submit" disabled={busy} className={cx(btnPrimary, 'w-full py-3.5 text-label-lg')}>{busy ? 'Saving…' : 'Continue →'}</button>
        <button type="button" onClick={logout} className={cx('min-h-[44px] font-label text-label-md', textMuted)}>Use a different number</button>
      </form>
    </main>
  );
}
