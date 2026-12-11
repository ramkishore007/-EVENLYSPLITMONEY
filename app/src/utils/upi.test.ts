import test from 'node:test';
import assert from 'node:assert/strict';
import { canOpenUpiApps, isValidUtr, upiAppLink, upiQuery } from './upi.ts';

const URL_ = 'upi://pay?pa=arjun%40okicici&pn=Arjun%20M.&am=850.00&cu=INR&tn=Dinner%20payment&tr=EVN65f0c1';
const Q = URL_.split('?')[1];
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)';

test('upi: keeps the server-built query exactly (payee, amount, note, reference)', () => {
  assert.equal(upiQuery(URL_), Q);
  assert.throws(() => upiQuery('https://example.com/pay?pa=x'), /Not a UPI/);
  assert.throws(() => upiQuery('upi://pay?pn=NoPayee'), /missing/);
});

test('upi: "any UPI app" uses the standard link', () => {
  assert.equal(upiAppLink(URL_, 'any', 'android'), `upi://pay?${Q}`);
});

test('upi: Android app and iOS open Google Pay / PhonePe / Paytm by URL scheme', () => {
  assert.equal(upiAppLink(URL_, 'gpay', 'android'), `tez://upi/pay?${Q}`);
  assert.equal(upiAppLink(URL_, 'gpay', 'ios'), `gpay://upi/pay?${Q}`);
  assert.equal(upiAppLink(URL_, 'phonepe', 'android'), `phonepe://pay?${Q}`);
  assert.equal(upiAppLink(URL_, 'paytm', 'ios'), `paytmmp://pay?${Q}`);
  assert.equal(upiAppLink(URL_, 'phonepe', 'web', IPHONE_UA), `phonepe://pay?${Q}`);
});

test('upi: Android browser uses an intent pinned to the app, with a Play Store fallback', () => {
  const link = upiAppLink(URL_, 'phonepe', 'web', ANDROID_UA);
  assert.ok(link.startsWith(`intent://pay?${Q}#Intent;scheme=upi;package=com.phonepe.app;`));
  assert.match(link, /S\.browser_fallback_url=https%3A%2F%2Fplay\.google\.com/);
  assert.ok(link.endsWith(';end'));
  assert.match(upiAppLink(URL_, 'gpay', 'web', ANDROID_UA), /package=com\.google\.android\.apps\.nbu\.paisa\.user/);
});

test('upi: app buttons only on phones; UTR is 12 digits', () => {
  assert.equal(canOpenUpiApps('web', 'Mozilla/5.0 (Windows NT 10.0)'), false);
  assert.equal(canOpenUpiApps('web', ANDROID_UA), true);
  assert.equal(canOpenUpiApps('ios'), true);
  assert.equal(isValidUtr('434298112045'), true);
  assert.equal(isValidUtr('43429811204'), false);
  assert.equal(isValidUtr('43429811204a'), false);
});
