const { Expense, ExpenseParticipant, ExpenseAuditLog, Payment, Group, User } = require('../models');
const { asyncHandler, parseWith, notFound, conflict, badRequest } = require('../utils/http');
const { z, objectId, rupees, note } = require('../utils/validators');
const { toPaise, formatINR } = require('../utils/money');
const { computeSplit, SPLIT_MODES } = require('../utils/splits');
const { withTransaction } = require('../services/transaction');
const { requireMember, requireHost, activeMemberIds, expenseVisibilityFilter, canSeeExpense } = require('../services/groupAccess');
const { sniff, saveBuffer, removeStored, resolveStored } = require('../services/fileStorage');
const rewardService = require('../services/rewardService');
const { notify } = require('../services/notificationService');

const CATEGORIES = ['Food & Dining', 'Travel & Fuel', 'Shopping', 'Stay', 'Utilities', 'Entertainment', 'Other'];

const expenseSchema = z.object({
  groupId: objectId,
  title: z.string({ required_error: 'Expense title is required' }).trim().min(1, 'Expense title is required').max(80).transform((s) => s.replace(/[<>]/g, '')),
  amount: rupees,
  paidBy: objectId,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Choose a valid date'),
  category: z.enum(CATEGORIES),
  notes: note,
  splitMode: z.enum(SPLIT_MODES),
  participants: z.array(z.object({ userId: objectId, value: z.union([z.string(), z.number()]).optional() })).min(1, 'Select at least 1 member'),
  isPrivate: z.boolean().default(false),
  source: z.enum(['manual', 'ocr']).default('manual'),
  removeAttachmentIds: z.array(objectId).default([]),
});

