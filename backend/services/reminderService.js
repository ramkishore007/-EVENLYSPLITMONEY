const env = require('../config/env');
const { UserPreference, User, Group } = require('../models');
const { getGroupLedger, outstandingBetween } = require('./balanceService');
const { notify } = require('./notificationService');
const { formatINR } = require('../utils/money');

const FREQ_LABEL = { daily: 'daily', every_2_days: 'every 2 days', weekly: 'weekly', once: 'one-time' };

function buildMessage({ tone, debtorName, amountPaise, groupName, frequency }) {
  const amount = formatINR(amountPaise);
  if (tone === 'firm') {
    return `Hi ${debtorName}, your ${amount} share for ${groupName} is overdue. Please settle via UPI today so we can close the group ledger.`;
  }
  return `Hey ${debtorName}! Just a friendly reminder (${FREQ_LABEL[frequency] || 'reminder'}) about your ${amount} share for ${groupName}. Settle via UPI whenever convenient!`;
}

function nextRun(from, frequency) {
  const days = UserPreference.FREQUENCIES[frequency];
  if (!days) return null;
  return new Date(from.getTime() + days * 24 * 60 * 60 * 1000);
}

/**
 * Process due reminders: for each active schedule whose nextRunAt has passed,
 * re-check the LIVE outstanding amount; notify the debtor if they still owe,
 * otherwise deactivate the schedule.
 */
async function runDueReminders(now = new Date()) {
  const prefs = await UserPreference.find({ reminders: { $elemMatch: { active: true, nextRunAt: { $lte: now } } } });
  let sent = 0;
  for (const pref of prefs) {
    const owner = await User.findById(pref.user).lean();
    if (!owner || owner.status === 'deleted') continue;
    for (const r of pref.reminders) {
      if (!r.active || r.nextRunAt > now) continue;
      const [group, debtor] = await Promise.all([Group.findById(r.group).lean(), User.findById(r.debtor).lean()]);
      const ledger = group ? await getGroupLedger(group._id) : null;
      const owed = ledger ? outstandingBetween(ledger, r.debtor, pref.user) : 0;
      if (!group || !debtor || owed <= 0) {
        r.active = false;
        continue;
      }
      await notify([r.debtor], {
        type: 'reminder',
        title: `Reminder from ${owner.name || 'a group member'}`,
        body: buildMessage({ tone: r.tone, debtorName: debtor.name || 'there', amountPaise: owed, groupName: group.name, frequency: r.frequency }),
        link: `/balances`,
        data: { groupId: String(group._id), creditorId: String(pref.user), amountPaise: owed },
      });
      sent += 1;
      r.lastSentAt = now;
      const nr = nextRun(now, r.frequency);
      if (nr) r.nextRunAt = nr;
      else r.active = false;
    }
    await pref.save();
  }
  return sent;
}

let timer = null;
function startReminderJob() {
  if (timer) return;
  timer = setInterval(() => {
    runDueReminders().catch((e) => console.error('[reminders]', e.message)); // eslint-disable-line no-console
  }, env.reminderIntervalMs);
  timer.unref();
}

module.exports = { buildMessage, nextRun, runDueReminders, startReminderJob, FREQ_LABEL };
