import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAdmin } from '../AdminAuthContext';
import { errMsg } from '../../services/http';
import { isDemo } from '../../services/config';
import { Field, Input } from '../../components/Form';
import { ThemeToggle } from '../../navigation/Headers';
import { btnPrimary, card, cx, textMain, textMuted } from '../../styles/ui';
import logo from '../../assets/evenly-logo.png';

export default function AdminLogin() {
  const { admin, signIn } = useAdmin();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (admin) return <Navigate to="/admin" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await signIn(email.trim(), password);
      navigate((location.state as { from?: string } | null)?.from || '/admin', { replace: true });
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-6 px-page-margin py-10 bg-light-surface dark:bg-dark-surface">
      <div className="absolute top-4 right-4"><ThemeToggle /></div>
      <img src={logo} alt="EVENLY" className="w-32 rounded-xl bg-[#FCFAF6]" />
      <form onSubmit={submit} className={cx(card, 'w-full max-w-sm p-6 flex flex-col gap-4 shadow-sm')}>
        <div className="flex items-center gap-2">
          <ShieldCheck size={22} className="text-light-primary dark:text-dark-primary" aria-hidden="true" />
          <h1 className={cx('font-headline text-headline-md', textMain)}>Admin console</h1>
        </div>
        {isDemo() && <p className="rounded-lg bg-pending-container text-on-pending-container p-3 font-body text-body-sm">The admin console needs the EVENLY server – it isn't available in demo mode.</p>}
        <Field label="Email" htmlFor="adEmail"><Input id="adEmail" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label="Password" htmlFor="adPass"><Input id="adPass" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
        {error && <p role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">{error}</p>}
        <button type="submit" disabled={busy} className={cx(btnPrimary, 'w-full py-3 text-label-lg')}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className={cx('font-body text-body-sm', textMuted)}>Admin accounts are created with <span className="font-mono">npm run create-admin</span> on the server, or by a superadmin under Admins.</p>
      </form>
    </main>
  );
}
