const crypto = require('crypto');
const env = require('../config/env');
const { HttpError } = require('../utils/http');

/**
 * Minimal Razorpay REST client (Orders, Payments) + signature checks.
 * Uses fetch + Basic auth – no SDK needed. Test keys (rzp_test_…) work without KYC.
 */
const API = 'https://api.razorpay.com/v1';

function authHeader() {
  return `Basic ${Buffer.from(`${env.razorpay.keyId}:${env.razorpay.keySecret}`).toString('base64')}`;
}

async function call(method, path, body) {
  if (!env.razorpay.enabled) throw new HttpError(501, 'Online payments are not configured on this server', 'RAZORPAY_NOT_CONFIGURED');
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: authHeader(), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (json.error && json.error.description) || `Razorpay error ${res.status}`;
    throw new HttpError(502, `Payment gateway: ${msg}`, 'RAZORPAY_ERROR');
  }
  return json;
}

/** Create an order. `transfer` (Route) sends the amount to a linked account once captured. */
function createOrder({ amountPaise, receipt, notes, transfer }) {
  const body = { amount: amountPaise, currency: 'INR', receipt: String(receipt).slice(0, 40), notes };
  if (transfer) body.transfers = [{ account: transfer.account, amount: amountPaise, currency: 'INR', notes: transfer.notes, on_hold: false }];
  return call('POST', '/orders', body);
}

const fetchPayment = (paymentId) => call('GET', `/payments/${encodeURIComponent(paymentId)}`);
const capturePayment = (paymentId, amountPaise) => call('POST', `/payments/${encodeURIComponent(paymentId)}/capture`, { amount: amountPaise, currency: 'INR' });

function safeEqualHex(a, b) {
  const A = Buffer.from(String(a || ''), 'utf8');
  const B = Buffer.from(String(b || ''), 'utf8');
  return A.length === B.length && crypto.timingSafeEqual(A, B);
}

/** Checkout success handler signature: HMAC_SHA256(order_id|payment_id, key_secret) */
function verifyCheckoutSignature({ orderId, paymentId, signature }, secret = env.razorpay.keySecret) {
  const expected = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  return safeEqualHex(expected, signature);
}

/** Webhook signature: HMAC_SHA256(raw request body, webhook secret) in X-Razorpay-Signature */
function verifyWebhookSignature(rawBody, signature, secret = env.razorpay.webhookSecret) {
  if (!secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return safeEqualHex(expected, signature);
}

module.exports = { createOrder, fetchPayment, capturePayment, verifyCheckoutSignature, verifyWebhookSignature };
