const { Expense, ExpenseParticipant, Payment, GroupMember, Group, User } = require('../models');
const { computeNetBalances, computePairwise, simplifyDebts } = require('../utils/ledger');

/**
 * Compute the ledger of one group from database records.
 * Includes ALL active expenses (private ones too) so totals and balances are correct,
 * but only returns aggregated numbers – never the private expense details.
 */
async function getGroupLedger(groupId, { session = null } = {}) {
  const expenses = await Expense.find({ group: groupId, status: 'active' }, '_id paidBy amountPaise')
    .session(session)
    .lean();
  const ids = expenses.map((e) => e._id);
  const parts = ids.length
    ? await ExpenseParticipant.find({ expense: { $in: ids } }, 'expense user amountPaise').session(session).lean()
    : [];
  const payments = await Payment.find(
    { group: groupId, status: { $in: ['confirmed', 'resolved'] } },
    'from to amountPaise resolvedAmountPaise status'
  )
    .session(session)
    .lean();

  const E = expenses.map((e) => ({ id: String(e._id), paidBy: String(e.paidBy), amountPaise: e.amountPaise }));
  const S = parts.map((p) => ({ expenseId: String(p.expense), userId: String(p.user), amountPaise: p.amountPaise }));
  const P = payments.map((p) => ({
    from: String(p.from),
    to: String(p.to),
    amountPaise: p.amountPaise,
    resolvedAmountPaise: p.resolvedAmountPaise,
    status: p.status,
  }));

  const net = computeNetBalances(E, S, P);
  const plan = simplifyDebts(net);
  const pairwise = computePairwise(E, S, P);
  return {
    totalSpentPaise: E.reduce((a, e) => a + e.amountPaise, 0),
    expenseCount: E.length,
    net, // Map<userId, paise>
    plan, // [{from,to,amountPaise}]
    pairwiseCount: pairwise.length,
  };
}

/** Outstanding amount `from` owes `to` in the simplified plan */
function outstandingBetween(ledger, from, to) {
  const edge = ledger.plan.find((e) => e.from === String(from) && e.to === String(to));
  return edge ? edge.amountPaise : 0;
}

async function userGroupIds(userId) {
  const rows = await GroupMember.find({ user: userId, status: 'active' }, 'group').lean();
  return rows.map((r) => r.group);
}

/**
 * Everything the dashboard / balances screen needs for one user, computed live.
 */
async function getUserOverview(userId) {
  const uid = String(userId);
  const groupIds = await userGroupIds(userId);
  const groups = await Group.find({ _id: { $in: groupIds } }).lean();
  const ledgers = await Promise.all(groups.map((g) => getGroupLedger(g._id)));

  const edges = [];
  const perGroup = [];
  let owePaise = 0;
  let owedPaise = 0;
  groups.forEach((g, i) => {
    const L = ledgers[i];
    const myNet = L.net.get(uid) || 0;
    perGroup.push({ group: g, ledger: L, myNetPaise: myNet });
    L.plan.forEach((e) => {
      if (e.from === uid || e.to === uid) {
        edges.push({ groupId: String(g._id), groupName: g.name, ...e });
        if (e.from === uid) owePaise += e.amountPaise;
        else owedPaise += e.amountPaise;
      }
    });
  });

  // payments still in flight that involve me
  const inflight = await Payment.find({
    $or: [{ from: userId }, { to: userId }],
    status: { $in: ['initiated', 'awaiting_confirmation', 'disputed'] },
  }).lean();
  const awaiting = inflight.filter((p) => p.status === 'awaiting_confirmation');

  // attach names
  const userIds = new Set();
  edges.forEach((e) => { userIds.add(e.from); userIds.add(e.to); });
  inflight.forEach((p) => { userIds.add(String(p.from)); userIds.add(String(p.to)); });
  const users = await User.find({ _id: { $in: [...userIds] } }).lean();
  const byId = new Map(users.map((u) => [String(u._id), User.toPublic(u)]));

  return {
    owePaise,
    owedPaise,
    netPaise: owedPaise - owePaise,
    pendingCount: awaiting.length,
    pendingAmountPaise: awaiting.reduce((a, p) => a + p.amountPaise, 0),
    edges: edges.map((e) => ({ ...e, fromUser: byId.get(e.from), toUser: byId.get(e.to) })),
    inflight,
    usersById: byId,
    perGroup,
  };
}

module.exports = { getGroupLedger, outstandingBetween, getUserOverview, userGroupIds };
