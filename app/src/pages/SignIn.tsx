import { useEffect, useRef, useState } from 'react';
import type { Providers, SessionPayload } from '../types/api';
import { ALLOW_DEMO, BUILD_MODE, isDemo, setDemoSession } from '../services/config';
import { isNative } from '../services/platform';
import logo from '../assets/evenly-logo.png';
import { confirmPhoneCode, startPhoneSignIn } from '../services/firebaseAuth';
import { useLocation, useNavigate } from 'react-router-dom';
import { Wallet } from 'lucide-react';
import { Auth, errCode, errDetails, errMsg } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { useCountdown } from '../hooks/useCountdown';
import { ThemeToggle } from '../navigation/Headers';
import { btnOutline, btnPrimary, card, cx, textError, textMain, textMuted, label as labelCls } from '../styles/ui';

declare global {
  interface Window {
    google?: { accounts: { id: { initialize: (o: object) => void; renderButton: (el: HTMLElement, o: object) => void } } };
    AppleID?: { auth: { init: (o: object) => void; signIn: () => Promise<{ authorization: { id_token: string }; user?: { name?: { firstName?: string; lastName?: string } } }> } };
  }
}

function loadScript(src: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

/** Sign in: mobile number → OTP (4 boxes), 30s resend timer, wrong-OTP error, loading Verify. */
export default function SignIn() {
  const { login } = useAuth();
  const { t } = useSettings();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [providers, setProviders] = useState<Providers | null>(null);
  const [phone, setPhone] = useState('');
  const [otpLen, setOtpLen] = useState(4);
  const [otp, setOtp] = useState(['', '', '', '']);
  const [sent, setSent] = useState(false);
  const [devOtp, setDevOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [left, startTimer] = useCountdown();
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const googleBtn = useRef<HTMLDivElement>(null);

  const finish = async (payload: SessionPayload) => {
    await login(payload);
    const from = (location.state as { from?: string } | null)?.from;
    navigate(payload.user.name ? from || '/' : '/complete-profile', { replace: true, state: { from } });
  };

  useEffect(() => {
    Auth.providers().then((p) => {
      setProviders(p);
      setOtpLen(p.otp.length);
      setOtp(Array(p.otp.length).fill(''));
    }).catch(() => setProviders({ otp: { mode: 'unknown', length: 4, resendSeconds: 30 }, google: null, apple: null }));
  }, []);

  // Google Identity Services button (only when GOOGLE_CLIENT_ID is configured on the server)
  useEffect(() => {
    const clientId = providers?.google?.clientId;
    if (!clientId || !googleBtn.current) return;
    loadScript('https://accounts.google.com/gsi/client')
      .then(() => {
        window.google?.accounts.id.initialize({
          client_id: clientId,
          callback: (res: { credential: string }) => Auth.google(res.credential).then(finish).catch((e) => toast(errMsg(e))),
        });
        if (googleBtn.current) window.google?.accounts.id.renderButton(googleBtn.current, { theme: 'outline', size: 'large', shape: 'pill', width: 300, text: 'continue_with' });
      })
      .catch(() => toast('Could not load Google sign-in'));
  }, [providers]); // eslint-disable-line react-hooks/exhaustive-deps

  const signInWithApple = async () => {
    try {
      await loadScript('https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js');
      if (!window.AppleID || !providers?.apple) return;
      window.AppleID.auth.init({ clientId: providers.apple.clientId, scope: 'name email', redirectURI: window.location.origin, usePopup: true });
      const data = await window.AppleID.auth.signIn();
      const name = data.user && data.user.name ? `${data.user.name.firstName || ''} ${data.user.name.lastName || ''}`.trim() : undefined;
      finish(await Auth.apple(data.authorization.id_token, name));
    } catch (e) {
      if ((e as { error?: string })?.error === 'popup_closed_by_user') return;
      toast(errMsg(e, 'Apple sign-in failed'));
    }
  };

  /** Switch this tab to the in-memory demo data source and sign in as Ram */
  const tryDemo = async () => {
    setDemoSession(true);
    try {
      await finish(await Auth.verifyOtp('9360714820', '1234'));
    } catch (e) {
      setDemoSession(false);
      toast(errMsg(e));
    }
  };

  // Demo mode always uses its own OTP (1234); otherwise follow the server's phone sign-in method
  const useFirebase = !isDemo() && providers?.phoneAuth === 'firebase';

  const sendOtp = async () => {
    setError('');
    setPhoneError('');
    const digits = phone.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setPhoneError('Enter a valid 10-digit mobile number');
      return;
    }
    setBusy(true);
    // Firebase Phone Auth: Google sends the SMS (6-digit code); Android may verify automatically
    if (useFirebase) {
      try {
        await startPhoneSignIn(`+91${digits}`, 'recaptcha-container', async (idToken) => {
          toast('Number verified automatically');
          try { await finish(await Auth.firebase(idToken)); } catch (err) { setError(errMsg(err)); }
        });
        setSent(true);
        setOtpLen(6);
        setOtp(Array(6).fill(''));
        startTimer(providers?.otp.resendSeconds || 30);
        toast(`OTP sent to +91 ${digits.slice(0, 5)} ${digits.slice(5)}`);
        setTimeout(() => boxes.current[0]?.focus(), 50);
      } catch (e) {
        setPhoneError(errMsg(e));
      } finally {
        setBusy(false);
      }
      return;
    }
    try {
      const r = await Auth.requestOtp(digits);
      setSent(true);
      setOtpLen(r.length);
      setOtp(Array(r.length).fill(''));
      setDevOtp(r.devOtp || '');
      startTimer(r.resendIn);
      toast(`OTP sent to +91 ${digits.slice(0, 5)} ${digits.slice(5)}`);
      setTimeout(() => boxes.current[0]?.focus(), 50);
    } catch (e) {
      if (errCode(e) === 'OTP_COOLDOWN') {
        setSent(true);
        startTimer(errDetails<{ retryAfter?: number }>(e)?.retryAfter || 30);
      }
      setPhoneError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    const code = otp.join('');
    if (code.length !== otpLen) {
      setError(`Enter the ${otpLen}-digit OTP`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (useFirebase) await finish(await Auth.firebase(await confirmPhoneCode(code)));
      else await finish(await Auth.verifyOtp(phone.replace(/\D/g, ''), code));
    } catch (e) {
      setError(errMsg(e));
      if (['OTP_EXPIRED', 'OTP_LOCKED'].includes(errCode(e) || '')) setOtp(Array(otpLen).fill(''));
    } finally {
      setBusy(false);
    }
  };

  const setDigit = (i: number, v: string) => {
    const clean = v.replace(/\D/g, '');
    if (clean.length > 1) {
      // pasted the whole code
      const next = Array(otpLen).fill('').map((_, k) => clean[k] || '');
      setOtp(next);
      boxes.current[Math.min(clean.length, otpLen) - 1]?.focus();
      return;
    }
    const next = [...otp];
    next[i] = clean;
    setOtp(next);
    setError('');
    if (clean && i < otpLen - 1) boxes.current[i + 1]?.focus();
  };

  return (
    <main className="flex-1 px-page-margin py-8 flex flex-col justify-between gap-8 min-h-screen">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary flex items-center justify-center shrink-0">
            <Wallet size={20} aria-hidden="true" />
          </div>
          <div>
            <p className={cx('font-title text-title-md', textMain)}>EVENLY</p>
            <p className={cx('font-body text-body-sm', textMuted)}>Bill Splits &amp; UPI</p>
          </div>
        </div>
        <ThemeToggle />
      </div>

      <div className="flex flex-col gap-6 w-full max-w-md mx-auto">
        <div className="self-center rounded-xl overflow-hidden bg-[#FCFAF6] dark:shadow-sm">
          <img src={logo} alt="EVENLY logo" width="200" height="173" className="w-[200px] h-auto block" />
        </div>
        <div className="flex flex-col gap-2">
          <h1 className={cx('font-display text-display-lg-mobile text-balance', textMain)}>{t('Split bills, skip the drama.')}</h1>
          <p className={cx('font-body text-body-md text-pretty', textMuted)}>Sign in with your mobile number to sync groups, attach bill proofs, and settle via UPI.</p>
        </div>

        <form className={cx(card, 'p-5 shadow-sm flex flex-col gap-4')} onSubmit={(e) => { e.preventDefault(); if (sent) verify(); else sendOtp(); }}>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="signPhone" className={labelCls}>{t('Mobile Number')}</label>
            <div className="flex items-center gap-2">
              <span className="min-h-[44px] px-3 flex items-center rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant font-mono text-mono-md">+91</span>
              <input
                id="signPhone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                value={phone}
                onChange={(e) => { setPhone(e.target.value.replace(/[^\d ]/g, '').slice(0, 11)); setPhoneError(''); }}
                placeholder="98765 43210"
                aria-invalid={!!phoneError}
                className={cx('min-h-[44px] flex-1 min-w-0 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-3.5 py-2.5 font-mono text-mono-md', textMain)}
              />
            </div>
            {phoneError && <p role="alert" className={cx('font-body text-body-sm', textError)}>{phoneError}</p>}
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="otp0" className={labelCls}>Enter {otpLen}-Digit OTP</label>
              {sent && (
                <button type="button" disabled={left > 0 || busy} onClick={sendOtp} className="min-h-[44px] px-2 font-label text-label-sm text-light-primary dark:text-dark-primary disabled:text-light-on-surface-variant dark:disabled:text-dark-on-surface-variant">
                  {left > 0 ? `Resend in ${left}s` : 'Resend OTP'}
                </button>
              )}
            </div>
            <div className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(${otpLen}, minmax(0, 1fr))` }}>
              {otp.map((v, i) => (
                <input
                  key={i}
                  id={`otp${i}`}
                  ref={(el) => { boxes.current[i] = el; }}
                  type="text"
                  inputMode="numeric"
                  autoComplete={i === 0 ? 'one-time-code' : 'off'}
                  maxLength={i === 0 ? otpLen : 1}
                  disabled={!sent}
                  value={v}
                  aria-label={`OTP digit ${i + 1}`}
                  onChange={(e) => setDigit(i, e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Backspace' && !otp[i] && i > 0) boxes.current[i - 1]?.focus(); }}
                  className={cx('min-h-[44px] w-full text-center py-2.5 rounded-md border bg-light-surface-container-low dark:bg-dark-surface-container-low font-title text-title-lg tabular-nums disabled:opacity-50', textMain, error ? 'border-light-error dark:border-dark-error' : 'border-light-outline dark:border-dark-outline')}
                />
              ))}
            </div>
            {error && <p role="alert" className={cx('font-body text-body-sm', textError)}>{error}</p>}
            {devOtp && <p className={cx('font-mono text-body-sm', textMuted)}>Demo OTP: {devOtp} (development mode)</p>}
          </div>

          <button type="submit" disabled={busy} className={cx(btnPrimary, 'w-full py-3.5 text-label-lg')}>
            {busy ? (sent ? 'Verifying...' : 'Sending OTP...') : sent ? t('Verify & Continue →') : t('Send OTP')}
          </button>

          {!isNative && providers && (providers.google || providers.apple) && (
            <div className="flex flex-col items-center gap-2.5 pt-1">
              {providers.apple && <button type="button" onClick={signInWithApple} className={cx(btnOutline, 'w-full py-2.5 text-label-md')}>Apple Sign In</button>}
              {providers.google && <div ref={googleBtn} className="min-h-[44px]" />}
            </div>
          )}
          <div id="recaptcha-container" />
        </form>

        {ALLOW_DEMO && BUILD_MODE === 'api' && !isDemo() && (
          <button type="button" onClick={tryDemo} className={cx(btnOutline, 'w-full py-3 text-label-md')}>
            Try the demo (sample data, no sign-up)
          </button>
        )}
        {isDemo() && (
          <p className="rounded-xl bg-pending-container text-on-pending-container px-4 py-3 font-body text-body-sm">
            <strong>Demo mode</strong> – sample data kept in this tab only. Use OTP <span className="font-mono">1234</span>. Sign in as Ram with any number, or as another demo member (e.g. Arjun 98400 11111) to confirm payments.
          </p>
        )}
      </div>

      <p className={cx('text-center font-body text-body-sm', textMuted)}>Encrypted UPI &amp; WhatsApp sync enabled</p>
    </main>
  );
}
