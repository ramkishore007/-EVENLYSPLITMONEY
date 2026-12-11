const mongoose = require('mongoose');
const { Payment, Settlement, User, Group, GroupMember } = require('../models');
const { asyncHandler, parseWith, badRequest, notFound, conflict, HttpError } = require('../utils/http');
const { z, objectId, rupees, note, upiId } = require('../utils/validators');
const { toPaise, formatINR, paiseToRupeeString } = require('../utils/money');
const { withTransaction } = require('../services/transaction');
const { requireMember } = require('../services/groupAccess');
const { getGroupLedger, outstandingBetween, getUserOverview } = require('../services/balanceService');
const rewardService = require('../services/rewardService');
const { notify } = require('../services/notificationService');

const UTR = z.string().trim().regex(/^\d{12}$/, 'Enter a valid 12-digit numeric UPI reference ID.');

function buildUpiUrl({ upiId, name, amountPaise, note: tn, ref }) {
  const params = new URLSearchParams({ pa: upiId, pn: name || 'EVENLY member', am: paiseToRupeeString(amountPaise), cu: 'INR', tn: tn.slice(0, 80), tr: ref });
  return `upi://pay?${params.toString()}`;
}

async function serialize(p) {
  const users = await User.find({ _id: { $in: [p.from, p.to] } }).lean();
  const by = new Map(users.map((u) => [String(u._id), u]));
  const group = await Group.findById(p.group, 'name').lean();
  const to = by.get(String(p.to));
  // The UPI ID this payment goes to: the receiver's own, or the one the payer entered for them
  const payTo = p.upiIdUsed || (to && to.upiId) || null;
  return {
    id: String(p._id),
    groupId: String(p.group),
    groupName: group ? group.name : '',
    from: User.toPublic(by.get(String(p.from))),
    to: User.toPublic(to),
    toUpiId: payTo,
    amountPaise: p.amountPaise,
    resolvedAmountPaise: p.resolvedAmountPaise ?? null,
    method: p.method,
    note: p.note,
    utr: p.utr || null,
    status: p.status,
    disputeReason: p.disputeReason || null,
    initiatedAt: p.initiatedAt,
    submittedAt: p.submittedAt || null,
    confirmedAt: p.confirmedAt || null,
    disputedAt: p.disputedAt || null,
    resolvedAt: p.resolvedAt || null,
    history: (p.history || []).map((h) => ({ status: h.status, by: String(h.by), at: h.at, note: h.note })),
    upiUrl: p.status === 'initiated' && p.method === 'upi' && payTo ? buildUpiUrl({ upiId: payTo, name: to && to.name, amountPaise: p.amountPaise, note: p.note, ref: `EVN${p._id}` }) : null,
  };
}

/**
 * Validate a new payment against the LIVE ledger: payer must currently owe the recipient
 * (simplified plan) at least `amountPaise`, minus anything already awaiting confirmation.
 */
async function validateNewPayment(req, data) {
  const { group } = await requireMember(data.groupId, req.user._id);
  if (String(data.toUserId) === String(req.user._id)) throw badRequest('You cannot pay yourself');
  if (!(await GroupMember.exists({ group: group._id, user: data.toUserId, status: 'active' }))) throw badRequest('The recipient is not in this group');
  const amountPaise = toPaise(data.amount);
  const ledger = await getGroupLedger(group._id);
  const outstanding = outstandingBetween(ledger, req.user._id, data.toUserId);
  const awaiting = await Payment.aggregate([
    { $match: { group: group._id, from: req.user._id, to: new mongoose.Types.ObjectId(String(data.toUserId)), status: 'awaiting_confirmation' } },
    { $group: { _id: null, s: { $sum: '$amountPaise' } } },
  ]);
  const available = outstanding - (awaiting[0] ? awaiting[0].s : 0);
  if (available <= 0) throw conflict('Nothing left to pay to this member right now (payments may be awaiting confirmation).', 'NOTHING_OUTSTANDING');
  if (amountPaise > available) throw badRequest(`You can pay at most ${formatINR(available)} to this member in this group.`, 'AMOUNT_TOO_HIGH', { maxPaise: available });
  return { group, amountPaise };
}

const newPaymentSchema = z.object({ groupId: objectId, toUserId: objectId, amount: rupees, note });
// payeeUpiId: only when the receiver hasn't added a UPI ID – the payer types the one they know
const intentSchema = newPaymentSchema.extend({ payeeUpiId: upiId.optional() });

