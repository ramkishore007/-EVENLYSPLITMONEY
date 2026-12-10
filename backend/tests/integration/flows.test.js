/**
 * End-to-end API tests against a real MongoDB (in-memory replica set, so transactions work).
 *   npm run test:integration
 * First run downloads a MongoDB binary (~70 MB) into ~/.cache/mongodb-binaries.
 * Razorpay's HTTP API is mocked; everything else (Express, Mongoose, transactions, JWT) is real.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

Object.assign(process.env, {
  NODE_ENV: 'test',
  JWT_SECRET: 'integration-user-secret',
  ADMIN_JWT_SECRET: 'integration-admin-secret',
  PHONE_AUTH: 'server',
  OTP_PROVIDER: 'dev',
  OTP_DEV_ECHO: 'true',
  OTP_RESEND_SECONDS: '0',
  RAZORPAY_KEY_ID: 'rzp_test_integration',
  RAZORPAY_KEY_SECRET: 'rzp_secret_integration',
  RAZORPAY_WEBHOOK_SECRET: 'whsec_integration',
  RAZORPAY_ROUTE_ENABLED: 'false',
  OCR_PROVIDER: 'none',
});

const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

let replSet;
let server;
let base;
const realFetch = global.fetch;
const rzPayments = new Map();
let orderSeq = 0;

// ── Razorpay API mock ──
global.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (!u.startsWith('https://api.razorpay.com')) return realFetch(url, opts);
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  if (u.endsWith('/v1/orders')) {
    const body = JSON.parse(opts.body);
    orderSeq += 1;
    return json({ id: `order_test_${orderSeq}`, amount: body.amount, currency: 'INR', receipt: body.receipt, status: 'created' });
  }
  const m = u.match(/\/v1\/payments\/([^/]+)$/);
  if (m) return rzPayments.has(m[1]) ? json(rzPayments.get(m[1])) : json({ error: { description: 'not found' } }, 404);
  return json({ error: { description: 'unexpected call' } }, 400);
};

async function api(method, path, { token, body } = {}) {
  const res = await realFetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-client-platform': 'web' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

async function signIn(phone, name, upiId) {
  const otp = await api('POST', '/api/auth/otp/request', { body: { phone } });
  assert.equal(otp.status, 200, JSON.stringify(otp.data));
  const v = await api('POST', '/api/auth/otp/verify', { body: { phone, otp: otp.data.devOtp } });
  assert.equal(v.status, 200, JSON.stringify(v.data));
  assert.match(v.data.user.userCode, /^EVN-[0-9A-Z]{8}$/);
  const token = v.data.token;
  await api('PATCH', '/api/users/me', { token, body: { name, upiId } });
  return { token, id: v.data.user.id, userCode: v.data.user.userCode };
}

test.before(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  process.env.MONGODB_URI = replSet.getUri('evenly_test');
  const { connectDB } = require('../../config/db');
  await connectDB(process.env.MONGODB_URI);
  await Promise.all(Object.values(require('../../models')).map((m) => m.syncIndexes()));
  const { createApp } = require('../../app');
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  global.fetch = realFetch;
  if (server) server.close();
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

test('full flow: OTP login → group from contacts → expense → Razorpay payment → admin', async () => {
  const ram = await signIn('9360714820', 'Ram Kishore', 'ram@okicici');
  const arjun = await signIn('9840011111', 'Arjun M.', 'arjun@okicici');

  // Wrong OTP is rejected
  await api('POST', '/api/auth/otp/request', { body: { phone: '9999999999' } });
  const bad = await api('POST', '/api/auth/otp/verify', { body: { phone: '9999999999', otp: '0000' } });
  assert.equal(bad.status, 400);

  // Contact discovery: only registered numbers come back
  const lookup = await api('POST', '/api/users/lookup', { token: ram.token, body: { phones: ['+91 98400 11111', '9123456780', 'garbage'] } });
  assert.equal(lookup.status, 200);
  assert.equal(lookup.data.matches.length, 1);
  assert.equal(lookup.data.matches[0].user.name, 'Arjun M.');

  // Create group with one registered contact and one not-yet-registered contact (WhatsApp-style)
  const g = await api('POST', '/api/groups', { token: ram.token, body: { name: 'Goa Trip', type: 'Trip', members: [{ phone: '9840011111' }, { name: 'Jaya', phone: '9840122190' }], memberIds: [] } });
  assert.equal(g.status, 201, JSON.stringify(g.data));
  const groupId = g.data.group.id;
  const detail = await api('GET', `/api/groups/${groupId}`, { token: ram.token });
  assert.equal(detail.data.members.length, 3);
  const jaya = detail.data.members.find((m) => m.name === 'Jaya');
  assert.equal(jaya.status, 'invited');

  // Bulk add from contacts: duplicate is reported, not re-added
  const bulk = await api('POST', `/api/groups/${groupId}/members/bulk`, { token: ram.token, body: { members: [{ phone: '9840011111' }, { name: 'Kavya', phone: '9876500004' }] } });
  assert.equal(bulk.status, 201);
  assert.equal(bulk.data.added.length, 1);
  assert.equal(bulk.data.already.length, 1);

  // Expense ₹300 split equally between Ram, Arjun, Jaya
  const exp = await api('POST', '/api/expenses', {
    token: ram.token,
    body: { groupId, title: 'Dinner', amount: '300', paidBy: ram.id, date: '2026-12-09', category: 'Food & Dining', notes: 'Dinner', splitMode: 'equal', participants: [{ userId: ram.id }, { userId: arjun.id }, { userId: jaya.id }] },
  });
  assert.equal(exp.status, 201, JSON.stringify(exp.data));
  let bal = await api('GET', '/api/balances', { token: arjun.token });
  assert.equal(bal.data.owePaise, 10000);

  // Notes are mandatory for payments
  const noNote = await api('POST', '/api/payments/razorpay/order', { token: arjun.token, body: { groupId, toUserId: ram.id, amount: '100' } });
  assert.equal(noNote.status, 400);

  // Razorpay: order → (user pays in Checkout) → verify signature → captured → confirmed automatically
  const order = await api('POST', '/api/payments/razorpay/order', { token: arjun.token, body: { groupId, toUserId: ram.id, amount: '100', note: 'Dinner payment' } });
  assert.equal(order.status, 201, JSON.stringify(order.data));
  const { orderId } = order.data.checkout;
  const paymentId = order.data.payment.id;
  rzPayments.set('pay_test_1', { id: 'pay_test_1', order_id: orderId, amount: 10000, currency: 'INR', status: 'captured', method: 'upi', fee: 236 });

  const forged = await api('POST', '/api/payments/razorpay/verify', { token: arjun.token, body: { paymentId, razorpayOrderId: orderId, razorpayPaymentId: 'pay_test_1', razorpaySignature: 'deadbeef00' } });
  assert.equal(forged.status, 400, 'forged signature must be rejected');

  const signature = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|pay_test_1`).digest('hex');
  const verified = await api('POST', '/api/payments/razorpay/verify', { token: arjun.token, body: { paymentId, razorpayOrderId: orderId, razorpayPaymentId: 'pay_test_1', razorpaySignature: signature } });
  assert.equal(verified.status, 200, JSON.stringify(verified.data));
  assert.equal(verified.data.payment.status, 'confirmed');
  bal = await api('GET', '/api/balances', { token: arjun.token });
  assert.equal(bal.data.owePaise, 0);

  // Webhook replay + repeated verify never double-count
  const event = Buffer.from(JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: rzPayments.get('pay_test_1') } } }));
  const whSig = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(event).digest('hex');
  const wh = await realFetch(`${base}/api/webhooks/razorpay`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-razorpay-signature': whSig }, body: event });
  assert.equal(wh.status, 200);
  await api('POST', '/api/payments/razorpay/verify', { token: arjun.token, body: { paymentId, razorpayOrderId: orderId, razorpayPaymentId: 'pay_test_1', razorpaySignature: signature } });
  const { Settlement } = require('../../models');
  assert.equal(await Settlement.countDocuments({ payment: paymentId }), 1);
  const badWh = await realFetch(`${base}/api/webhooks/razorpay`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-razorpay-signature': 'nope' }, body: event });
  assert.equal(badWh.status, 400);

  // ── Admin dashboard ──
  const { Admin } = require('../../models');
  await Admin.create({ email: 'owner@evenly.test', name: 'Owner', role: 'superadmin', passwordHash: await bcrypt.hash('CorrectHorse123', 12) });
  await Admin.create({ email: 'help@evenly.test', name: 'Support', role: 'support', passwordHash: await bcrypt.hash('SupportPass123', 12) });
  const wrong = await api('POST', '/api/admin/auth/login', { body: { email: 'owner@evenly.test', password: 'wrong-password' } });
  assert.equal(wrong.status, 401);
  const owner = (await api('POST', '/api/admin/auth/login', { body: { email: 'owner@evenly.test', password: 'CorrectHorse123' } })).data.token;
  const support = (await api('POST', '/api/admin/auth/login', { body: { email: 'help@evenly.test', password: 'SupportPass123' } })).data.token;

  // App-user tokens can't reach admin APIs, and vice versa
  assert.equal((await api('GET', '/api/admin/stats', { token: ram.token })).status, 401);
  assert.equal((await api('GET', '/api/groups', { token: owner })).status, 401);

  const stats = await api('GET', '/api/admin/stats', { token: owner });
  assert.equal(stats.status, 200);
  assert.ok(stats.data.users.active >= 2);
  assert.equal(stats.data.payouts.pendingPaise, 10000);

  const search = await api('GET', `/api/admin/users?q=${arjun.userCode}`, { token: support });
  assert.equal(search.data.total, 1);

  // RBAC: support is read-only
  assert.equal((await api('PATCH', `/api/admin/users/${arjun.id}/status`, { token: support, body: { status: 'suspended', reason: 'test' } })).status, 403);

  // Suspend → user's session stops working → reactivate
  assert.equal((await api('PATCH', `/api/admin/users/${arjun.id}/status`, { token: owner, body: { status: 'suspended', reason: 'Fraud check' } })).status, 200);
  assert.equal((await api('GET', '/api/balances', { token: arjun.token })).status, 401);
  assert.equal((await api('POST', '/api/auth/otp/request', { body: { phone: '9840011111' } })).status, 200);
  assert.equal((await api('PATCH', `/api/admin/users/${arjun.id}/status`, { token: owner, body: { status: 'active', reason: 'Cleared' } })).status, 200);

  // Payouts: Ram is owed ₹100 collected online → admin records the payout
  const payouts = await api('GET', '/api/admin/payouts', { token: owner });
  assert.equal(payouts.data.receivers[0].totalPaise, 10000);
  const mark = await api('POST', '/api/admin/payouts/mark', { token: owner, body: { paymentIds: [paymentId], reference: 'UTR123456789' } });
  assert.equal(mark.data.updated, 1);

  const tx = await api('GET', '/api/admin/transactions?method=razorpay', { token: support });
  assert.equal(tx.data.items[0].payoutStatus, 'paid_out');
  const report = await api('GET', '/api/admin/reports', { token: support });
  assert.equal(report.status, 200);
  assert.ok(report.data.totals.signups >= 2);
  const auditRes = await api('GET', '/api/admin/audit?action=user.', { token: owner });
  assert.ok(auditRes.data.items.some((l) => l.action === 'user.suspend'));
});
