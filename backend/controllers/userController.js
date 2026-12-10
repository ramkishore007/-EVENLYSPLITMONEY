const { User, UserPreference, GroupMember, Payment, Expense, ExpenseParticipant, Notification, Group } = require('../models');
const { asyncHandler, parseWith, badRequest, conflict } = require('../utils/http');
const { z, upiId, normalizePhone } = require('../utils/validators');
const { sniff, saveBuffer, removeStored } = require('../services/fileStorage');
const { getUserOverview } = require('../services/balanceService');
const { buildGroupCards } = require('../services/groupSummary');
const { totalCoins } = require('../services/rewardService');
const { paiseToRupeeString } = require('../utils/money');

/** PATCH /api/users/me { name?, upiId? } */
const updateMe = asyncHandler(async (req, res) => {
  const data = parseWith(
    z.object({
      name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60).transform((s) => s.replace(/[<>]/g, '')).optional(),
      upiId: z.union([upiId, z.literal('')]).optional(),
    }),
    req.body
  );
  if (data.name !== undefined) req.user.name = data.name;
  if (data.upiId !== undefined) req.user.upiId = data.upiId || undefined;
  await req.user.save();
  res.json({ user: req.user.toSelf() });
});

/** POST /api/users/me/avatar (multipart: avatar) */
const uploadAvatar = asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest('Choose a photo to upload');
  const kind = sniff(req.file.buffer, ['image/jpeg', 'image/png']);
  const name = await saveBuffer('avatars', req.file.buffer, kind.ext);
  const old = req.user.avatarPath;
  req.user.avatarPath = `avatars/${name}`;
  await req.user.save();
  if (old) await removeStored('avatars', old.replace(/^avatars\//, ''));
  res.json({ user: req.user.toSelf() });
});

/** PATCH /api/users/me/onboarding { completed: boolean } */
const setOnboarding = asyncHandler(async (req, res) => {
  const { completed } = parseWith(z.object({ completed: z.boolean() }), req.body);
  req.user.onboardingCompleted = completed;
  await req.user.save();
  res.json({ user: req.user.toSelf() });
});

/** PATCH /api/users/me/tour { completed: boolean } – help tour finished or skipped */
const setTour = asyncHandler(async (req, res) => {
  const { completed } = parseWith(z.object({ completed: z.boolean() }), req.body);
  req.user.tourCompleted = completed;
  await req.user.save();
  res.json({ user: req.user.toSelf() });
});

/** GET /api/users/me/dashboard – every number is computed from DB records */
const dashboard = asyncHandler(async (req, res) => {
  const ov = await getUserOverview(req.user._id);
  const groups = await buildGroupCards(req.user._id, ov.perGroup);
  const coins = await totalCoins(req.user._id);
  const unread = await Notification.countDocuments({ user: req.user._id, readAt: null });
  res.json({
    netPaise: ov.netPaise,
    owePaise: ov.owePaise,
    owedPaise: ov.owedPaise,
    pendingCount: ov.pendingCount,
    pendingAmountPaise: ov.pendingAmountPaise,
    activeGroupCount: groups.length,
    groups,
    coins,
    unreadNotifications: unread,
  });
});

/**
 * POST /api/users/lookup { phones: string[] }  (max 1000 per call)
 * WhatsApp-style contact discovery: the app sends the numbers from the user's own address book and
 * learns which of them already use EVENLY. Only public profile fields are returned, numbers that are
 * not registered are simply omitted, and the endpoint is rate-limited to prevent enumeration.
 */
const lookupContacts = asyncHandler(async (req, res) => {
  const { phones } = parseWith(z.object({ phones: z.array(z.string().max(32)).max(1000) }), req.body);
  const normalized = [...new Set(phones.map((p) => normalizePhone(p)).filter(Boolean))];
  const users = normalized.length
    ? await User.find({ phone: { $in: normalized }, status: 'active', _id: { $ne: req.user._id } }, 'name phone avatarPath status userCode').lean()
    : [];
  res.json({
    matches: users.map((u) => ({ phone: u.phone, user: { ...User.toPublic(u), userCode: u.userCode } })),
    checked: normalized.length,
  });
});

/** GET /api/preferences */
const getPreferences = asyncHandler(async (req, res) => {
  const p = await UserPreference.forUser(req.user._id);
  res.json({ theme: p.theme, language: p.language, notifications: p.notifications });
});

/** PATCH /api/preferences */
const updatePreferences = asyncHandler(async (req, res) => {
  const data = parseWith(
    z.object({
      theme: z.enum(['light', 'dark']).optional(),
      language: z.enum(['en', 'ta']).optional(),
      notifications: z
        .object({
          expenseAdded: z.boolean().optional(),
          paymentUpdates: z.boolean().optional(),
          paymentReminders: z.boolean().optional(),
          chatMessages: z.boolean().optional(),
        })
        .optional(),
    }),
    req.body
  );
  const set = {};
  if (data.theme) set.theme = data.theme;
  if (data.language) set.language = data.language;
  Object.entries(data.notifications || {}).forEach(([k, v]) => { set[`notifications.${k}`] = v; });
  const p = await UserPreference.findOneAndUpdate({ user: req.user._id }, { $set: set }, { upsert: true, new: true });
  res.json({ theme: p.theme, language: p.language, notifications: p.notifications });
});