/** POST /api/payments/intent – create a UPI intent (status "initiated"). Nothing is marked paid. */
const createIntent = asyncHandler(async (req, res) => {
  const data = parseWith(intentSchema, req.body);
  const recipient = await User.findById(data.toUserId).lean();
  if (!recipient || recipient.status === 'deleted') throw notFound('Recipient not found');
  const payTo = recipient.upiId || data.payeeUpiId;
  if (!payTo) throw new HttpError(422, `${recipient.name || 'This member'} has not added a UPI ID yet. Use "Mark Paid" for cash, or ask them to add a UPI ID in Profile.`, 'RECIPIENT_NO_UPI');
  const { group, amountPaise } = await validateNewPayment(req, data);
  // Abandoned intents (no UTR submitted) to the same person are superseded
  await Payment.updateMany(
    { group: group._id, from: req.user._id, to: data.toUserId, status: 'initiated' },
    { $set: { status: 'cancelled' }, $push: { history: { status: 'cancelled', by: req.user._id, note: 'Superseded by a new payment attempt' } } }
  );
  const p = await Payment.create({
    group: group._id, from: req.user._id, to: data.toUserId, amountPaise, method: 'upi', note: data.note, upiIdUsed: payTo,
    status: 'initiated', history: [{ status: 'initiated', by: req.user._id, note: data.note }],
  });
  res.status(201).json({ payment: await serialize(p) });
});

/**
 * POST /api/payments/:id/submit { utr? } – payer says "I've paid" after coming back from
 * Google Pay / PhonePe. The 12-digit UTR is optional; the receiver still confirms before it counts.
 */
const submitReference = asyncHandler(async (req, res) => {
  const { utr } = parseWith(z.object({ utr: z.union([UTR, z.literal('')]).optional() }), req.body);
  const set = { status: 'awaiting_confirmation', submittedAt: new Date(), ...(utr ? { utr } : {}) };
  const p = await Payment.findOneAndUpdate(
    { _id: req.params.id, from: req.user._id, status: 'initiated' },
    { $set: set, $push: { history: { status: 'awaiting_confirmation', by: req.user._id, note: utr ? `UTR ${utr}` : 'Paid in UPI app' } } },
    { new: true }
  );
  if (!p) throw conflict('This payment can no longer be submitted (it may already be awaiting confirmation).', 'INVALID_STATE');
  await notify([p.to], {
    type: 'payment_awaiting_confirmation',
    title: 'Confirm a payment',
    body: `${req.user.name || 'A member'} says they paid you ${formatINR(p.amountPaise)} via UPI${utr ? ` (Ref ${utr})` : ''}${p.upiIdUsed ? ` to ${p.upiIdUsed}` : ''} – "${p.note}". Check your bank app and confirm.`,
    link: '/balances',
    data: { paymentId: String(p._id) },
  });
  res.json({ payment: await serialize(p) });
});

/** POST /api/payments/cash – "Mark Paid": a cash / off-app payment that the receiver must confirm */
const markPaid = asyncHandler(async (req, res) => {
  const data = parseWith(newPaymentSchema, req.body);
  const { group, amountPaise } = await validateNewPayment(req, data);
  const p = await Payment.create({
    group: group._id, from: req.user._id, to: data.toUserId, amountPaise, method: 'cash', note: data.note,
    status: 'awaiting_confirmation', submittedAt: new Date(),
    history: [{ status: 'awaiting_confirmation', by: req.user._id, note: `Marked paid (cash): ${data.note}` }],
  });
  await notify([p.to], {
    type: 'payment_awaiting_confirmation',
    title: 'Confirm a payment',
    body: `${req.user.name || 'A member'} marked ${formatINR(amountPaise)} as paid to you – "${p.note}". Confirm once you've received it.`,
    link: '/balances',
    data: { paymentId: String(p._id) },
  });
  res.status(201).json({ payment: await serialize(p) });
});

/** Snapshot the payer's outstanding towards the receiver before a settlement (inside the transaction) */
async function settle(p, session) {
  const before = await getGroupLedger(p.group, { session });
  return { outstandingBefore: outstandingBetween(before, p.from, p.to) };
}

