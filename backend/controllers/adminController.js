const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const env = require('../config/env');
const {
  Admin, AdminAuditLog, User, Group, GroupMember, Expense, Payment, Reward, UserPreference, Notification,
} = require('../models');
const { asyncHandler, parseWith, badRequest, notFound, conflict, unauthorized, forbidden, HttpError } = require('../utils/http');
const { z, objectId, upiId } = require('../utils/validators');
const { signAdminToken, audit } = require('../middleware/adminAuth');
const { permissionsFor } = require('../utils/permissions');
const { getUserOverview, getGroupLedger } = require('../services/balanceService');
const { totalCoins } = require('../services/rewardService');
const { paiseToRupeeString } = require('../utils/money');

/* ── helpers ───────────────────────────────────────────── */
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PASSWORD = z.string().min(12, 'Password must be at least 12 characters').max(128)
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Password must contain letters and numbers');

function paging(q) {
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const limit = Math.min(100, Math.max(5, parseInt(q.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}
function dateRange(q, field = 'createdAt') {
  const r = {};
  if (q.from) { const d = new Date(`${q.from}T00:00:00`); if (!Number.isNaN(d.getTime())) r.$gte = d; }
  if (q.to) { const d = new Date(`${q.to}T23:59:59.999`); if (!Number.isNaN(d.getTime())) r.$lte = d; }
  return Object.keys(r).length ? { [field]: r } : {};
}
const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
const toCsv = (rows) => (rows.length ? [Object.keys(rows[0]).join(','), ...rows.map((r) => Object.values(r).map(csvCell).join(','))].join('\r\n') : '');
const userBrief = (u) => (u ? { id: String(u._id), userCode: u.userCode, name: u.name || '', phone: u.phone || null, status: u.status } : null);

/* ── auth ──────────────────────────────────────────────── */

/** POST /api/admin/auth/login { email, password } */
const login = asyncHandler(async (req, res) => {
  const { email, password } = parseWith(z.object({ email: z.string().email().max(254), password: z.string().min(1).max(128) }), req.body);
  const admin = await Admin.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  const fail = async () => {
    await audit(req, 'auth.login_failed', { targetType: 'admin', targetId: admin && admin._id, details: { email } });
    throw unauthorized('Incorrect email or password');
  };
  if (!admin || admin.status !== 'active') return fail();
  if (admin.lockedUntil && admin.lockedUntil > new Date()) {
    throw new HttpError(423, `Too many failed attempts. Try again after ${admin.lockedUntil.toLocaleTimeString('en-IN')}.`, 'ACCOUNT_LOCKED');
  }
  const ok = await bcrypt.compare(password, admin.passwordHash);
  if (!ok) {
    admin.failedLogins = (admin.failedLogins || 0) + 1;
    if (admin.failedLogins >= env.admin.maxFailedLogins) {
      admin.lockedUntil = new Date(Date.now() + env.admin.lockMinutes * 60000);
      admin.failedLogins = 0;
    }
    await admin.save();
    return fail();
  }
  admin.failedLogins = 0;
  admin.lockedUntil = undefined;
  admin.lastLoginAt = new Date();
  admin.lastLoginIp = req.ip;
  await admin.save();
  req.admin = admin;
  await audit(req, 'auth.login', { targetType: 'admin', targetId: admin._id });
  return res.json({ token: signAdminToken(admin), admin: admin.toSafe(), permissions: permissionsFor(admin.role) });
});

/** GET /api/admin/auth/me */
const me = asyncHandler(async (req, res) => {
  res.json({ admin: req.admin.toSafe(), permissions: permissionsFor(req.admin.role) });
});

/** POST /api/admin/auth/logout – revokes all of this admin's sessions */
const logout = asyncHandler(async (req, res) => {
  await Admin.updateOne({ _id: req.admin._id }, { $inc: { tokenVersion: 1 } });
  await audit(req, 'auth.logout', { targetType: 'admin', targetId: req.admin._id });
  res.json({ ok: true });
});

/** POST /api/admin/auth/password { currentPassword, newPassword } */
const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = parseWith(z.object({ currentPassword: z.string().min(1), newPassword: PASSWORD }), req.body);
  const admin = await Admin.findById(req.admin._id).select('+passwordHash');
  if (!(await bcrypt.compare(currentPassword, admin.passwordHash))) throw badRequest('Current password is incorrect');
  admin.passwordHash = await bcrypt.hash(newPassword, 12);
  admin.passwordChangedAt = new Date();
  admin.tokenVersion += 1;
  await admin.save();
  await audit(req, 'auth.password_changed', { targetType: 'admin', targetId: admin._id });
  res.json({ token: signAdminToken(admin), admin: admin.toSafe() });
});

/* ── overview ──────────────────────────────────────────── */

/** GET /api/admin/stats */
const stats = asyncHandler(async (req, res) => {
  const since7 = new Date(Date.now() - 7 * 86400000);
  const since30 = new Date(Date.now() - 30 * 86400000);
  const [byStatus, new7, new30, groups, expenseAgg, paymentAgg, payoutAgg, disputed] = await Promise.all([
    User.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    User.countDocuments({ createdAt: { $gte: since7 }, status: { $ne: 'invited' } }),
    User.countDocuments({ createdAt: { $gte: since30 }, status: { $ne: 'invited' } }),
    Group.countDocuments({}),
    Expense.aggregate([{ $match: { status: 'active' } }, { $group: { _id: null, n: { $sum: 1 }, total: { $sum: '$amountPaise' } } }]),
    Payment.aggregate([{ $group: { _id: { status: '$status', method: '$method' }, n: { $sum: 1 }, total: { $sum: '$amountPaise' } } }]),
    Payment.aggregate([{ $match: { method: 'razorpay', status: 'confirmed', payoutStatus: 'pending' } }, { $group: { _id: null, n: { $sum: 1 }, total: { $sum: '$amountPaise' } } }]),
    Payment.countDocuments({ status: 'disputed' }),
  ]);
  const users = Object.fromEntries(byStatus.map((r) => [r._id, r.n]));
  const settled = paymentAgg.filter((r) => ['confirmed', 'resolved'].includes(r._id.status));
  res.json({
    users: { active: users.active || 0, invited: users.invited || 0, suspended: users.suspended || 0, deleted: users.deleted || 0, new7, new30 },
    groups,
    expenses: { count: expenseAgg[0] ? expenseAgg[0].n : 0, totalPaise: expenseAgg[0] ? expenseAgg[0].total : 0 },
    payments: {
      settledCount: settled.reduce((a, r) => a + r.n, 0),
      settledPaise: settled.reduce((a, r) => a + r.total, 0),
      onlinePaise: settled.filter((r) => r._id.method === 'razorpay').reduce((a, r) => a + r.total, 0),
      awaitingConfirmation: paymentAgg.filter((r) => r._id.status === 'awaiting_confirmation').reduce((a, r) => a + r.n, 0),
      failed: paymentAgg.filter((r) => r._id.status === 'failed').reduce((a, r) => a + r.n, 0),
      disputed,
    },
    payouts: { pendingCount: payoutAgg[0] ? payoutAgg[0].n : 0, pendingPaise: payoutAgg[0] ? payoutAgg[0].total : 0 },
    config: { phoneAuth: env.phoneAuth, razorpay: env.razorpay.enabled, razorpayRoute: env.razorpay.routeEnabled },
  });
});

/* ── users ─────────────────────────────────────────────── */

/** GET /api/admin/users?q=&status=&method=&platform=&from=&to=&sort=&page=&limit= */
const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = { ...dateRange(req.query) };
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.method) filter['registration.method'] = String(req.query.method);
  if (req.query.platform) filter['registration.platform'] = String(req.query.platform);
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(String(req.query.q).trim().slice(0, 60)), 'i');
    const digits = String(req.query.q).replace(/\D/g, '');
    filter.$or = [{ name: rx }, { email: rx }, { userCode: rx }, { upiId: rx }, ...(digits.length >= 4 ? [{ phone: new RegExp(escapeRegex(digits)) }] : [])];
  }
  const SORTS = { newest: { createdAt: -1 }, oldest: { createdAt: 1 }, name: { name: 1 }, lastLogin: { lastLoginAt: -1 } };
  const sort = SORTS[req.query.sort] || SORTS.newest;
  const [items, total] = await Promise.all([User.find(filter).sort(sort).skip(skip).limit(limit).lean(), User.countDocuments(filter)]);
  const counts = await GroupMember.aggregate([{ $match: { user: { $in: items.map((u) => u._id) }, status: 'active' } }, { $group: { _id: '$user', n: { $sum: 1 } } }]);
  const countBy = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({
    page, limit, total, pages: Math.max(1, Math.ceil(total / limit)),
    items: items.map((u) => ({
      ...userBrief(u), email: u.email || null, upiId: u.upiId || null, registration: u.registration || null, loginCount: u.loginCount || 0,
      lastLoginAt: u.lastLoginAt || null, createdAt: u.createdAt, groupCount: countBy.get(String(u._id)) || 0,
    })),
  });
});