/** Validate input against group membership and compute exact splits. */
async function prepare(body, groupId) {
  const data = parseWith(expenseSchema, body);
  if (String(data.groupId) !== String(groupId)) throw badRequest('Group mismatch');
  const members = new Set(await activeMemberIds(groupId));
  if (!members.has(String(data.paidBy))) throw badRequest('The payer must be a member of this group');
  const notMember = data.participants.find((p) => !members.has(String(p.userId)));
  if (notMember) throw badRequest('Every participant must be a member of this group');
  const totalPaise = toPaise(data.amount);
  const splits = computeSplit(totalPaise, data.splitMode, data.participants);
  const date = new Date(`${data.date.slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw badRequest('Choose a valid date');
  return { data, totalPaise, splits, date };
}

/** Validate & store uploaded files; returns attachment sub-docs. Caller removes them on failure. */
async function storeFiles(files, userId) {
  const out = [];
  for (const f of files || []) {
    const kind = sniff(f.buffer, ['image/jpeg', 'image/png', 'application/pdf']);
    // eslint-disable-next-line no-await-in-loop
    const storedName = await saveBuffer('receipts', f.buffer, kind.ext);
    out.push({ originalName: (f.originalname || `receipt.${kind.ext}`).slice(0, 200), storedName, mimeType: kind.mime, size: f.buffer.length, uploadedBy: userId });
  }
  return out;
}
const cleanupFiles = (atts) => Promise.all(atts.map((a) => removeStored('receipts', a.storedName)));

async function loadVisibleExpense(expenseId, userId) {
  const exp = await Expense.findById(expenseId);
  if (!exp) throw notFound('Expense not found');
  const ctx = await requireMember(exp.group, userId); // 404 for non-members
  if (!canSeeExpense(exp, userId, ctx.isHost)) throw notFound('Expense not found'); // don't reveal private expenses
  return { exp, ...ctx };
}

async function serialize(exp, viewerId, isHost) {
  const parts = await ExpenseParticipant.find({ expense: exp._id }).populate('user').lean();
  const [paidBy, createdBy, group] = await Promise.all([
    User.findById(exp.paidBy).lean(),
    User.findById(exp.createdBy).lean(),
    Group.findById(exp.group, 'name').lean(),
  ]);
  return {
    id: String(exp._id),
    groupId: String(exp.group),
    groupName: group ? group.name : '',
    title: exp.title,
    amountPaise: exp.amountPaise,
    paidBy: User.toPublic(paidBy),
    createdBy: User.toPublic(createdBy),
    date: exp.date,
    category: exp.category,
    notes: exp.notes,
    splitMode: exp.splitMode,
    isPrivate: exp.isPrivate,
    status: exp.status,
    source: exp.source,
    participants: parts.map((p) => ({ user: User.toPublic(p.user), amountPaise: p.amountPaise, inputValue: p.inputValue })),
    mySharePaise: (parts.find((p) => String(p.user && p.user._id) === String(viewerId)) || {}).amountPaise || 0,
    attachments: (exp.attachments || []).map((a) => ({ id: String(a._id), originalName: a.originalName, mimeType: a.mimeType, size: a.size, uploadedAt: a.uploadedAt })),
    canEdit: isHost && exp.status === 'active',
    correctionOf: exp.correctionOf ? String(exp.correctionOf) : null,
    correctedBy: exp.correctedBy ? String(exp.correctedBy) : null,
    deleteReason: exp.deleteReason || null,
    createdAt: exp.createdAt,
    updatedAt: exp.updatedAt,
  };
}

/** Human-readable diff for the audit log */
async function diff(before, beforeParts, after) {
  const changes = [];
  const names = new Map((await User.find({ _id: { $in: [before.paidBy, after.paidBy, ...beforeParts.map((p) => p.user), ...after.splits.map((s) => s.userId)] } }, 'name').lean()).map((u) => [String(u._id), u.name]));
  const add = (field, from, to) => { if (String(from) !== String(to)) changes.push({ field, from, to }); };
  add('title', before.title, after.data.title);
  add('amount', formatINR(before.amountPaise), formatINR(after.totalPaise));
  add('paidBy', names.get(String(before.paidBy)), names.get(String(after.data.paidBy)));
  add('date', before.date.toISOString().slice(0, 10), after.date.toISOString().slice(0, 10));
  add('category', before.category, after.data.category);
  add('notes', before.notes, after.data.notes);
  add('privacy', before.isPrivate ? 'Private' : 'Visible to group', after.data.isPrivate ? 'Private' : 'Visible to group');
  const fmt = (rows) => rows.map((r) => `${names.get(String(r.user || r.userId)) || 'Member'} ${formatINR(r.amountPaise)}`).sort().join(', ');
  add('split', `${before.splitMode}: ${fmt(beforeParts)}`, `${after.data.splitMode}: ${fmt(after.splits)}`);
  return changes;
}

function isFinancialChange(before, beforeParts, after) {
  if (before.amountPaise !== after.totalPaise) return true;
  if (String(before.paidBy) !== String(after.data.paidBy)) return true;
  const a = new Map(beforeParts.map((p) => [String(p.user), p.amountPaise]));
  if (a.size !== after.splits.length) return true;
  return after.splits.some((s) => a.get(String(s.userId)) !== s.amountPaise);
}

/** True when a settlement was confirmed after this expense was recorded → direct edits are blocked */
async function lockedByConfirmedPayments(exp) {
  const people = [exp.paidBy, ...(exp.participantIds || [])];
  return !!(await Payment.exists({
    group: exp.group,
    status: { $in: ['confirmed', 'resolved'] },
    $and: [
      { $or: [{ confirmedAt: { $gte: exp.createdAt } }, { resolvedAt: { $gte: exp.createdAt } }] },
      { $or: [{ from: { $in: people } }, { to: { $in: people } }] },
    ],
  }));
}

const participantDocs = (exp, splits) => splits.map((s) => ({ expense: exp._id, group: exp.group, user: s.userId, amountPaise: s.amountPaise, inputValue: s.inputValue }));

async function notifyParticipants(exp, splits, actor, type, verb) {
  const group = await Group.findById(exp.group, 'name').lean();
  const recipients = [String(exp.paidBy), ...splits.map((s) => String(s.userId))];
  await Promise.all(
    [...new Set(recipients)].filter((id) => id !== String(actor._id)).map((id) => {
      const share = (splits.find((s) => String(s.userId) === id) || {}).amountPaise || 0;
      return notify([id], {
        type,
        title: `${verb}: ${exp.title}`,
        body: `${actor.name || 'A member'} ${verb.toLowerCase()} ${formatINR(exp.amountPaise)} in ${group ? group.name : 'your group'}${share ? ` · your share ${formatINR(share)}` : ''}.`,
        link: `/expenses/${exp._id}`,
        data: { expenseId: String(exp._id), groupId: String(exp.group) },
      });
    })
  );
}

async function notifyReward(reward) {
  if (!reward) return;
  await notify([reward.user], { type: 'reward', title: `+${reward.coins} EVENLY coins`, body: `You earned ${reward.coins} coins for ${reward.description}.`, link: '/rewards' });
}

/** GET /api/expenses?groupId=  (visible expenses only) */
const listExpenses = asyncHandler(async (req, res) => {
  const { group, isHost } = await requireMember(req.query.groupId, req.user._id);
  const items = await Expense.find({ group: group._id, status: 'active', ...expenseVisibilityFilter(req.user._id, isHost) }).sort({ date: -1 }).limit(500).populate('paidBy', 'name avatarPath status').lean();
  res.json({ expenses: items.map((e) => ({ id: String(e._id), title: e.title, amountPaise: e.amountPaise, paidBy: User.toPublic(e.paidBy), date: e.date, category: e.category, isPrivate: e.isPrivate })) });
});

/** POST /api/expenses (JSON or multipart with `data` + `attachments`) */
const createExpense = asyncHandler(async (req, res) => {
  const groupId = req.body.groupId;
  const { group, isHost } = await requireMember(groupId, req.user._id);
  const { data, totalPaise, splits, date } = await prepare(req.body, group._id);
  const attachments = await storeFiles(req.files, req.user._id);
  let result;
  try {
    result = await withTransaction(async (session) => {
      const [exp] = await Expense.create(
        [{
          group: group._id, title: data.title, amountPaise: totalPaise, paidBy: data.paidBy, createdBy: req.user._id, date,
          category: data.category, notes: data.notes, splitMode: data.splitMode, isPrivate: data.isPrivate, source: data.source,
          participantIds: splits.map((s) => s.userId), attachments,
        }],
        { session }
      );
      await ExpenseParticipant.insertMany(participantDocs(exp, splits), { session });
      await ExpenseAuditLog.create([{ expense: exp._id, group: group._id, actor: req.user._id, action: 'created', changes: [{ field: 'amount', from: null, to: formatINR(totalPaise) }] }], { session });
      const reward = await rewardService.awardForExpense(exp, splits.map((s) => s.userId), session);
      await Group.updateOne({ _id: group._id }, { $currentDate: { updatedAt: true } }, { session });
      return { exp, reward };
    });
  } catch (e) {
    await cleanupFiles(attachments);
    throw e;
  }
  await notifyParticipants(result.exp, splits, req.user, 'expense_added', 'Added');
  await notifyReward(result.reward);
  res.status(201).json({ expense: await serialize(result.exp, req.user._id, isHost), reward: result.reward ? { coins: result.reward.coins } : null });
});

/** GET /api/expenses/:id */
const getExpense = asyncHandler(async (req, res) => {
  const { exp, isHost } = await loadVisibleExpense(req.params.id, req.user._id);
  const out = await serialize(exp, req.user._id, isHost);
  out.requiresCorrectionForFinancialEdits = exp.status === 'active' ? await lockedByConfirmedPayments(exp) : false;
  res.json({ expense: out });
});

/** PUT /api/expenses/:id – host only. Blocked for financial changes once settlements were confirmed. */
const updateExpense = asyncHandler(async (req, res) => {
  const exp = await Expense.findById(req.params.id);
  if (!exp) throw notFound('Expense not found');
  await requireHost(exp.group, req.user._id);
  if (exp.status !== 'active') throw conflict('This expense was already corrected or deleted', 'EXPENSE_NOT_ACTIVE');
  const after = await prepare({ ...req.body, groupId: String(exp.group) }, exp.group);
  const beforeParts = await ExpenseParticipant.find({ expense: exp._id }).lean();

  if (isFinancialChange(exp, beforeParts, after) && (await lockedByConfirmedPayments(exp))) {
    throw conflict(
      'A payment in this group has been confirmed since this expense was added. Amounts can only be changed through a correction, so the history stays transparent.',
      'REQUIRES_CORRECTION'
    );
  }

  const changes = await diff(exp, beforeParts, after);
  const removeIds = new Set(after.data.removeAttachmentIds.map(String));
  const removed = exp.attachments.filter((a) => removeIds.has(String(a._id)));
  const added = await storeFiles(req.files, req.user._id);
  try {
    await withTransaction(async (session) => {
      Object.assign(exp, {
        title: after.data.title, amountPaise: after.totalPaise, paidBy: after.data.paidBy, date: after.date, category: after.data.category,
        notes: after.data.notes, splitMode: after.data.splitMode, isPrivate: after.data.isPrivate, participantIds: after.splits.map((s) => s.userId),
      });
      exp.attachments = [...exp.attachments.filter((a) => !removeIds.has(String(a._id))), ...added];
      await exp.save({ session });
      await ExpenseParticipant.deleteMany({ expense: exp._id }, { session });
      await ExpenseParticipant.insertMany(participantDocs(exp, after.splits), { session });
      const logs = [];
      if (changes.length) logs.push({ expense: exp._id, group: exp.group, actor: req.user._id, action: 'updated', changes });
      added.forEach((a) => logs.push({ expense: exp._id, group: exp.group, actor: req.user._id, action: 'attachment_added', changes: [{ field: 'attachment', from: null, to: a.originalName }] }));
      removed.forEach((a) => logs.push({ expense: exp._id, group: exp.group, actor: req.user._id, action: 'attachment_removed', changes: [{ field: 'attachment', from: a.originalName, to: null }] }));
      if (logs.length) await ExpenseAuditLog.insertMany(logs, { session });
      // Edits never mint coins; if the expense no longer qualifies, take the coins back
      const others = after.splits.filter((s) => String(s.userId) !== String(exp.paidBy));
      if (!rewardService.isQualifying(exp.amountPaise) || !others.length) await rewardService.reverse('expense', exp._id, 'Expense edited below the reward threshold', session);
    });
  } catch (e) {
    await cleanupFiles(added);
    throw e;
  }
  await cleanupFiles(removed);
  if (changes.length) await notifyParticipants(exp, after.splits, req.user, 'expense_updated', 'Updated');
  res.json({ expense: await serialize(exp, req.user._id, true) });
});

/**
 * POST /api/expenses/:id/correction – host only.
 * Keeps the original (status "corrected") and records a new linked expense with the
 * corrected values, so confirmed settlements are never silently rewritten.
 */
const correctExpense = asyncHandler(async (req, res) => {
  const orig = await Expense.findById(req.params.id);
  if (!orig) throw notFound('Expense not found');
  await requireHost(orig.group, req.user._id);
  if (orig.status !== 'active') throw conflict('This expense was already corrected or deleted', 'EXPENSE_NOT_ACTIVE');
  const after = await prepare({ ...req.body, groupId: String(orig.group) }, orig.group);
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 200) : '';
  const beforeParts = await ExpenseParticipant.find({ expense: orig._id }).lean();
  const changes = await diff(orig, beforeParts, after);
  const removeIds = new Set(after.data.removeAttachmentIds.map(String));
  const added = await storeFiles(req.files, req.user._id);
  let created;
  try {
    created = await withTransaction(async (session) => {
      const [exp] = await Expense.create(
        [{
          group: orig.group, title: after.data.title, amountPaise: after.totalPaise, paidBy: after.data.paidBy, createdBy: req.user._id, date: after.date,
          category: after.data.category, notes: after.data.notes, splitMode: after.data.splitMode, isPrivate: after.data.isPrivate,
          participantIds: after.splits.map((s) => s.userId), correctionOf: orig._id, source: orig.source,
          attachments: [...orig.attachments.filter((a) => !removeIds.has(String(a._id))).map((a) => { const { _id, ...rest } = a.toObject(); return rest; }), ...added],
        }],
        { session }
      );
      await ExpenseParticipant.insertMany(participantDocs(exp, after.splits), { session });
      orig.status = 'corrected';
      orig.correctedBy = exp._id;
      await orig.save({ session });
      await ExpenseAuditLog.insertMany(
        [
          { expense: orig._id, group: orig.group, actor: req.user._id, action: 'corrected', changes, reason, relatedExpense: exp._id },
          { expense: exp._id, group: orig.group, actor: req.user._id, action: 'correction_created', changes, reason, relatedExpense: orig._id },
        ],
        { session }
      );
      const others = after.splits.filter((s) => String(s.userId) !== String(after.data.paidBy));
      if (!rewardService.isQualifying(after.totalPaise) || !others.length) await rewardService.reverse('expense', orig._id, 'Corrected below the reward threshold', session);
      return exp;
    });
  } catch (e) {
    await cleanupFiles(added);
    throw e;
  }
  await notifyParticipants(created, after.splits, req.user, 'expense_updated', 'Corrected');
  res.status(201).json({ expense: await serialize(created, req.user._id, true) });
});

/** DELETE /api/expenses/:id { reason } – host only, soft delete with audit trail */
const deleteExpense = asyncHandler(async (req, res) => {
  const exp = await Expense.findById(req.params.id);
  if (!exp) throw notFound('Expense not found');
  await requireHost(exp.group, req.user._id);
  if (exp.status !== 'active') throw conflict('This expense was already corrected or deleted', 'EXPENSE_NOT_ACTIVE');
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().replace(/[<>]/g, '').slice(0, 200) : '';
  if ((await lockedByConfirmedPayments(exp)) && reason.length < 3) {
    throw badRequest('Payments were confirmed after this expense. Add a short reason for deleting it.', 'REASON_REQUIRED');
  }
  const parts = await ExpenseParticipant.find({ expense: exp._id }).lean();
  await withTransaction(async (session) => {
    exp.status = 'deleted';
    exp.deletedAt = new Date();
    exp.deletedBy = req.user._id;
    exp.deleteReason = reason;
    await exp.save({ session });
    await ExpenseAuditLog.create([{ expense: exp._id, group: exp.group, actor: req.user._id, action: 'deleted', reason, changes: [{ field: 'status', from: 'active', to: 'deleted' }] }], { session });
    await rewardService.reverse('expense', exp._id, 'Expense deleted', session);
  });
  await notifyParticipants(exp, parts.map((p) => ({ userId: p.user, amountPaise: p.amountPaise })), req.user, 'expense_deleted', 'Deleted');
  res.json({ ok: true });
});

/** GET /api/expenses/:id/attachments/:attId – streamed only to people allowed to see the expense */
const downloadAttachment = asyncHandler(async (req, res) => {
  const { exp } = await loadVisibleExpense(req.params.id, req.user._id);
  const att = exp.attachments.id(req.params.attId);
  if (!att) throw notFound('Attachment not found');
  res.setHeader('Content-Type', att.mimeType);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `${req.query.download ? 'attachment' : 'inline'}; filename="${encodeURIComponent(att.originalName || 'receipt')}"`);
  res.sendFile(resolveStored('receipts', att.storedName));
});

/** GET /api/expenses/:id/audit */
const auditLog = asyncHandler(async (req, res) => {
  const { exp } = await loadVisibleExpense(req.params.id, req.user._id);
  const ids = [exp._id, exp.correctionOf, exp.correctedBy].filter(Boolean);
  const logs = await ExpenseAuditLog.find({ expense: { $in: ids } }).sort({ createdAt: -1 }).populate('actor', 'name avatarPath status').lean();
  res.json({
    entries: logs.map((l) => ({ id: String(l._id), expenseId: String(l.expense), action: l.action, actor: User.toPublic(l.actor), changes: l.changes, reason: l.reason || null, relatedExpense: l.relatedExpense ? String(l.relatedExpense) : null, at: l.createdAt })),
  });
});

module.exports = { CATEGORIES, listExpenses, createExpense, getExpense, updateExpense, correctExpense, deleteExpense, downloadAttachment, auditLog };
