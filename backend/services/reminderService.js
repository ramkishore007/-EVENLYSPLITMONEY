const env = require('../config/env');
const { UserPreference, User, Group, GroupMember, Expense, Payment, ReminderState } = require('../models');
const { isQuietHour, decideReminder, reconcileStates, daysBetween, nextReminderAt } = require('./reminderPolicy');
const { getGroupLedger, outstandingBetween } = require('./balanceService');
const { notify } = require('./notificationService');
const { formatINR } = require('../utils/money');

const FREQ_LABEL = { daily: 'daily', every_2_days: 'every 2 days', weekly: 'weekly', once: 'one-time' };

/**
 * Reminder wording. Two tones:
 *   friendly – warm, no pressure
 *   firm     – the "harsh" option: direct, states how long it is overdue and the reminder count,
 *              but never rude (these go to friends and flatmates)
 * `days` and `count` are set by automatic reminders; manual/scheduled ones work as before.
 */
function buildMessage({ tone, debtorName, amountPaise, groupName, frequency, days, count }) {
  const amount = formatINR(amountPaise);
  const dayText = days ? `${days} day${days === 1 ? '' : 's'}` : '';
  if (tone === 'firm') {
    if (days) {
      return `Hi ${debtorName}, your ${amount} share for ${groupName} has been unpaid for ${dayText}${count > 1 ? ` (reminder ${count})` : ''}. Please pay today via UPI (Google Pay, PhonePe or any UPI app) so the group can be settled.`;
    }
    return `Hi ${debtorName}, your ${amount} share for ${groupName} is overdue. Please settle via UPI today so we can close the group ledger.`;
  }
  if (days) {
    return `Hey ${debtorName}! Just a friendly reminder about your ${amount} share for ${groupName} (pending ${dayText}). Pay with Google Pay, PhonePe or any UPI app whenever you can. Thanks! 🙏`;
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


/* ─────────────────────────── Automatic reminders ("not paid in N days") ─────────────────────────── */

/**
 * Best estimate of when an existing debt started, used the first time it is seen:
 * the oldest expense the debtor shares in (and didn't pay for) that was added after their
 * last confirmed payment in the group. Falls back to `now`.
 */
async function estimateDebtSince(groupId, debtorId, now) {
  const lastPaid = await Payment.findOne({ group: groupId, from: debtorId, status: { $in: ['confirmed', 'resolved'] } })
    .sort({ confirmedAt: -1, resolvedAt: -1, createdAt: -1 })
    .lean();
  const after = lastPaid ? lastPaid.confirmedAt || lastPaid.resolvedAt || lastPaid.createdAt : new Date(0);
  const first = await Expense.findOne(
    { group: groupId, status: 'active', participantIds: debtorId, paidBy: { $ne: debtorId }, createdAt: { $gt: after } },
    'createdAt'
  )
    .sort({ createdAt: 1 })
    .lean();
  return first ? first.createdAt : now;
}

/** Payments the debtor has sent the creditor that are waiting for confirmation (or disputed): Map "from:to" → paise */
async function pendingPaise(groupId) {
  const rows = await Payment.find({ group: groupId, status: { $in: ['awaiting_confirmation', 'disputed'] } }, 'from to amountPaise').lean();
  const m = new Map();
  rows.forEach((p) => {
    const k = `${p.from}:${p.to}`;
    m.set(k, (m.get(k) || 0) + p.amountPaise);
  });
  return m;
}

/** Bring ReminderState in line with what is owed to `creditorId` right now; returns the current states. */
async function syncStates(groupId, creditorId, owedToMe, now) {
  const states = await ReminderState.find({ group: groupId, creditor: creditorId }).lean();
  const { create, update, remove } = reconcileStates(states, owedToMe, now);
  for (const c of create) {
    // eslint-disable-next-line no-await-in-loop
    const since = await estimateDebtSince(groupId, c.debtor, now);
    // eslint-disable-next-line no-await-in-loop
    await ReminderState.updateOne(
      { group: groupId, creditor: creditorId, debtor: c.debtor },
      { $setOnInsert: { debtSince: since, lastAmountPaise: c.lastAmountPaise, remindersSent: 0 } },
      { upsert: true }
    );
  }
  for (const u of update) {
    // eslint-disable-next-line no-await-in-loop
    await ReminderState.updateOne({ group: groupId, creditor: creditorId, debtor: u.debtor }, { $set: { lastAmountPaise: u.lastAmountPaise } });
  }
  if (remove.length) await ReminderState.deleteMany({ group: groupId, creditor: creditorId, debtor: { $in: remove } });
  return ReminderState.find({ group: groupId, creditor: creditorId }).lean();
}

/**
 * One pass over every enabled automatic-reminder rule. Each send is claimed with an atomic
 * update on the reminder counter, so two API instances can never send the same reminder twice.
 */
async function runAutoReminders(now = new Date()) {
  if (isQuietHour(now)) return { sent: 0, skipped: 'quiet-hours' };
  const prefs = await UserPreference.find({ autoReminders: { $elemMatch: { enabled: true } } }, 'user autoReminders').lean();
  let sent = 0;
  for (const pref of prefs) {
    for (const rule of pref.autoReminders.filter((r) => r.enabled)) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const [owner, group, member] = await Promise.all([
          User.findById(pref.user).lean(),
          Group.findById(rule.group).lean(),
          GroupMember.exists({ group: rule.group, user: pref.user, status: 'active' }),
        ]);
        if (!owner || owner.status !== 'active' || !group || group.archived || !member) continue;
        const ownerId = String(pref.user);
        // eslint-disable-next-line no-await-in-loop
        const ledger = await getGroupLedger(group._id);
        const owedToMe = ledger.plan.filter((e) => e.to === ownerId);
        // eslint-disable-next-line no-await-in-loop
        const [states, pending] = await Promise.all([syncStates(group._id, ownerId, owedToMe, now), pendingPaise(group._id)]);
        for (const state of states) {
          const debtorId = String(state.debtor);
          const owed = outstandingBetween(ledger, debtorId, ownerId);
          const d = decideReminder({ rule, state, owedPaise: owed, pendingPaise: pending.get(`${debtorId}:${ownerId}`) || 0, now });
          if (!d.send) continue;
          // eslint-disable-next-line no-await-in-loop
          const claimed = await ReminderState.findOneAndUpdate(
            { _id: state._id, remindersSent: state.remindersSent || 0 },
            { $inc: { remindersSent: 1 }, $set: { lastSentAt: now, lastTone: d.tone } },
            { new: true }
          );
          if (!claimed) continue;
          // eslint-disable-next-line no-await-in-loop
          const debtor = await User.findById(debtorId).lean();
          if (!debtor || debtor.status === 'deleted') continue;
          // eslint-disable-next-line no-await-in-loop
          await notify([debtorId], {
            type: 'reminder',
            title: d.tone === 'firm' ? `Payment overdue: ${formatINR(d.duePaise)} to ${owner.name || 'a group member'}` : `Reminder from ${owner.name || 'a group member'}`,
            body: buildMessage({ tone: d.tone, debtorName: debtor.name || 'there', amountPaise: d.duePaise, groupName: group.name, days: d.days, count: claimed.remindersSent }),
            link: `/groups/${group._id}?tab=balances`,
            data: { groupId: String(group._id), creditorId: ownerId, amountPaise: d.duePaise, tone: d.tone, auto: true },
          });
          sent += 1;
        }
      } catch (e) {
        console.error('[auto-reminders]', e.message); // eslint-disable-line no-console
      }
    }
  }
  return { sent };
}

