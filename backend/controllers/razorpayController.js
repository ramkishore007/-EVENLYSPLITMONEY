const env = require('../config/env');
const { Payment, Settlement, User } = require('../models');
const { asyncHandler, parseWith, badRequest, notFound, HttpError } = require('../utils/http');
const { z, objectId, rupees, note } = require('../utils/validators');
const { formatINR } = require('../utils/money');
const { withTransaction } = require('../services/transaction');
const { getGroupLedger, outstandingBetween } = require('../services/balanceService');
const rewardService = require('../services/rewardService');
const { notify } = require('../services/notificationService');
const rzp = require('../services/razorpayService');
const { serialize, validateNewPayment } = require('./paymentController');

/**
 * Mark a Razorpay payment as confirmed – exactly once – after the money is verified as CAPTURED.
 * Called from both the checkout callback and the webhook; whichever arrives first wins, the other is a no-op.
 * Payments that were superseded/cancelled locally are still recorded if money was actually captured.
 */
async function confirmGatewayPayment(paymentId, rz) {
  const result = await withTransaction(async (session) => {
    const pre = await Payment.findById(paymentId).session(session);
    if (!pre) throw notFound('Payment not found');
    if (['confirmed', 'resolved'].includes(pre.status)) return { payment: pre, already: true };
    if (rz.order_id !== pre.razorpayOrderId) throw badRequest('Order mismatch');
    if (Number(rz.amount) !== pre.amountPaise || rz.currency !== 'INR') throw badRequest('Amount mismatch');
    const before = await getGroupLedger(pre.group, { session });
    const outstandingBefore = outstandingBetween(before, pre.from, pre.to);
    const routed = env.razorpay.routeEnabled && pre.payoutStatus === 'routed';
    const p = await Payment.findOneAndUpdate(
      { _id: pre._id, status: { $in: ['initiated', 'failed', 'cancelled'] } },
      {
        $set: {
          status: 'confirmed', confirmedAt: new Date(), submittedAt: pre.submittedAt || new Date(), razorpayPaymentId: rz.id,
          gatewayMethod: rz.method, gatewayFeePaise: rz.fee ?? null, failureReason: null, payoutStatus: routed ? 'routed' : 'pending',
        },
        $push: { history: { status: 'confirmed', by: pre.from, note: `Paid via Razorpay (${rz.method || 'online'}) · ${rz.id}` } },
      },
      { new: true, session }
    );
    if (!p) return { payment: await Payment.findById(pre._id).session(session), already: true };
    await Settlement.create(
      [{ group: p.group, payment: p._id, from: p.from, to: p.to, amountPaise: p.amountPaise, kind: 'confirmed', note: p.note, outstandingBeforePaise: outstandingBefore, outstandingAfterPaise: Math.max(0, outstandingBefore - p.amountPaise) }],
      { session }
    );
    const reward = await rewardService.awardForPayment(p, p.amountPaise, session);
    return { payment: p, reward, already: false };
  });
  if (!result.already) {
    const [payer, receiver] = await Promise.all([User.findById(result.payment.from).lean(), User.findById(result.payment.to).lean()]);
    const amt = formatINR(result.payment.amountPaise);
    await notify([result.payment.to], { type: 'payment_confirmed', title: `${payer ? payer.name : 'A member'} paid you ${amt}`, body: `Paid online via Razorpay – "${result.payment.note}". ${result.payment.payoutStatus === 'routed' ? 'It is being transferred to your bank account.' : 'EVENLY will transfer it to you.'}`, link: '/balances' });
    await notify([result.payment.from], { type: 'payment_confirmed', title: 'Payment successful ✓', body: `${amt} to ${receiver ? receiver.name : 'the receiver'} – "${result.payment.note}".`, link: '/balances' });
    if (result.reward) await notify([result.reward.user], { type: 'reward', title: `+${result.reward.coins} EVENLY coins`, body: `You earned ${result.reward.coins} coins for ${result.reward.description}.`, link: '/rewards' });
  }
  return result.payment;
}

/** Fetch from Razorpay, capture if only authorized, and return the captured payment entity. */
async function loadCaptured(razorpayPaymentId, expectedPaise) {
  let rz = await rzp.fetchPayment(razorpayPaymentId);
  if (rz.status === 'authorized') rz = await rzp.capturePayment(razorpayPaymentId, expectedPaise);
  if (rz.status !== 'captured') throw new HttpError(402, rz.error_description || 'The payment was not completed.', 'PAYMENT_NOT_CAPTURED');
  return rz;
}