/** GET /api/admin/users/:id */
const getUser = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('User not found');
  const u = await User.findById(req.params.id).lean();
  if (!u) throw notFound('User not found');
  const [memberships, ov, payments, expenses, coins, rewardsCount] = await Promise.all([
    GroupMember.find({ user: u._id }).populate('group', 'name type').lean(),
    getUserOverview(u._id),
    Payment.find({ $or: [{ from: u._id }, { to: u._id }] }).sort({ createdAt: -1 }).limit(50).populate('from to', 'name userCode').populate('group', 'name').lean(),
    Expense.find({ $or: [{ paidBy: u._id }, { createdBy: u._id }] }).sort({ createdAt: -1 }).limit(30).populate('group', 'name').lean(),
    totalCoins(u._id),
    Reward.countDocuments({ user: u._id }),
  ]);
  res.json({
    user: {
      ...userBrief(u), email: u.email || null, upiId: u.upiId || null, razorpayAccountId: u.razorpayAccountId || null, registration: u.registration || null,
      loginCount: u.loginCount || 0, lastLoginAt: u.lastLoginAt || null, lastLoginPlatform: u.lastLoginPlatform || null, createdAt: u.createdAt,
      suspendedAt: u.suspendedAt || null, suspendedReason: u.suspendedReason || null, onboardingCompleted: !!u.onboardingCompleted,
    },
    balances: { owePaise: ov.owePaise, owedPaise: ov.owedPaise, netPaise: ov.netPaise },
    rewards: { coins, count: rewardsCount },
    groups: memberships.filter((m) => m.group).map((m) => ({ id: String(m.group._id), name: m.group.name, type: m.group.type, role: m.role, status: m.status, joinedAt: m.joinedAt })),
    payments: payments.map((p) => ({
      id: String(p._id), group: p.group ? p.group.name : '', direction: String(p.from._id) === String(u._id) ? 'out' : 'in',
      counterparty: String(p.from._id) === String(u._id) ? userBrief(p.to) : userBrief(p.from), amountPaise: p.amountPaise, status: p.status, method: p.method,
      note: p.note, utr: p.utr || null, razorpayPaymentId: p.razorpayPaymentId || null, createdAt: p.createdAt,
    })),
    expenses: expenses.map((e) => ({ id: String(e._id), title: e.title, group: e.group ? e.group.name : '', amountPaise: e.amountPaise, status: e.status, isPrivate: e.isPrivate, date: e.date })),
  });
});

