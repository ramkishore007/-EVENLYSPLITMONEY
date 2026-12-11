/**
 * Open a UPI payment in a specific app: Google Pay, PhonePe, Paytm, or any UPI app.
 *
 * The server already builds a standard `upi://pay?pa=…&pn=…&am=…&cu=INR&tn=…&tr=…` link for each
 * payment (payment.upiUrl). This only changes how that same link is opened, so the amount, payee
 * and reference can never differ between apps.
 *
 * UPI apps can decline a person-to-person payment opened from another app (a risk check on their
 * side), so the QR code, "copy UPI ID" and the 12-digit reference flow stay available as fallbacks,
 * and a payment only counts once the receiver confirms it.
 */

export type UpiApp = 'gpay' | 'phonepe' | 'paytm' | 'any';
export type UpiPlatform = 'web' | 'android' | 'ios';

export const UPI_APPS: { id: UpiApp; label: string; short: string }[] = [
  { id: 'gpay', label: 'Google Pay', short: 'GPay' },
  { id: 'phonepe', label: 'PhonePe', short: 'PhonePe' },
  { id: 'paytm', label: 'Paytm', short: 'Paytm' },
  { id: 'any', label: 'Other UPI app', short: 'Any UPI' },
];

const ANDROID_PACKAGE: Record<Exclude<UpiApp, 'any'>, string> = {
  gpay: 'com.google.android.apps.nbu.paisa.user',
  phonepe: 'com.phonepe.app',
  paytm: 'net.one97.paytm',
};

/** App URL schemes (used in the native app and on iOS). */
const SCHEME: Record<Exclude<UpiApp, 'any'>, Record<'android' | 'ios', string>> = {
  gpay: { android: 'tez://upi/pay', ios: 'gpay://upi/pay' },
  phonepe: { android: 'phonepe://pay', ios: 'phonepe://pay' },
  paytm: { android: 'paytmmp://pay', ios: 'paytmmp://pay' },
};

/** The query part of a upi://pay link (throws if it isn't one). */
export function upiQuery(upiUrl: string): string {
  const m = /^upi:\/\/pay\?(.+)$/i.exec(upiUrl.trim());
  if (!m) throw new Error('Not a UPI payment link');
  const q = new URLSearchParams(m[1]);
  if (!q.get('pa') || !q.get('am')) throw new Error('UPI link is missing the payee or amount');
  return m[1];
}

/**
 * Link that opens `app` for this payment.
 *  - 'any': the standard upi:// link, so the phone shows its own app chooser
 *  - Android browser: an intent:// link pinned to the app's package; if the app isn't installed
 *    the browser falls back to its Play Store page
 *  - Android app (Capacitor) and iOS: the app's own URL scheme
 */
export function upiAppLink(upiUrl: string, app: UpiApp, platform: UpiPlatform, userAgent = ''): string {
  const query = upiQuery(upiUrl);
  if (app === 'any') return `upi://pay?${query}`;
  const isAndroidBrowser = platform === 'web' && /Android/i.test(userAgent);
  if (isAndroidBrowser) {
    const pkg = ANDROID_PACKAGE[app];
    const fallback = encodeURIComponent(`https://play.google.com/store/apps/details?id=${pkg}`);
    return `intent://pay?${query}#Intent;scheme=upi;package=${pkg};S.browser_fallback_url=${fallback};end`;
  }
  const os = platform === 'ios' || (platform === 'web' && /iPhone|iPad|iPod/i.test(userAgent)) ? 'ios' : 'android';
  return `${SCHEME[app][os]}?${query}`;
}

/** Payment apps only open on a phone; on a computer the QR code is the way to pay. */
export function canOpenUpiApps(platform: UpiPlatform, userAgent = ''): boolean {
  return platform !== 'web' || /Android|iPhone|iPad|iPod/i.test(userAgent);
}

/** UTR = the 12-digit UPI transaction reference shown in the payer's app. */
export const isValidUtr = (utr: string) => /^\d{12}$/.test(utr.trim());
