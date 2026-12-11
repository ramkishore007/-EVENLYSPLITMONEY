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

/**
 * Automatic reminders for one group, set by the person who is OWED money: anyone who still owes
 * them after `afterDays` days is reminded, then again at `frequency`, up to `maxReminders` times.
 * tone: friendly | firm | escalate (friendly first, firm after `escalateAfter` reminders).
 */
const autoReminderSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    enabled: { type: Boolean, default: true },
    afterDays: { type: Number, min: 1, max: 60, default: 3 },
    frequency: { type: String, enum: ['daily', 'every_2_days', 'weekly'], default: 'every_2_days' },
    tone: { type: String, enum: ['friendly', 'firm', 'escalate'], default: 'friendly' },
    escalateAfter: { type: Number, min: 1, max: 10, default: 2 },
    maxReminders: { type: Number, min: 1, max: 20, default: 5 },
  },
  { _id: false, timestamps: true }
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
    autoReminders: [autoReminderSchema],
  },
  { timestamps: true }
);

userPreferenceSchema.index({ 'reminders.active': 1, 'reminders.nextRunAt': 1 });
userPreferenceSchema.index({ 'autoReminders.enabled': 1 });

userPreferenceSchema.statics.FREQUENCIES = FREQUENCIES;

/** Get (or lazily create) the preference document for a user */
userPreferenceSchema.statics.forUser = async function forUser(userId) {
  return this.findOneAndUpdate({ user: userId }, { $setOnInsert: { user: userId } }, { upsert: true, new: true });
};

module.exports = mongoose.model('UserPreference', userPreferenceSchema);