/** PATCH /api/admin/users/:id { name?, upiId?, razorpayAccountId? } – account management */
const updateUser = asyncHandler(async (req, res) => {
  const data = parseWith(
    z.object({
      name: z.string().trim().min(2).max(60).optional(),
      upiId: z.union([upiId, z.literal('')]).optional(),
      razorpayAccountId: z.union([z.string().trim().regex(/^acc_[A-Za-z0-9]{6,30}$/, 'Linked account IDs look like acc_XXXXXXXX'), z.literal('')]).optional(),
    }),
    req.body
  );
  const u = await User.findById(req.params.id);
  if (!u || u.status === 'deleted') throw notFound('User not found');
  const changes = {};
  Object.entries(data).forEach(([k, v]) => { if ((u[k] || '') !== v) { changes[k] = { from: u[k] || '', to: v }; u[k] = v || undefined; } });
  await u.save();
  await audit(req, 'user.update', { targetType: 'user', targetId: u._id, details: changes });
  res.json({ ok: true, changes });
});

/** PATCH /api/admin/users/:id/status { status: 'active'|'suspended', reason } */
const setUserStatus = asyncHandler(async (req, res) => {
  const { status, reason } = parseWith(z.object({ status: z.enum(['active', 'suspended']), reason: z.string().trim().min(3, 'Give a reason (at least 3 characters)').max(300) }), req.body);
  const u = await User.findById(req.params.id);
  if (!u) throw notFound('User not found');
  if (u.status === 'deleted') throw conflict('Deleted accounts cannot be changed');
  if (u.status === 'invited' && status === 'suspended') throw conflict('This person has not signed up yet');
  if (status === 'suspended') {
    Object.assign(u, { status: 'suspended', suspendedAt: new Date(), suspendedReason: reason, suspendedBy: req.admin._id });
    u.tokenVersion += 1; // revoke all sessions immediately
  } else {
    Object.assign(u, { status: 'active', suspendedAt: undefined, suspendedReason: undefined, suspendedBy: undefined });
  }
  await u.save();
  await audit(req, status === 'suspended' ? 'user.suspend' : 'user.reactivate', { targetType: 'user', targetId: u._id, details: { reason } });
  res.json({ ok: true, status: u.status });
});

