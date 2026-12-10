const { GroupMember, UserPreference } = require('../models');

/**
 * Turn the per-group ledgers from balanceService.getUserOverview into group cards,
 * pinned groups first (in the order they were pinned), then most recently active.
 */
async function buildGroupCards(userId, perGroup) {
  const groupIds = perGroup.map((g) => g.group._id);
  const [counts, prefs] = await Promise.all([
    GroupMember.aggregate([
      { $match: { group: { $in: groupIds }, status: 'active' } },
      { $group: { _id: '$group', n: { $sum: 1 } } },
    ]),
    UserPreference.forUser(userId),
  ]);
  const countBy = new Map(counts.map((c) => [String(c._id), c.n]));
  const pinned = (prefs.pinnedGroups || []).map(String);

  const cards = perGroup.map(({ group, ledger, myNetPaise }) => ({
    id: String(group._id),
    name: group.name,
    type: group.type,
    coverImageUrl: group.coverImageUrl || null,
    memberCount: countBy.get(String(group._id)) || 0,
    totalSpentPaise: ledger.totalSpentPaise,
    expenseCount: ledger.expenseCount,
    myNetPaise,
    pinned: pinned.includes(String(group._id)),
    isHost: String(group.host) === String(userId),
    updatedAt: group.updatedAt,
  }));

  cards.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.pinned && b.pinned) return pinned.indexOf(a.id) - pinned.indexOf(b.id);
    return new Date(b.updatedAt) - new Date(a.updatedAt);
  });
  return cards;
}

module.exports = { buildGroupCards };
