const mongoose = require('mongoose');

/**
 * Immutable settlement-history entry, written in the SAME transaction that confirms
 * (or resolves) a payment. One payment can produce at most one settlement (unique index),
 * which is what makes double-confirmation impossible.
 */
const settlementSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', required: true, unique: true },
    from: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    to: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    kind: { type: String, enum: ['confirmed', 'resolved'], required: true },
    note: { type: String },
    // the payer's outstanding towards the receiver before / after this settlement (simplified plan)
    outstandingBeforePaise: { type: Number },
    outstandingAfterPaise: { type: Number },
    settledAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

settlementSchema.index({ group: 1, settledAt: -1 });
settlementSchema.index({ from: 1 });
settlementSchema.index({ to: 1 });

module.exports = mongoose.model('Settlement', settlementSchema);