/** POST /api/admin/users/:id/logout – sign the user out of every device */
const forceLogout = asyncHandler(async (req, res) => {
  const r = await User.updateOne({ _id: req.params.id }, { $inc: { tokenVersion: 1 } });
  if (!r.matchedCount) throw notFound('User not found');
  await audit(req, 'user.force_logout', { targetType: 'user', targetId: req.params.id });
  res.json({ ok: true });
});

/** DELETE /api/admin/users/:id { reason } – superadmin; anonymises (financial records stay consistent for other members) */
const deleteUser = asyncHandler(async (req, res) => {
  const { reason } = parseWith(z.object({ reason: z.string().trim().min(3).max(300) }), req.body);
  const u = await User.findById(req.params.id);
  if (!u || u.status === 'deleted') throw notFound('User not found');
  const snapshot = { userCode: u.userCode, name: u.name, phone: u.phone };
  await User.updateOne(
    { _id: u._id },
    { $set: { name: 'Deleted user', status: 'deleted', deletedAt: new Date() }, $unset: { phone: 1, email: 1, firebaseUid: 1, googleId: 1, appleId: 1, upiId: 1, avatarPath: 1, razorpayAccountId: 1 }, $inc: { tokenVersion: 1 } }
  );
  await GroupMember.updateMany({ user: u._id }, { $set: { status: 'left' } });
  await UserPreference.deleteOne({ user: u._id });
  await Notification.deleteMany({ user: u._id });
  await audit(req, 'user.delete', { targetType: 'user', targetId: u._id, details: { reason, ...snapshot } });
  res.json({ ok: true });
});

/* ── groups ────────────────────────────────────────────── */

/** GET /api/admin/groups?q=&page= */
const listGroups = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = { ...dateRange(req.query) };
  if (req.query.q) filter.$or = [{ name: new RegExp(escapeRegex(String(req.query.q).slice(0, 60)), 'i') }, { inviteCode: String(req.query.q).toUpperCase() }];
  const [items, total] = await Promise.all([Group.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('host', 'name userCode phone status').lean(), Group.countDocuments(filter)]);
  const ids = items.map((g) => g._id);
  const [members, spend] = await Promise.all([
    GroupMember.aggregate([{ $match: { group: { $in: ids }, status: 'active' } }, { $group: { _id: '$group', n: { $sum: 1 } } }]),
    Expense.aggregate([{ $match: { group: { $in: ids }, status: 'active' } }, { $group: { _id: '$group', n: { $sum: 1 }, total: { $sum: '$amountPaise' } } }]),
  ]);
  const m = new Map(members.map((r) => [String(r._id), r.n]));
  const s = new Map(spend.map((r) => [String(r._id), r]));
  res.json({
    page, limit, total, pages: Math.max(1, Math.ceil(total / limit)),
    items: items.map((g) => ({ id: String(g._id), name: g.name, type: g.type, inviteCode: g.inviteCode, host: userBrief(g.host), memberCount: m.get(String(g._id)) || 0, expenseCount: (s.get(String(g._id)) || {}).n || 0, totalSpentPaise: (s.get(String(g._id)) || {}).total || 0, createdAt: g.createdAt })),
  });
});

