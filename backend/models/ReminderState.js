const mongoose = require('mongoose');

/**
 * One open debt watched by automatic reminders: `debtor` owes `creditor` in `group`.
 * Created when the reminder job first sees the debt, deleted as soon as it is fully settled.
 */
const reminderStateSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    creditor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    debtor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    debtSince: { type: Date, required: true },
    lastAmountPaise: { type: Number, required: true, min: 0 },
    remindersSent: { type: Number, default: 0, min: 0 },
    lastSentAt: { type: Date },
    lastTone: { type: String, enum: ['friendly', 'firm'] },
  },
  { timestamps: true }
);

reminderStateSchema.index({ group: 1, creditor: 1, debtor: 1 }, { unique: true });

module.exports = mongoose.model('ReminderState', reminderStateSchema);