/** POST /api/payments/razorpay/order { groupId, toUserId, amount, note } */
const createOrder = asyncHandler(async (req, res) => {
  const data = parseWith(z.object({ groupId: objectId, toUserId: objectId, amount: rupees, note }), req.body);
  const { group, amountPaise } = await validateNewPayment(req, data);
  const recipient = await User.findById(data.toUserId).lean();
  if (!recipient || recipient.status === 'deleted') throw notFound('Recipient not found');
  const route = env.razorpay.routeEnabled && recipient.razorpayAccountId;

  const payment = await Payment.create({
    group: group._id, from: req.user._id, to: recipient._id, amountPaise, method: 'razorpay', note: data.note, status: 'initiated',
    payoutStatus: route ? 'routed' : 'pending', history: [{ status: 'initiated', by: req.user._id, note: 'Online payment started' }],
  });
  try {
    const order = await rzp.createOrder({
      amountPaise,
      receipt: String(payment._id),
      notes: { evenlyPaymentId: String(payment._id), groupId: String(group._id), from: String(req.user._id), to: String(recipient._id) },
      transfer: route ? { account: recipient.razorpayAccountId, notes: { evenlyPaymentId: String(payment._id) } } : null,
    });
    payment.razorpayOrderId = order.id;
    await payment.save();
    res.status(201).json({
      payment: await serialize(payment),
      checkout: {
        key: env.razorpay.keyId,
        orderId: order.id,
        amount: amountPaise,
        currency: 'INR',
        name: 'EVENLY',
        description: `${data.note} · ${group.name}`.slice(0, 250),
        prefill: { name: req.user.name || '', contact: req.user.phone || '', email: req.user.email || '' },
        notes: { evenlyPaymentId: String(payment._id) },
      },
    });
  } catch (e) {
    await Payment.updateOne({ _id: payment._id }, { $set: { status: 'failed', failureReason: e.message } });
    throw e;
  }
});

/** POST /api/payments/razorpay/verify – called by the app after Checkout succeeds */
const verify = asyncHandler(async (req, res) => {
  const body = parseWith(
    z.object({ paymentId: objectId, razorpayOrderId: z.string().min(5), razorpayPaymentId: z.string().min(5), razorpaySignature: z.string().min(10) }),
    req.body
  );
  const p = await Payment.findOne({ _id: body.paymentId, from: req.user._id, method: 'razorpay' });
  if (!p) throw notFound('Payment not found');
  if (p.razorpayOrderId !== body.razorpayOrderId) throw badRequest('Order mismatch');
  if (!rzp.verifyCheckoutSignature({ orderId: body.razorpayOrderId, paymentId: body.razorpayPaymentId, signature: body.razorpaySignature })) {
    throw badRequest('Payment signature is invalid', 'BAD_SIGNATURE');
  }
  const rz = await loadCaptured(body.razorpayPaymentId, p.amountPaise);
  const confirmed = await confirmGatewayPayment(p._id, rz);
  res.json({ payment: await serialize(confirmed) });
});

/** POST /api/payments/razorpay/:id/failed – user closed Checkout or the bank declined */
const markFailed = asyncHandler(async (req, res) => {
  const { reason } = parseWith(z.object({ reason: z.string().max(300).optional() }), req.body);
  await Payment.updateOne(
    { _id: req.params.id, from: req.user._id, method: 'razorpay', status: 'initiated' },
    { $set: { status: 'failed', failureReason: reason || 'Payment not completed' }, $push: { history: { status: 'failed', by: req.user._id, note: reason } } }
  );
  res.json({ ok: true });
});

/**
 * POST /api/webhooks/razorpay  (raw JSON body; configure in Razorpay Dashboard → Webhooks)
 * Events: payment.captured, order.paid, payment.failed. Guarantees payments are recorded even if
 * the app was closed before it could call /verify.
 */
const webhook = async (req, res) => {
  try {
    const raw = req.body; // Buffer (express.raw)
    if (!Buffer.isBuffer(raw) || !rzp.verifyWebhookSignature(raw, req.get('x-razorpay-signature'))) {
      return res.status(400).json({ error: { message: 'Invalid signature', code: 'BAD_SIGNATURE' } });
    }
    const event = JSON.parse(raw.toString('utf8'));
    const entity = event.payload && event.payload.payment && event.payload.payment.entity;
    if (!entity || !entity.order_id) return res.json({ ok: true, ignored: true });
    const p = await Payment.findOne({ razorpayOrderId: entity.order_id });
    if (!p) return res.json({ ok: true, ignored: true });
    if (event.event === 'payment.captured' || event.event === 'order.paid') {
      await confirmGatewayPayment(p._id, entity.status === 'captured' ? entity : await loadCaptured(entity.id, p.amountPaise));
    } else if (event.event === 'payment.failed') {
      await Payment.updateOne({ _id: p._id, status: 'initiated' }, { $set: { status: 'failed', failureReason: entity.error_description || 'Payment failed' } });
    }
    return res.json({ ok: true });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('[razorpay webhook]', e.message);
    return res.status(500).json({ error: { message: 'Webhook processing failed' } }); // Razorpay retries
  }
};

module.exports = { createOrder, verify, markFailed, webhook, confirmGatewayPayment };
