const mongoose = require('mongoose');

const TYPES = [
  'expense_added',
  'expense_updated',
  'expense_deleted',
  'group_added',
  'group_updated',
  'upi_request',
  'payment_pending',
  'payment_awaiting_confirmation',
  'payment_confirmed',
  'payment_disputed',
  'payment_resolved',
  'reminder',
  'reward',
  'chat_message',
];

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: TYPES, required: true },
    title: { type: String, required: true, maxlength: 120 },
    body: { type: String, maxlength: 400 },
    link: { type: String, maxlength: 200 }, // in-app route, e.g. /balances
    data: { type: mongoose.Schema.Types.Mixed },
    readAt: { type: Date, default: null },
  },
  { timestamps: true }
);

notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, readAt: 1 });

notificationSchema.statics.TYPES = TYPES;

module.exports = mongoose.model('Notification', notificationSchema);
