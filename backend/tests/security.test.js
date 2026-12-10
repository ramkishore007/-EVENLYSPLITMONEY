const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { verifyCheckoutSignature, verifyWebhookSignature } = require('../services/razorpayService');
const { can, permissionsFor } = require('../utils/permissions');
const { randomCode, isE164, ALPHABET } = require('../utils/ids');
const { normalizePhone } = require('../utils/validators');

const SECRET = 'test_secret_123';

test('Razorpay checkout signature: valid accepted, tampered rejected', () => {
  const orderId = 'order_ABC123';
  const paymentId = 'pay_XYZ789';
  const signature = crypto.createHmac('sha256', SECRET).update(`${orderId}|${paymentId}`).digest('hex');
  assert.equal(verifyCheckoutSignature({ orderId, paymentId, signature }, SECRET), true);
  assert.equal(verifyCheckoutSignature({ orderId, paymentId: 'pay_OTHER', signature }, SECRET), false);
  assert.equal(verifyCheckoutSignature({ orderId, paymentId, signature: signature.replace(/.$/, '0') === signature ? `${signature.slice(0, -1)}1` : `${signature.slice(0, -1)}0` }, SECRET), false);
  assert.equal(verifyCheckoutSignature({ orderId, paymentId, signature: '' }, SECRET), false);
});

test('Razorpay webhook signature uses the raw body', () => {
  const raw = Buffer.from(JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1' } } } }));
  const sig = crypto.createHmac('sha256', SECRET).update(raw).digest('hex');
  assert.equal(verifyWebhookSignature(raw, sig, SECRET), true);
  assert.equal(verifyWebhookSignature(Buffer.from(`${raw} `), sig, SECRET), false); // any change to the body fails
  assert.equal(verifyWebhookSignature(raw, sig, ''), false); // no secret configured → never trusted
});

test('RBAC matrix: support is read-only, admin manages users, only superadmin deletes & manages admins', () => {
  assert.ok(can('support', 'users:read'));
  assert.ok(!can('support', 'users:suspend'));
  assert.ok(!can('support', 'transactions:export'));
  assert.ok(can('admin', 'users:suspend'));
  assert.ok(can('admin', 'payouts:manage'));
  assert.ok(!can('admin', 'users:delete'));
  assert.ok(!can('admin', 'admins:manage'));
  assert.ok(can('superadmin', 'users:delete'));
  assert.ok(can('superadmin', 'admins:manage'));
  assert.ok(!can('user', 'users:read'));
  assert.ok(!can(undefined, 'stats:read'));
  assert.ok(permissionsFor('superadmin').length > permissionsFor('admin').length);
});

test('user codes are unique-looking and use an unambiguous alphabet', () => {
  const codes = new Set(Array.from({ length: 5000 }, () => randomCode('EVN')));
  assert.equal(codes.size, 5000);
  [...codes].slice(0, 50).forEach((c) => {
    assert.match(c, /^EVN-[0-9A-Z]{8}$/);
    [...c.slice(4)].forEach((ch) => assert.ok(ALPHABET.includes(ch)));
    assert.ok(!/[ILOU]/.test(c.slice(4)));
  });
});

test('contact numbers from address books are normalised', () => {
  assert.equal(normalizePhone('+91 98765-43210'), '+919876543210');
  assert.equal(normalizePhone('098765 43210'), '+919876543210');
  assert.equal(normalizePhone('(987) 654-3210'), '+919876543210');
  assert.equal(normalizePhone('12345'), null);
  assert.ok(isE164('+14155550123'));
  assert.ok(!isE164('9876543210'));
});