/** POST /api/payments/:id/confirm – ONLY the receiver can confirm; balances change only now */
const confirmPayment = asyncHandler(async (req, res) => {
  const result = await withTransaction(async (session) => {
    const pre = await Payment.findOne({ _id: req.params.id, to: req.user._id }).session(session);
    if (!pre) throw notFound('Payment not found');
    if (pre.status !== 'awaiting_confirmation') throw conflict(pre.status === 'confirmed' ? 'This payment is already confirmed.' : 'Only payments awaiting confirmation can be confirmed.', 'INVALID_STATE');
    const s = await settle(pre, session);
    // Atomic state transition: a second (concurrent / repeated) confirm finds nothing to update
    const p = await Payment.findOneAndUpdate(
      { _id: pre._id, status: 'awaiting_confirmation' },
      { $set: { status: 'confirmed', confirmedAt: new Date() }, $push: { history: { status: 'confirmed', by: req.user._id } } },
      { new: true, session }
    );
    if (!p) throw conflict('This payment was already processed.', 'INVALID_STATE');
    await Settlement.create(
      [{ group: p.group, payment: p._id, from: p.from, to: p.to, amountPaise: p.amountPaise, kind: 'confirmed', note: p.note, outstandingBeforePaise: s.outstandingBefore, outstandingAfterPaise: Math.max(0, s.outstandingBefore - p.amountPaise) }],
      { session }
    );
    const reward = await rewardService.awardForPayment(p, p.amountPaise, session);
    return { p, reward };
  });
  await notify([result.p.from], { type: 'payment_confirmed', title: 'Payment confirmed ✓', body: `${req.user.name || 'The receiver'} confirmed your ${formatINR(result.p.amountPaise)} payment – "${result.p.note}".`, link: '/balances', data: { paymentId: String(result.p._id) } });
  if (result.reward) await notify([result.reward.user], { type: 'reward', title: `+${result.reward.coins} EVENLY coins`, body: `You earned ${result.reward.coins} coins for ${result.reward.description}.`, link: '/rewards' });
  res.json({ payment: await serialize(result.p) });
});

/** POST /api/payments/:id/dispute { reason } – receiver flags a wrong / missing payment */
const disputePayment = asyncHandler(async (req, res) => {
  const { reason } = parseWith(z.object({ reason: z.string().trim().min(3, 'Tell the payer what is wrong (at least 3 characters)').max(300).transform((s) => s.replace(/[<>]/g, '')) }), req.body);
  const p = await Payment.findOneAndUpdate(
    { _id: req.params.id, to: req.user._id, status: 'awaiting_confirmation' },
    { $set: { status: 'disputed', disputeReason: reason, disputedAt: new Date() }, $push: { history: { status: 'disputed', by: req.user._id, note: reason } } },
    { new: true }
  );
  if (!p) throw conflict('Only payments awaiting your confirmation can be disputed.', 'INVALID_STATE');
  await notify([p.from], { type: 'payment_disputed', title: 'Payment disputed', body: `${req.user.name || 'The receiver'} disputed your ${formatINR(p.amountPaise)} payment: ${reason}`, link: '/balances', data: { paymentId: String(p._id) } });
  res.json({ payment: await serialize(p) });
});

/**
 * POST /api/payments/:id/resolve { amount, note } – receiver closes a dispute with the amount
 * actually received (≤ the claimed amount). That amount then counts towards balances.
 */
const resolveDispute = asyncHandler(async (req, res) => {
  const data = parseWith(z.object({ amount: rupees, note: z.string().trim().max(300).optional() }), req.body);
  const amt = toPaise(data.amount);
  const result = await withTransaction(async (session) => {
    const pre = await Payment.findOne({ _id: req.params.id, to: req.user._id }).session(session);
    if (!pre) throw notFound('Payment not found');
    if (pre.status !== 'disputed') throw conflict('Only disputed payments can be resolved.', 'INVALID_STATE');
    if (amt > pre.amountPaise) throw badRequest(`The agreed amount can't exceed the claimed ${formatINR(pre.amountPaise)}.`);
    const s = await settle(pre, session);
    const p = await Payment.findOneAndUpdate(
      { _id: pre._id, status: 'disputed' },
      { $set: { status: 'resolved', resolvedAmountPaise: amt, resolvedAt: new Date() }, $push: { history: { status: 'resolved', by: req.user._id, note: data.note || `Agreed amount ${formatINR(amt)}` } } },
      { new: true, session }
    );
    if (!p) throw conflict('This dispute was already resolved.', 'INVALID_STATE');
    await Settlement.create(
      [{ group: p.group, payment: p._id, from: p.from, to: p.to, amountPaise: amt, kind: 'resolved', note: data.note || p.note, outstandingBeforePaise: s.outstandingBefore, outstandingAfterPaise: Math.max(0, s.outstandingBefore - amt) }],
      { session }
    );
    const reward = await rewardService.awardForPayment(p, amt, session);
    return { p, reward };
  });
  await notify([result.p.from], { type: 'payment_resolved', title: 'Dispute resolved', body: `${req.user.name || 'The receiver'} accepted ${formatINR(amt)} for "${result.p.note}". The rest stays outstanding.`, link: '/balances', data: { paymentId: String(result.p._id) } });
  if (result.reward) await notify([result.reward.user], { type: 'reward', title: `+${result.reward.coins} EVENLY coins`, body: `You earned ${result.reward.coins} coins for ${result.reward.description}.`, link: '/rewards' });
  res.json({ payment: await serialize(result.p) });
});

