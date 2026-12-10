const mongoose = require('mongoose');
const { GroupMember, Group } = require('../models');
const { notFound, forbidden } = require('../utils/http');

/** Returns { group, membership } or throws 404 (never reveal groups you are not in). */
async function requireMember(groupId, userId) {
  if (!mongoose.isValidObjectId(groupId)) throw notFound('Group not found');
  const membership = await GroupMember.findOne({ group: groupId, user: userId, status: 'active' }).lean();
  if (!membership) throw notFound('Group not found');
  const group = await Group.findById(groupId).lean();
  if (!group) throw notFound('Group not found');
  return { group, membership, isHost: membership.role === 'host' };
}

async function requireHost(groupId, userId) {
  const ctx = await requireMember(groupId, userId);
  if (!ctx.isHost) throw forbidden('Only the group host can do this');
  return ctx;
}

async function activeMemberIds(groupId) {
  const rows = await GroupMember.find({ group: groupId, status: 'active' }, 'user').lean();
  return rows.map((r) => String(r.user));
}

/**
 * Privacy rule for expenses (enforced in every query):
 *   - public expenses: every group member
 *   - private expenses: participants, the payer, the creator, and the group host
 *     (the host needs access to perform host-only edits/deletes)
 */
function expenseVisibilityFilter(userId, isHost) {
  if (isHost) return {};
  const uid = new mongoose.Types.ObjectId(String(userId));
  return { $or: [{ isPrivate: false }, { participantIds: uid }, { paidBy: uid }, { createdBy: uid }] };
}

function canSeeExpense(expense, userId, isHost) {
  if (!expense.isPrivate || isHost) return true;
  const u = String(userId);
  return (
    String(expense.paidBy) === u ||
    String(expense.createdBy) === u ||
    (expense.participantIds || []).some((p) => String(p) === u)
  );
}

module.exports = { requireMember, requireHost, activeMemberIds, expenseVisibilityFilter, canSeeExpense };