/** GET /api/admin/groups/:id */
const getGroup = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('Group not found');
  const g = await Group.findById(req.params.id).populate('host', 'name userCode phone status').lean();
  if (!g) throw notFound('Group not found');
  const [members, ledger, expenses, payments] = await Promise.all([
    GroupMember.find({ group: g._id }).populate('user', 'name userCode phone status').lean(),
    getGroupLedger(g._id),
    Expense.find({ group: g._id }).sort({ date: -1 }).limit(100).populate('paidBy', 'name userCode').lean(),
    Payment.find({ group: g._id }).sort({ createdAt: -1 }).limit(100).populate('from to', 'name userCode').lean(),
  ]);
  res.json({
    group: { id: String(g._id), name: g.name, type: g.type, inviteCode: g.inviteCode, host: userBrief(g.host), createdAt: g.createdAt },
    totalSpentPaise: ledger.totalSpentPaise,
    members: members.filter((x) => x.user).map((x) => ({ ...userBrief(x.user), role: x.role, membership: x.status, netPaise: ledger.net.get(String(x.user._id)) || 0 })),
    expenses: expenses.map((e) => ({ id: String(e._id), title: e.title, amountPaise: e.amountPaise, paidBy: userBrief(e.paidBy), status: e.status, isPrivate: e.isPrivate, date: e.date })),
    payments: payments.map((p) => ({ id: String(p._id), from: userBrief(p.from), to: userBrief(p.to), amountPaise: p.amountPaise, status: p.status, method: p.method, createdAt: p.createdAt })),
  });
});

/* ── transactions & payouts ────────────────────────────── */

async function transactionFilter(q) {
  const filter = { ...dateRange(q) };
  if (q.status) filter.status = String(q.status);
  if (q.method) filter.method = String(q.method);
  if (q.payout) filter.payoutStatus = String(q.payout);
  const min = parseFloat(q.min);
  const max = parseFloat(q.max);
  if (Number.isFinite(min) || Number.isFinite(max)) {
    filter.amountPaise = {};
    if (Number.isFinite(min)) filter.amountPaise.$gte = Math.round(min * 100);
    if (Number.isFinite(max)) filter.amountPaise.$lte = Math.round(max * 100);
  }
  if (q.q) {
    const term = String(q.q).trim().slice(0, 60);
    const rx = new RegExp(escapeRegex(term), 'i');
    const users = await User.find({ $or: [{ name: rx }, { userCode: rx }, { phone: rx }] }, '_id').limit(200).lean();
    const ids = users.map((u) => u._id);
    filter.$or = [{ utr: term }, { razorpayPaymentId: term }, { razorpayOrderId: term }, { note: rx }, { from: { $in: ids } }, { to: { $in: ids } }, ...(mongoose.isValidObjectId(term) ? [{ _id: term }] : [])];
  }
  return filter;
}
const txRow = (p) => ({
  id: String(p._id), createdAt: p.createdAt, group: p.group ? { id: String(p.group._id), name: p.group.name } : null,
  from: userBrief(p.from), to: userBrief(p.to), amountPaise: p.amountPaise, resolvedAmountPaise: p.resolvedAmountPaise ?? null, status: p.status, method: p.method,
  note: p.note, utr: p.utr || null, razorpayOrderId: p.razorpayOrderId || null, razorpayPaymentId: p.razorpayPaymentId || null, gatewayMethod: p.gatewayMethod || null,
  payoutStatus: p.payoutStatus, payoutReference: p.payoutReference || null, disputeReason: p.disputeReason || null, failureReason: p.failureReason || null,
  confirmedAt: p.confirmedAt || null,
});

