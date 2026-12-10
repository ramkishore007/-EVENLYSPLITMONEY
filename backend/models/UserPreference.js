const mongoose = require('mongoose');

const FREQUENCIES = { daily: 1, every_2_days: 2, weekly: 7, once: 0 };

const reminderSchema = new mongoose.Schema(
  {
    debtor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    frequency: { type: String, enum: Object.keys(FREQUENCIES), default: 'every_2_days' },
    tone: { type: String, enum: ['friendly', 'firm'], default: 'friendly' },
    nextRunAt: { type: Date, required: true },
    lastSentAt: { type: Date },
    active: { type: Boolean, default: true },
  },
  { _id: true, timestamps: true }
);

const userPreferenceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    theme: { type: String, enum: ['light', 'dark'], default: 'light' },
    language: { type: String, enum: ['en', 'ta'], default: 'en' },
    pinnedGroups: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Group' }],
    pinnedChats: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Chat' }],
    notifications: {
      expenseAdded: { type: Boolean, default: true },
      paymentUpdates: { type: Boolean, default: true },
      paymentReminders: { type: Boolean, default: true },
      chatMessages: { type: Boolean, default: true },
    },
    reminders: [reminderSchema],
  },
  { timestamps: true }
);

userPreferenceSchema.index({ 'reminders.active': 1, 'reminders.nextRunAt': 1 });

userPreferenceSchema.statics.FREQUENCIES = FREQUENCIES;

/** Get (or lazily create) the preference document for a user */
userPreferenceSchema.statics.forUser = async function forUser(userId) {
  return this.findOneAndUpdate({ user: userId }, { $setOnInsert: { user: userId } }, { upsert: true, new: true });
};

module.exports = mongoose.model('UserPreference', userPreferenceSchema);
