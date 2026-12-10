const { Expense, ExpenseParticipant, Payment, GroupMember, Group, User } = require('../models');
const { asyncHandler } = require('../utils/http');
const { expenseVisibilityFilter } = require('../services/groupAccess');
const { getGroupLedger, outstandingBetween } = require('../services/balanceService');

const PAYMENT_BUCKET = { initiated: 'pending', awaiting_confirmation: 'awaiting', confirmed: 'settled', resolved: 'settled', disputed: 'disputed' };
const PAYMENT_LABEL = { initiated: 'Payment initiated', awaiting_confirmation: 'Awaiting', confirmed: 'Confirmed', resolved: 'Resolved', disputed: 'Disputed' };

/**
 * GET /api/activity – expenses (respecting privacy) and payments involving the user,
 * newest first. Each item carries a filter bucket: pending | awaiting | settled | disputed.
 */
const activity = asyncHandler(async (req, res) => {
  const uid = String(req.user._id);
  const memberships = await GroupMember.find({ user: req.user._id, status: 'active' }).lean();
  const groupIds = memberships.map((m) => m.group);
  const groups = await Group.find({ _id: { $in: groupIds } }, 'name').lean();
  const gName = new Map(groups.map((g) => [String(g._id), g.name]));
  const ledgers = new Map(await Promise.all(groupIds.map(async (g) => [String(g), await getGroupLedger(g)])));

  const expenseQueries = memberships.map((m) => ({ group: m.group, ...expenseVisibilityFilter(req.user._id, m.role === 'host') }));
  const expenses = expenseQueries.length
    ? await Expense.find({ status: 'active', $or: expenseQueries }).sort({ date: -1, createdAt: -1 }).limit(300).populate('paidBy', 'name avatarPath status').lean()
    : [];
  const shares = await ExpenseParticipant.find({ user: req.user._id, expense: { $in: expenses.map((e) => e._id) } }).lean();
  const shareBy = new Map(shares.map((s) => [String(s.expense), s.amountPaise]));

  const payments = await Payment.find({ $or: [{ from: req.user._id }, { to: req.user._id }], status: { $nin: ['cancelled', 'failed'] } }).sort({ createdAt: -1 }).limit(200).lean();
  const people = await User.find({ _id: { $in: [...new Set(payments.flatMap((p) => [String(p.from), String(p.to)]))] } }).lean();
  const pName = new Map(people.map((u) => [String(u._id), User.toPublic(u)]));

  const items = [
    ...expenses.map((e) => {
      const L = ledgers.get(String(e.group));
      const myNet = L ? L.net.get(uid) || 0 : 0;
      const involved = String(e.paidBy && e.paidBy._id) === uid || shareBy.has(String(e._id));
      const payerId = e.paidBy ? String(e.paidBy._id) : null;
      const youOwePayer = L && payerId && payerId !== uid ? outstandingBetween(L, uid, payerId) : 0;
      return {
        kind: 'expense',
        id: String(e._id),
        title: e.title,
        groupId: String(e.group),
        groupName: gName.get(String(e.group)) || '',
        paidBy: User.toPublic(e.paidBy),
        paidByYou: payerId === uid,
        amountPaise: e.amountPaise,
        mySharePaise: shareBy.get(String(e._id)) || 0,
        isPrivate: e.isPrivate,
        category: e.category,
        notes: e.notes,
        date: e.date,
        bucket: involved && myNet !== 0 ? 'pending' : 'settled',
        statusLabel: involved && myNet !== 0 ? 'Pending' : 'Settled',
        payAction: youOwePayer > 0 ? { groupId: String(e.group), toUserId: payerId, amountPaise: youOwePayer } : null,
      };
    }),
    ...payments.map((p) => ({
      kind: 'payment',
      id: String(p._id),
      title: p.note,
      groupId: String(p.group),
      groupName: gName.get(String(p.group)) || '',
      from: pName.get(String(p.from)),
      to: pName.get(String(p.to)),
      direction: String(p.from) === uid ? 'out' : 'in',
      amountPaise: p.status === 'resolved' && p.resolvedAmountPaise != null ? p.resolvedAmountPaise : p.amountPaise,
      method: p.method,
      utr: p.utr || null,
      date: p.confirmedAt || p.resolvedAt || p.disputedAt || p.submittedAt || p.initiatedAt || p.createdAt,
      status: p.status,
      bucket: PAYMENT_BUCKET[p.status] || 'pending',
      statusLabel: PAYMENT_LABEL[p.status] || p.status,
    })),
  ].sort((a, b) => new Date(b.date) - new Date(a.date));

  res.json({ items });
});

module.exports = { activity };