/** GET /api/admin/transactions?status=&method=&payout=&from=&to=&min=&max=&q=&page= */
const listTransactions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = await transactionFilter(req.query);
  const [items, total, sum] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('from to', 'name userCode phone status').populate('group', 'name').lean(),
    Payment.countDocuments(filter),
    Payment.aggregate([{ $match: filter }, { $group: { _id: null, total: { $sum: '$amountPaise' } } }]),
  ]);
  res.json({ page, limit, total, pages: Math.max(1, Math.ceil(total / limit)), totalAmountPaise: sum[0] ? sum[0].total : 0, items: items.map(txRow) });
});

/** GET /api/admin/transactions/export – CSV with the same filters (max 50,000 rows) */
const exportTransactions = asyncHandler(async (req, res) => {
  const filter = await transactionFilter(req.query);
  const items = await Payment.find(filter).sort({ createdAt: -1 }).limit(50000).populate('from to', 'name userCode phone status').populate('group', 'name').lean();
  const rows = items.map(txRow).map((t) => ({
    id: t.id, date: new Date(t.createdAt).toISOString(), group: t.group ? t.group.name : '', fromCode: t.from && t.from.userCode, fromName: t.from && t.from.name,
    toCode: t.to && t.to.userCode, toName: t.to && t.to.name, amount: paiseToRupeeString(t.amountPaise), status: t.status, method: t.method, note: t.note,
    utr: t.utr || '', razorpayPaymentId: t.razorpayPaymentId || '', payoutStatus: t.payoutStatus, payoutReference: t.payoutReference || '',
  }));
  await audit(req, 'transactions.export', { details: { filter: req.query, rows: rows.length } });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="EVENLY_transactions_${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(`﻿${toCsv(rows)}`);
});

/** GET /api/admin/payouts – online payments EVENLY collected that still need to reach the receiver */
const listPayouts = asyncHandler(async (req, res) => {
  const status = ['pending', 'paid_out', 'routed'].includes(req.query.status) ? req.query.status : 'pending';
  const items = await Payment.find({ method: 'razorpay', status: 'confirmed', payoutStatus: status }).sort({ confirmedAt: 1 }).limit(500).populate('from to', 'name userCode phone upiId status').populate('group', 'name').lean();
  const byReceiver = new Map();
  items.forEach((p) => {
    const k = String(p.to._id);
    if (!byReceiver.has(k)) byReceiver.set(k, { receiver: { ...userBrief(p.to), upiId: p.to.upiId || null }, totalPaise: 0, payments: [] });
    const r = byReceiver.get(k);
    r.totalPaise += p.amountPaise;
    r.payments.push(txRow(p));
  });
  res.json({ status, receivers: [...byReceiver.values()].sort((a, b) => b.totalPaise - a.totalPaise) });
});

/** POST /api/admin/payouts/mark { paymentIds: [], reference } – record a bank/UPI payout made to the receiver */
const markPaidOut = asyncHandler(async (req, res) => {
  const { paymentIds, reference } = parseWith(z.object({ paymentIds: z.array(objectId).min(1).max(200), reference: z.string().trim().min(3, 'Enter the payout reference (UTR / bank ref)').max(100) }), req.body);
  const r = await Payment.updateMany(
    { _id: { $in: paymentIds }, method: 'razorpay', status: 'confirmed', payoutStatus: 'pending' },
    { $set: { payoutStatus: 'paid_out', payoutReference: reference, paidOutAt: new Date(), paidOutBy: req.admin._id } }
  );
  await audit(req, 'payout.mark_paid', { targetType: 'payment', details: { paymentIds, reference, updated: r.modifiedCount } });
  res.json({ updated: r.modifiedCount });
});

/* ── reports ───────────────────────────────────────────── */

