const { UserPreference, User, Group, GroupMember } = require('../models');
const { asyncHandler, parseWith, notFound, badRequest } = require('../utils/http');
const { z, objectId } = require('../utils/validators');
const { getUserOverview, getGroupLedger, outstandingBetween } = require('../services/balanceService');
const { buildMessage, FREQ_LABEL, autoReminderOverview } = require('../services/reminderService');
const { requireMember } = require('../services/groupAccess');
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
  await notify([debtor._id], { type: 'reminder', title: `Reminder from ${req.user.name || 'a group member'}`, body: message, link: `/groups/${data.groupId}?tab=balances` });
  const phone = debtor.phone ? debtor.phone.replace('+', '') : '';
  const whatsappUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
  res.json({ message, whatsappUrl });
});

const AUTO_DEFAULT = { enabled: false, afterDays: 3, frequency: 'every_2_days', tone: 'friendly', escalateAfter: 2, maxReminders: 5 };
const autoBody = z.object({
  enabled: z.boolean(),
  afterDays: z.number().int().min(1, 'At least 1 day').max(60, 'At most 60 days'),
  frequency: z.enum(['daily', 'every_2_days', 'weekly']),
  tone: z.enum(['friendly', 'firm', 'escalate']),
  escalateAfter: z.number().int().min(1).max(10).default(2),
  maxReminders: z.number().int().min(1).max(20),
});
const pickAuto = (r) => ({
  enabled: !!r.enabled, afterDays: r.afterDays, frequency: r.frequency, tone: r.tone, escalateAfter: r.escalateAfter || 2, maxReminders: r.maxReminders,
});

/** Sample wording for both tones, so the user sees exactly what will be sent. */
function previews(meName, groupName, afterDays) {
  const sample = { debtorName: 'Arjun', amountPaise: 85000, groupName, days: afterDays, count: 2 };
  return {
    friendly: { title: `Reminder from ${meName}`, body: buildMessage({ ...sample, tone: 'friendly' }) },
    firm: { title: `Payment overdue: ₹850.00 to ${meName}`, body: buildMessage({ ...sample, tone: 'firm' }) },
  };
}

/** GET /api/groups/:id/auto-reminder – my automatic-reminder rule for this group + who it applies to */
const getAutoReminder = asyncHandler(async (req, res) => {
  const { group } = await requireMember(req.params.id, req.user._id);
  const pref = await UserPreference.forUser(req.user._id);
  const saved = pref.autoReminders.find((r) => String(r.group) === String(group._id));
  const rule = pickAuto(saved || AUTO_DEFAULT);
  res.json({
    rule,
    previews: previews(req.user.name || 'You', group.name, rule.afterDays),
    overdue: await autoReminderOverview(group._id, req.user._id, rule),
  });
});

/** PUT /api/groups/:id/auto-reminder – save my rule for this group */
const saveAutoReminder = asyncHandler(async (req, res) => {
  const { group } = await requireMember(req.params.id, req.user._id);
  const data = parseWith(autoBody, req.body);
  const pref = await UserPreference.forUser(req.user._id);
  const existing = pref.autoReminders.find((r) => String(r.group) === String(group._id));
  if (existing) Object.assign(existing, data);
  else pref.autoReminders.push({ group: group._id, ...data });
  await pref.save();
  res.json({ rule: pickAuto(data), overdue: await autoReminderOverview(group._id, req.user._id, data) });
});

module.exports = { getReminders, saveSchedule, deleteSchedule, sendNow, getAutoReminder, saveAutoReminder };
