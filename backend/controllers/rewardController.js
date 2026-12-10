const env = require('../config/env');
const { Reward, Group } = require('../models');
const { asyncHandler } = require('../utils/http');
const { totalCoins } = require('../services/rewardService');

/** GET /api/rewards */
const getRewards = asyncHandler(async (req, res) => {
  const [coins, history] = await Promise.all([
    totalCoins(req.user._id),
    Reward.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(200).lean(),
  ]);
  const groups = await Group.find({ _id: { $in: history.map((h) => h.group).filter(Boolean) } }, 'name').lean();
  const gName = new Map(groups.map((g) => [String(g._id), g.name]));
  res.json({
    totalCoins: coins,
    qualifyingCount: history.filter((h) => h.status === 'credited').length,
    rules: {
      thresholdPaise: env.rewards.thresholdPaise,
      coinsPerTransaction: env.rewards.coins,
      text: [
        `Earn ${env.rewards.coins} coins for every expense or settlement above ₹${(env.rewards.thresholdPaise / 100).toLocaleString('en-IN')}.`,
        'Expenses earn coins for the member who paid, when at least one other member shares the bill.',
        'Settlements earn coins for the payer once the receiver confirms the payment.',
        'Each transaction can earn coins only once – edits, corrections and duplicate submissions never earn more.',
        'Disputed, cancelled or deleted transactions do not earn coins (coins are reversed if an expense is deleted).',
      ],
    },
    history: history.map((h) => ({
      id: String(h._id),
      sourceType: h.sourceType,
      sourceId: String(h.sourceId),
      groupName: h.group ? gName.get(String(h.group)) || '' : '',
      transactionAmountPaise: h.transactionAmountPaise,
      coins: h.coins,
      status: h.status,
      description: h.description,
      reversalReason: h.reversalReason || null,
      createdAt: h.createdAt,
    })),
  });
});

module.exports = { getRewards };