/** POST /api/payments/:id/resubmit { utr?, amount?, note } – payer corrects a disputed payment and asks again */
const resubmit = asyncHandler(async (req, res) => {
  const data = parseWith(z.object({ utr: UTR.optional(), amount: rupees.optional(), note }), req.body);
  const pre = await Payment.findOne({ _id: req.params.id, from: req.user._id });
  if (!pre) throw notFound('Payment not found');
  if (pre.status !== 'disputed') throw conflict('Only disputed payments can be re-submitted.', 'INVALID_STATE');
  const set = { status: 'awaiting_confirmation', note: data.note, submittedAt: new Date(), disputeReason: null };
  if (data.amount) set.amountPaise = toPaise(data.amount);
  if (data.utr) set.utr = data.utr;
  const p = await Payment.findOneAndUpdate({ _id: pre._id, status: 'disputed' }, { $set: set, $push: { history: { status: 'awaiting_confirmation', by: req.user._id, note: `Re-submitted: ${data.note}` } } }, { new: true });
  if (!p) throw conflict('This payment was already processed.', 'INVALID_STATE');
  await notify([p.to], { type: 'payment_awaiting_confirmation', title: 'Payment re-submitted', body: `${req.user.name || 'A member'} re-submitted ${formatINR(p.amountPaise)} – "${p.note}". Please confirm.`, link: '/balances', data: { paymentId: String(p._id) } });
  res.json({ payment: await serialize(p) });
});

/** POST /api/payments/:id/cancel – payer withdraws an initiated / awaiting payment */
const cancelPayment = asyncHandler(async (req, res) => {
  const p = await Payment.findOneAndUpdate(
    { _id: req.params.id, from: req.user._id, status: { $in: ['initiated', 'awaiting_confirmation'] } },
    { $set: { status: 'cancelled' }, $push: { history: { status: 'cancelled', by: req.user._id } } },
    { new: true }
  );
  if (!p) throw conflict('This payment can no longer be cancelled.', 'INVALID_STATE');
  res.json({ payment: await serialize(p) });
});

/** GET /api/payments/:id */
const getPayment = asyncHandler(async (req, res) => {
  const p = await Payment.findById(req.params.id);
  if (!p) throw notFound('Payment not found');
  const involved = [String(p.from), String(p.to)].includes(String(req.user._id));
  if (!involved) {
    await requireMember(p.group, req.user._id).catch(() => { throw notFound('Payment not found'); });
  }
  res.json({ payment: await serialize(p) });
});

/** GET /api/balances – the signed-in user's live balances, edges and payments in flight */
const balances = asyncHandler(async (req, res) => {
  const ov = await getUserOverview(req.user._id);
  const recent = await Payment.find({ $or: [{ from: req.user._id }, { to: req.user._id }], status: { $nin: ['cancelled', 'failed'] } }).sort({ updatedAt: -1 }).limit(60).lean();
  const ids = new Set([...recent.flatMap((p) => [String(p.from), String(p.to)]), ...ov.edges.flatMap((e) => [e.from, e.to])]);
  const users = await User.find({ _id: { $in: [...ids] } }).lean();
  const names = new Map(users.map((u) => [String(u._id), u]));
  const groupNames = new Map(ov.perGroup.map((g) => [String(g.group._id), g.group.name]));
  const extraGroups = recent.map((p) => String(p.group)).filter((g) => !groupNames.has(g));
  if (extraGroups.length) (await Group.find({ _id: { $in: extraGroups } }, 'name').lean()).forEach((g) => groupNames.set(String(g._id), g.name));
  res.json({
    owePaise: ov.owePaise,
    owedPaise: ov.owedPaise,
    netPaise: ov.netPaise,
    pendingCount: ov.pendingCount,
    pendingAmountPaise: ov.pendingAmountPaise,
    edges: ov.edges.map((e) => {
      const toUser = e.to === String(req.user._id) ? null : names.get(e.to) || null;
      return { groupId: e.groupId, groupName: e.groupName, from: e.fromUser, to: e.toUser, amountPaise: e.amountPaise, toHasUpi: toUser ? !!toUser.upiId : null };
    }),
    payments: recent.map((p) => ({
      id: String(p._id),
      groupId: String(p.group),
      groupName: groupNames.get(String(p.group)) || '',
      from: User.toPublic(names.get(String(p.from))),
      to: User.toPublic(names.get(String(p.to))),
      amountPaise: p.amountPaise,
      resolvedAmountPaise: p.resolvedAmountPaise ?? null,
      method: p.method,
      note: p.note,
      utr: p.utr || null,
      status: p.status,
      disputeReason: p.disputeReason || null,
      date: p.confirmedAt || p.resolvedAt || p.disputedAt || p.submittedAt || p.initiatedAt,
    })),
  });
});

module.exports = { serialize, validateNewPayment, createIntent, submitReference, markPaid, confirmPayment, disputePayment, resolveDispute, resubmit, cancelPayment, getPayment, balances, buildUpiUrl };
