const { Notification, UserPreference } = require('../models');
const { emitToUser } = require('./socket');

// Which preference switch controls which notification type
const PREF_FOR_TYPE = {
  expense_added: 'expenseAdded',
  expense_updated: 'expenseAdded',
  expense_deleted: 'expenseAdded',
  payment_pending: 'paymentUpdates',
  payment_awaiting_confirmation: 'paymentUpdates',
  payment_confirmed: 'paymentUpdates',
  payment_disputed: 'paymentUpdates',
  payment_resolved: 'paymentUpdates',
  reminder: 'paymentReminders',
  upi_request: 'paymentUpdates',
  chat_message: 'chatMessages',
};

/**
 * Create in-app notifications (and push them over Socket.IO).
 * Respects each recipient's notification preferences. Never throws – a failed
 * notification must not roll back a financial operation, so call it AFTER commits.
 */
async function notify(userIds, { type, title, body, link, data }, { exclude } = {}) {
  try {
    const ids = [...new Set((userIds || []).map(String))].filter((id) => id && id !== String(exclude || ''));
    if (!ids.length) return [];
    const prefKey = PREF_FOR_TYPE[type];
    let allowed = ids;
    if (prefKey) {
      const prefs = await UserPreference.find({ user: { $in: ids } }, `user notifications.${prefKey}`).lean();
      const off = new Set(prefs.filter((p) => p.notifications && p.notifications[prefKey] === false).map((p) => String(p.user)));
      allowed = ids.filter((id) => !off.has(id));
    }
    if (!allowed.length) return [];
    const docs = await Notification.insertMany(allowed.map((user) => ({ user, type, title, body, link, data })));
    docs.forEach((d) => emitToUser(String(d.user), 'notification', d.toObject()));
    return docs;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[notify] failed:', err.message);
    return [];
  }
}

module.exports = { notify };