/** GET /api/admin/reports?from=YYYY-MM-DD&to=YYYY-MM-DD → daily series + breakdowns */
async function buildReport(q) {
  const to = q.to ? new Date(`${q.to}T23:59:59.999`) : new Date();
  const from = q.from ? new Date(`${q.from}T00:00:00`) : new Date(to.getTime() - 29 * 86400000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) throw badRequest('Invalid date range');
  if (to - from > 366 * 86400000) throw badRequest('Choose a range of at most one year');
  const tz = 'Asia/Kolkata';
  const day = (field) => ({ $dateToString: { format: '%Y-%m-%d', date: `$${field}`, timezone: tz } });
  const [signups, payments, expenses, methods, statuses, topGroups] = await Promise.all([
    User.aggregate([{ $match: { 'registration.at': { $gte: from, $lte: to } } }, { $group: { _id: day('registration.at'), n: { $sum: 1 } } }]),
    Payment.aggregate([{ $match: { status: { $in: ['confirmed', 'resolved'] }, confirmedAt: { $gte: from, $lte: to } } }, { $group: { _id: day('confirmedAt'), n: { $sum: 1 }, total: { $sum: '$amountPaise' }, online: { $sum: { $cond: [{ $eq: ['$method', 'razorpay'] }, '$amountPaise', 0] } } } }]),
    Expense.aggregate([{ $match: { status: 'active', createdAt: { $gte: from, $lte: to } } }, { $group: { _id: day('createdAt'), n: { $sum: 1 }, total: { $sum: '$amountPaise' } } }]),
    Payment.aggregate([{ $match: { createdAt: { $gte: from, $lte: to }, status: { $in: ['confirmed', 'resolved'] } } }, { $group: { _id: '$method', n: { $sum: 1 }, total: { $sum: '$amountPaise' } } }]),
    Payment.aggregate([{ $match: { createdAt: { $gte: from, $lte: to } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Expense.aggregate([{ $match: { status: 'active', createdAt: { $gte: from, $lte: to } } }, { $group: { _id: '$group', total: { $sum: '$amountPaise' }, n: { $sum: 1 } } }, { $sort: { total: -1 } }, { $limit: 10 }, { $lookup: { from: 'groups', localField: '_id', foreignField: '_id', as: 'g' } }]),
  ]);
  const index = (rows) => new Map(rows.map((r) => [r._id, r]));
  const S = index(signups); const P = index(payments); const E = index(expenses);
  const series = [];
  for (let d = new Date(from); d <= to; d = new Date(d.getTime() + 86400000)) {
    const k = d.toLocaleDateString('en-CA', { timeZone: tz });
    if (series.length && series[series.length - 1].date === k) continue;
    series.push({ date: k, signups: (S.get(k) || {}).n || 0, payments: (P.get(k) || {}).n || 0, settledPaise: (P.get(k) || {}).total || 0, onlinePaise: (P.get(k) || {}).online || 0, expenses: (E.get(k) || {}).n || 0, expensePaise: (E.get(k) || {}).total || 0 });
  }
  return {
    from: from.toISOString(), to: to.toISOString(), series,
    totals: series.reduce((a, r) => ({ signups: a.signups + r.signups, payments: a.payments + r.payments, settledPaise: a.settledPaise + r.settledPaise, onlinePaise: a.onlinePaise + r.onlinePaise, expenses: a.expenses + r.expenses, expensePaise: a.expensePaise + r.expensePaise }), { signups: 0, payments: 0, settledPaise: 0, onlinePaise: 0, expenses: 0, expensePaise: 0 }),
    byMethod: methods.map((m) => ({ method: m._id, count: m.n, totalPaise: m.total })),
    byStatus: statuses.map((s) => ({ status: s._id, count: s.n })),
    topGroups: topGroups.map((g) => ({ id: String(g._id), name: g.g[0] ? g.g[0].name : '(deleted)', expenses: g.n, totalPaise: g.total })),
  };
}
const reports = asyncHandler(async (req, res) => res.json(await buildReport(req.query)));
const exportReport = asyncHandler(async (req, res) => {
  const r = await buildReport(req.query);
  const rows = r.series.map((s) => ({ date: s.date, signups: s.signups, expenses: s.expenses, expenseAmount: paiseToRupeeString(s.expensePaise), settlements: s.payments, settledAmount: paiseToRupeeString(s.settledPaise), onlineAmount: paiseToRupeeString(s.onlinePaise) }));
  await audit(req, 'reports.export', { details: { from: req.query.from, to: req.query.to } });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="EVENLY_report_${r.series[0] ? r.series[0].date : ''}_${r.series.length ? r.series[r.series.length - 1].date : ''}.csv"`);
  res.send(`﻿${toCsv(rows)}`);
});

/* ── admin accounts (superadmin) ───────────────────────── */

const listAdmins = asyncHandler(async (req, res) => {
  const admins = await Admin.find({}).sort({ createdAt: 1 });
  res.json({ admins: admins.map((a) => a.toSafe()) });
});

const createAdmin = asyncHandler(async (req, res) => {
  const data = parseWith(z.object({ email: z.string().email().max(254), name: z.string().trim().min(2).max(60), role: z.enum(['superadmin', 'admin', 'support']), password: PASSWORD }), req.body);
  if (await Admin.exists({ email: data.email.toLowerCase() })) throw conflict('An admin with this email already exists');
  const a = await Admin.create({ email: data.email, name: data.name, role: data.role, passwordHash: await bcrypt.hash(data.password, 12), createdBy: req.admin._id, passwordChangedAt: new Date() });
  await audit(req, 'admin.create', { targetType: 'admin', targetId: a._id, details: { email: a.email, role: a.role } });
  res.status(201).json({ admin: a.toSafe() });
});

const updateAdmin = asyncHandler(async (req, res) => {
  const data = parseWith(z.object({ role: z.enum(['superadmin', 'admin', 'support']).optional(), status: z.enum(['active', 'disabled']).optional(), password: PASSWORD.optional() }), req.body);
  const a = await Admin.findById(req.params.id);
  if (!a) throw notFound('Admin not found');
  if (String(a._id) === String(req.admin._id) && (data.role && data.role !== 'superadmin' || data.status === 'disabled')) throw forbidden('You cannot demote or disable your own account');
  if ((data.role && data.role !== 'superadmin') || data.status === 'disabled') {
    const others = await Admin.countDocuments({ _id: { $ne: a._id }, role: 'superadmin', status: 'active' });
    if (a.role === 'superadmin' && !others) throw conflict('At least one active superadmin is required');
  }
  if (data.role) a.role = data.role;
  if (data.status) a.status = data.status;
  if (data.password) { a.passwordHash = await bcrypt.hash(data.password, 12); a.passwordChangedAt = new Date(); }
  if (data.role || data.status || data.password) a.tokenVersion += 1; // re-login with new rights
  await a.save();
  await audit(req, 'admin.update', { targetType: 'admin', targetId: a._id, details: { role: data.role, status: data.status, passwordReset: !!data.password } });
  res.json({ admin: a.toSafe() });
});

/* ── audit log ─────────────────────────────────────────── */

const auditLog = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = { ...dateRange(req.query) };
  if (req.query.action) filter.action = new RegExp(`^${escapeRegex(String(req.query.action))}`);
  if (req.query.targetId) filter.targetId = String(req.query.targetId);
  const [items, total] = await Promise.all([AdminAuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), AdminAuditLog.countDocuments(filter)]);
  res.json({ page, limit, total, pages: Math.max(1, Math.ceil(total / limit)), items: items.map((l) => ({ id: String(l._id), at: l.createdAt, adminEmail: l.adminEmail, action: l.action, targetType: l.targetType, targetId: l.targetId || null, details: l.details || null, ip: l.ip })) });
});

module.exports = {
  login, me, logout, changePassword, stats, listUsers, getUser, updateUser, setUserStatus, forceLogout, deleteUser,
  listGroups, getGroup, listTransactions, exportTransactions, listPayouts, markPaidOut, reports, exportReport,
  listAdmins, createAdmin, updateAdmin, auditLog, PASSWORD,
};
