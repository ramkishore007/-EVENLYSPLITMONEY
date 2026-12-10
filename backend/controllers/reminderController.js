const { UserPreference, User, Group, GroupMember } = require('../models');
const { asyncHandler, parseWith, notFound, badRequest } = require('../utils/http');
const { z, objectId } = require('../utils/validators');
const { getUserOverview, getGroupLedger, outstandingBetween } = require('../services/balanceService');
const { buildMessage, FREQ_LABEL } = require('../services/reminderService');
const { notify } = require('../services/notificationService');

/** GET /api/reminders – candidates (people who owe you, live) + your saved schedules */
const getReminders = asyncHandler(async (req, res) => {
  const uid = String(req.user._id);
  const ov = await getUserOverview(req.user._id);
  const candidates = ov.edges
    .filter((e) => e.to === uid)
    .map((e) => ({ debtor: e.fromUser, groupId: e.groupId, groupName: e.groupName, amountPaise: e.amountPaise }));
  const pref = await UserPreference.forUser(req.user._id);
  const ids = pref.reminders.map((r) => r.debtor);
  const [users, groups] = await Promise.all([User.find({ _id: { $in: ids } }).lean(), Group.find({ _id: { $in: pref.reminders.map((r) => r.group) } }, 'name').lean()]);
  const uBy = new Map(users.map((u) => [String(u._id), u]));
  const gBy = new Map(groups.map((g) => [String(g._id), g.name]));
  res.json({
    candidates,
    receiveReminders: pref.notifications.paymentReminders !== false,
    schedules: pref.reminders
      .filter((r) => r.active)
      .map((r) => ({
        id: String(r._id),
        debtor: User.toPublic(uBy.get(String(r.debtor))),
        groupId: String(r.group),
        groupName: gBy.get(String(r.group)) || '',
        frequency: r.frequency,
        frequencyLabel: FREQ_LABEL[r.frequency],
        tone: r.tone,
        nextRunAt: r.nextRunAt,
        lastSentAt: r.lastSentAt || null,
      })),
  });
});

const body = z.object({
  debtorId: objectId,
  groupId: objectId,
  frequency: z.enum(['daily', 'every_2_days', 'weekly', 'once']).default('every_2_days'),
  tone: z.enum(['friendly', 'firm']).default('friendly'),
});

async function liveOwed(req, data) {
  if (!(await GroupMember.exists({ group: data.groupId, user: req.user._id, status: 'active' }))) throw notFound('Group not found');
  const ledger = await getGroupLedger(data.groupId);
  const owed = outstandingBetween(ledger, data.debtorId, req.user._id);
  if (owed <= 0) throw badRequest('This member does not owe you anything in this group right now.');
  return owed;
}

/** POST /api/reminders – save (or replace) a recurring reminder schedule */
const saveSchedule = asyncHandler(async (req, res) => {
  const data = parseWith(body, req.body);
  await liveOwed(req, data);
  const pref = await UserPreference.forUser(req.user._id);
  pref.reminders.forEach((r) => {
    if (String(r.debtor) === String(data.debtorId) && String(r.group) === String(data.groupId)) r.active = false;
  });
  // first reminder goes out on the next job run; then repeats at the chosen frequency
  pref.reminders.push({ debtor: data.debtorId, group: data.groupId, frequency: data.frequency, tone: data.tone, nextRunAt: new Date(), active: true });
  await pref.save();
  res.status(201).json({ ok: true });
});

/** DELETE /api/reminders/:id */
const deleteSchedule = asyncHandler(async (req, res) => {
  const pref = await UserPreference.forUser(req.user._id);
  const r = pref.reminders.id(req.params.id);
  if (!r) throw notFound('Reminder not found');
  r.active = false;
  await pref.save();
  res.json({ ok: true });
});

/**
 * POST /api/reminders/send – send one reminder now: in-app notification to the debtor,
 * plus the message text and a WhatsApp deep link for the user to share.
 */
const sendNow = asyncHandler(async (req, res) => {
  const data = parseWith(body, req.body);
  const owed = await liveOwed(req, data);
  const [debtor, group] = await Promise.all([User.findById(data.debtorId).lean(), Group.findById(data.groupId, 'name').lean()]);
  const message = buildMessage({ tone: data.tone, debtorName: debtor.name || 'there', amountPaise: owed, groupName: group.name, frequency: data.frequency });
  await notify([debtor._id], { type: 'reminder', title: `Reminder from ${req.user.name || 'a group member'}`, body: message, link: '/balances' });
  const phone = debtor.phone ? debtor.phone.replace('+', '') : '';
  const whatsappUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
  res.json({ message, whatsappUrl });
});

module.exports = { getReminders, saveSchedule, deleteSchedule, sendNow };
