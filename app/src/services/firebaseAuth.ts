/**
 * Firebase Phone Authentication – Google sends the SMS code and verifies it.
 *  - Web: Firebase JS SDK with an invisible reCAPTCHA
 *  - Android / iOS: native Firebase SDK via @capacitor-firebase/authentication (SMS auto-read on Android)
 * After the code is confirmed we take the Firebase ID token, hand it to the EVENLY API (which verifies it
 * with Google's public keys) and sign out of Firebase – EVENLY keeps its own session.
 */
import { isNative } from './platform';

const env = import.meta.env;
export const firebaseWebConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};
/** Web needs the web config; native apps read google-services.json / GoogleService-Info.plist instead. */
export const firebaseReady = () => isNative || !!(firebaseWebConfig.apiKey && firebaseWebConfig.projectId);

export class PhoneAuthError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const MESSAGES: Record<string, string> = {
  'auth/invalid-verification-code': 'Wrong OTP. Check the code or request a new one.',
  'auth/code-expired': 'This OTP has expired. Request a new code.',
  'auth/invalid-phone-number': 'Enter a valid mobile number.',
  'auth/too-many-requests': 'Too many attempts from this device. Please try again later.',
  'auth/quota-exceeded': 'SMS limit reached for today. Please try again later.',
  'auth/network-request-failed': 'Network error – check your connection and try again.',
  'auth/captcha-check-failed': 'Security check failed. Please try again.',
  'auth/missing-phone-number': 'Enter your mobile number.',
};
function wrap(e: unknown): PhoneAuthError {
  const code = (e as { code?: string })?.code || 'auth/unknown';
  const raw = (e as Error)?.message || '';
  const known = Object.keys(MESSAGES).find((k) => code === k || raw.includes(k) || raw.toLowerCase().includes(k.replace('auth/', '').replace(/-/g, ' ')));
  return new PhoneAuthError(known || code, known ? MESSAGES[known] : 'Could not verify your number. Please try again.');
}

/* ── Web implementation ─────────────────────────── */
type WebState = { confirm: ((code: string) => Promise<string>) | null; reset: (() => void) | null };
const web: WebState = { confirm: null, reset: null };

async function webStart(phoneE164: string, recaptchaContainerId: string) {
  const [{ initializeApp, getApps }, authMod] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
  const app = getApps()[0] || initializeApp(firebaseWebConfig as Record<string, string>);
  const auth = authMod.getAuth(app);
  web.reset?.();
  const verifier = new authMod.RecaptchaVerifier(auth, recaptchaContainerId, { size: 'invisible' });
  web.reset = () => verifier.clear();
  const confirmation = await authMod.signInWithPhoneNumber(auth, phoneE164, verifier);
  web.confirm = async (code: string) => {
    const cred = await confirmation.confirm(code);
    const token = await cred.user.getIdToken();
    await authMod.signOut(auth);
    return token;
  };
}

/* ── Native implementation ──────────────────────── */
let verificationId: string | null = null;

async function nativeStart(phoneE164: string, onAutoVerified: (idToken: string) => void) {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  await FirebaseAuthentication.removeAllListeners();
  const codeSent = new Promise<void>((resolve, reject) => {
    void FirebaseAuthentication.addListener('phoneCodeSent', (e) => { verificationId = e.verificationId; resolve(); });
    void FirebaseAuthentication.addListener('phoneVerificationFailed', (e) => reject(Object.assign(new Error(e.message), { code: e.code })));
    // Android can read the SMS automatically – then no code needs to be typed
    void FirebaseAuthentication.addListener('phoneVerificationCompleted', async () => {
      const { token } = await FirebaseAuthentication.getIdToken();
      await FirebaseAuthentication.signOut();
      onAutoVerified(token);
      resolve();
    });
  });
  await FirebaseAuthentication.signInWithPhoneNumber({ phoneNumber: phoneE164 });
  await codeSent;
}

async function nativeConfirm(code: string): Promise<string> {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  if (!verificationId) throw new PhoneAuthError('auth/code-expired', MESSAGES['auth/code-expired']);
  await FirebaseAuthentication.confirmVerificationCode({ verificationId, verificationCode: code });
  const { token } = await FirebaseAuthentication.getIdToken();
  await FirebaseAuthentication.signOut();
  return token;
}

/* ── Public API ─────────────────────────────────── */

/** Send the SMS code. `recaptchaContainerId` must be an element on the page (web only). */
export async function startPhoneSignIn(phoneE164: string, recaptchaContainerId: string, onAutoVerified: (idToken: string) => void): Promise<void> {
  if (!firebaseReady()) throw new PhoneAuthError('config', 'Phone sign-in is not configured (VITE_FIREBASE_* missing).');
  try {
    if (isNative) await nativeStart(phoneE164, onAutoVerified);
    else await webStart(phoneE164, recaptchaContainerId);
  } catch (e) {
    web.reset?.();
    web.reset = null;
    throw wrap(e);
  }
}

/** Confirm the code the user typed → Firebase ID token for POST /api/auth/firebase */
export async function confirmPhoneCode(code: string): Promise<string> {
  try {
    if (isNative) return await nativeConfirm(code);
    if (!web.confirm) throw new PhoneAuthError('auth/code-expired', MESSAGES['auth/code-expired']);
    return await web.confirm(code);
  } catch (e) {
    throw e instanceof PhoneAuthError ? e : wrap(e);
  }
}
