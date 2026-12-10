const mongoose = require('mongoose');

const rewardSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    sourceType: { type: String, enum: ['expense', 'payment'], required: true },
    sourceId: { type: mongoose.Schema.Types.ObjectId, required: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group' },
    transactionAmountPaise: { type: Number, required: true },
    coins: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['credited', 'reversed'], default: 'credited' },
    description: { type: String, maxlength: 160 },
    reversedAt: { type: Date },
    reversalReason: { type: String, maxlength: 160 },
  },
  { timestamps: true }
);

// One reward per (user, transaction) – ever. Duplicate submissions / edits can't mint more coins.
rewardSchema.index({ user: 1, sourceType: 1, sourceId: 1 }, { unique: true });
rewardSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('Reward', rewardSchema);
