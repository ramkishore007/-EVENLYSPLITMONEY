const env = require('../config/env');
const { Reward } = require('../models');
const { formatINR } = require('../utils/money');

const isQualifying = (amountPaise) => amountPaise > env.rewards.thresholdPaise;

/**
 * Idempotent credit: the unique index (user, sourceType, sourceId) plus $setOnInsert
 * guarantees one reward per transaction even under concurrent / repeated requests.
 * Returns the reward doc if it was newly created, otherwise null.
 */
async function credit({ userId, sourceType, sourceId, groupId, amountPaise, description }, session) {
  const res = await Reward.updateOne(
    { user: userId, sourceType, sourceId },
    {
      $setOnInsert: {
        user: userId,
        sourceType,
        sourceId,
        group: groupId,
        transactionAmountPaise: amountPaise,
        coins: env.rewards.coins,
        status: 'credited',
        description,
      },
    },
    { upsert: true, session }
  );
  if (res.upsertedCount === 1) {
    return Reward.findOne({ user: userId, sourceType, sourceId }).session(session);
  }
  return null;
}

/**
 * Expense rule: the member who PAID gets coins when the expense is > threshold.
 * Not eligible: corrections of an earlier expense (no coins for edits), or an expense
 * that only involves the payer (self-only expenses can't be used to farm coins).
 */
async function awardForExpense(expense, participantIds, session) {
  if (expense.correctionOf) return null;
  if (!isQualifying(expense.amountPaise)) return null;
  const others = participantIds.map(String).filter((id) => id !== String(expense.paidBy));
  if (!others.length) return null;
  return credit(
    {
      userId: expense.paidBy,
      sourceType: 'expense',
      sourceId: expense._id,
      groupId: expense.group,
      amountPaise: expense.amountPaise,
      description: `Expense "${expense.title}" · ${formatINR(expense.amountPaise)}`,
    },
    session
  );
}

/** Payment rule: the payer gets coins only once the receiver has CONFIRMED (or resolved) it. */
async function awardForPayment(payment, countedPaise, session) {
  if (!['confirmed', 'resolved'].includes(payment.status)) return null;
  if (!isQualifying(countedPaise)) return null;
  return credit(
    {
      userId: payment.from,
      sourceType: 'payment',
      sourceId: payment._id,
      groupId: payment.group,
      amountPaise: countedPaise,
      description: `Settlement · ${formatINR(countedPaise)}`,
    },
    session
  );
}

async function reverse(sourceType, sourceId, reason, session) {
  await Reward.updateMany(
    { sourceType, sourceId, status: 'credited' },
    { $set: { status: 'reversed', reversedAt: new Date(), reversalReason: reason } },
    { session }
  );
}

async function totalCoins(userId) {
  const rows = await Reward.aggregate([
    { $match: { user: userId, status: 'credited' } },
    { $group: { _id: null, coins: { $sum: '$coins' } } },
  ]);
  return rows[0] ? rows[0].coins : 0;
}

module.exports = { isQualifying, awardForExpense, awardForPayment, reverse, totalCoins };