const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  // neutralise spreadsheet formula injection and quote
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** GET /api/users/me/export?format=csv|json – the user's own expenses & payments */
const exportData = asyncHandler(async (req, res) => {
  const format = req.query.format === 'json' ? 'json' : 'csv';
  const uid = req.user._id;
  const memberships = await GroupMember.find({ user: uid }).lean();
  const groups = await Group.find({ _id: { $in: memberships.map((m) => m.group) } }).lean();
  const gName = new Map(groups.map((g) => [String(g._id), g.name]));
  const hostOf = new Set(memberships.filter((m) => m.role === 'host').map((m) => String(m.group)));

  // Only expenses the user is allowed to see (same privacy rule as the API)
  const expenses = await Expense.find({
    group: { $in: groups.map((g) => g._id) },
    status: 'active',
    $or: [{ isPrivate: false }, { participantIds: uid }, { paidBy: uid }, { createdBy: uid }, { group: { $in: [...hostOf] } }],
  })
    .populate('paidBy', 'name')
    .lean();
  const myShares = await ExpenseParticipant.find({ user: uid, expense: { $in: expenses.map((e) => e._id) } }).lean();
  const shareBy = new Map(myShares.map((s) => [String(s.expense), s.amountPaise]));
  const payments = await Payment.find({ $or: [{ from: uid }, { to: uid }] }).populate('from to', 'name').lean();

  const rows = [
    ...expenses.map((e) => ({
      type: 'expense',
      date: e.date.toISOString().slice(0, 10),
      group: gName.get(String(e.group)) || '',
      description: e.title,
      notes: e.notes,
      category: e.category,
      paidBy: e.paidBy ? e.paidBy.name : '',
      paidTo: '',
      amount: paiseToRupeeString(e.amountPaise),
      yourShare: shareBy.has(String(e._id)) ? paiseToRupeeString(shareBy.get(String(e._id))) : '0.00',
      status: e.isPrivate ? 'private' : 'active',
      reference: '',
    })),
    ...payments.map((p) => ({
      type: 'payment',
      date: (p.submittedAt || p.createdAt).toISOString().slice(0, 10),
      group: gName.get(String(p.group)) || '',
      description: `Settlement (${p.method.toUpperCase()})`,
      notes: p.note,
      category: 'Settlement',
      paidBy: p.from ? p.from.name : '',
      paidTo: p.to ? p.to.name : '',
      amount: paiseToRupeeString(p.status === 'resolved' && p.resolvedAmountPaise != null ? p.resolvedAmountPaise : p.amountPaise),
      yourShare: '',
      status: p.status,
      reference: p.utr || '',
    })),
  ].sort((a, b) => (a.date < b.date ? 1 : -1));

  const stamp = new Date().toISOString().slice(0, 10);
  if (format === 'json') {
    res.setHeader('Content-Disposition', `attachment; filename="EVENLY_Ledger_${stamp}.json"`);
    return res.json({ exportedAt: new Date().toISOString(), user: req.user.toSelf(), transactions: rows });
  }
  const headers = Object.keys(rows[0] || { type: '', date: '', group: '', description: '', notes: '', category: '', paidBy: '', paidTo: '', amount: '', yourShare: '', status: '', reference: '' });
  const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => csvCell(r[h])).join(','))].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="EVENLY_Ledger_${stamp}.csv"`);
  return res.send(`﻿${csv}`);
});

/**
 * DELETE /api/users/me
 * Blocked while the user still owes / is owed money or has payments in flight,
 * because other members' ledgers depend on those records. Otherwise the account is
 * anonymised (financial history stays consistent for the other members).
 */
const deleteMe = asyncHandler(async (req, res) => {
  const ov = await getUserOverview(req.user._id);
  if (ov.owePaise > 0 || ov.owedPaise > 0) {
    throw conflict('Settle all balances before deleting your account.', 'BALANCES_OUTSTANDING');
  }
  if (ov.inflight.some((p) => ['initiated', 'awaiting_confirmation', 'disputed'].includes(p.status))) {
    throw conflict('Resolve payments awaiting confirmation or in dispute before deleting your account.', 'PAYMENTS_IN_FLIGHT');
  }
  const u = req.user;
  if (u.avatarPath) await removeStored('avatars', u.avatarPath.replace(/^avatars\//, ''));
  await User.updateOne(
    { _id: u._id },
    {
      $set: { name: 'Deleted user', status: 'deleted', deletedAt: new Date(), onboardingCompleted: true, tourCompleted: true },
      $unset: { phone: 1, email: 1, googleId: 1, appleId: 1, upiId: 1, avatarPath: 1 },
      $inc: { tokenVersion: 1 },
    }
  );
  // Hand over host rights so every group keeps a host who can edit expenses
  const hosted = await GroupMember.find({ user: u._id, role: 'host', status: 'active' }).lean();
  for (const h of hosted) {
    const next = await GroupMember.findOne({ group: h.group, user: { $ne: u._id }, status: 'active' }).sort({ joinedAt: 1 });
    if (next) {
      next.role = 'host';
      await next.save();
      await Group.updateOne({ _id: h.group }, { $set: { host: next.user } });
    }
  }
  await GroupMember.updateMany({ user: u._id }, { $set: { status: 'left', role: 'member' } });
  await UserPreference.deleteOne({ user: u._id });
  await Notification.deleteMany({ user: u._id });
  res.json({ ok: true });
});

module.exports = { lookupContacts, updateMe, uploadAvatar, setOnboarding, setTour, dashboard, getPreferences, updatePreferences, exportData, deleteMe };