/** Everything the group page's reminder sheet shows: who owes me, for how long, what happens next. */
async function autoReminderOverview(groupId, ownerId, rule, now = new Date()) {
  const ledger = await getGroupLedger(groupId);
  const owedToMe = ledger.plan.filter((e) => e.to === String(ownerId));
  const [states, pending] = await Promise.all([syncStates(groupId, String(ownerId), owedToMe, now), pendingPaise(groupId)]);
  const users = await User.find({ _id: { $in: owedToMe.map((e) => e.from) } }).lean();
  const uBy = new Map(users.map((u) => [String(u._id), u]));
  return owedToMe.map((e) => {
    const s = states.find((x) => String(x.debtor) === e.from);
    const next = nextReminderAt(rule, s);
    return {
      debtor: User.toPublic(uBy.get(e.from)),
      amountPaise: e.amountPaise,
      awaitingConfirmationPaise: pending.get(`${e.from}:${ownerId}`) || 0,
      daysUnpaid: s ? daysBetween(s.debtSince, now) : 0,
      remindersSent: s ? s.remindersSent || 0 : 0,
      lastSentAt: s && s.lastSentAt ? s.lastSentAt : null,
      nextReminderAt: next && next < now ? now : next,
    };
  });
}

let timer = null;
let lastAutoRun = 0;
let autoRunning = false;
const AUTO_EVERY_MS = 15 * 60 * 1000;

function startReminderJob() {
  if (timer) return;
  timer = setInterval(() => {
    runDueReminders().catch((e) => console.error('[reminders]', e.message)); // eslint-disable-line no-console
    // Automatic reminders are heavier (one ledger per group), so they run every 15 minutes.
    if (!autoRunning && Date.now() - lastAutoRun >= AUTO_EVERY_MS) {
      autoRunning = true;
      lastAutoRun = Date.now();
      runAutoReminders()
        .then((r) => { if (r.sent) console.log(`[auto-reminders] sent ${r.sent}`); }) // eslint-disable-line no-console
        .catch((e) => console.error('[auto-reminders]', e.message)) // eslint-disable-line no-console
        .finally(() => { autoRunning = false; });
    }
  }, env.reminderIntervalMs);
  timer.unref();
}

module.exports = { buildMessage, nextRun, runDueReminders, runAutoReminders, autoReminderOverview, syncStates, estimateDebtSince, startReminderJob, FREQ_LABEL };
