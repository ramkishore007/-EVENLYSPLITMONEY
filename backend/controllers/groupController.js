const crypto = require('crypto');
const mongoose = require('mongoose');
const env = require('../config/env');
const { Group, GroupMember, User, Expense, ExpenseParticipant, Payment, Settlement, UserPreference, Chat, Notification } = require('../models');
const { asyncHandler, parseWith, badRequest, notFound, conflict } = require('../utils/http');
const { z, objectId, phone } = require('../utils/validators');
const { withTransaction } = require('../services/transaction');
const { requireMember, requireHost, expenseVisibilityFilter } = require('../services/groupAccess');
const { getGroupLedger, getUserOverview } = require('../services/balanceService');
const { buildGroupCards } = require('../services/groupSummary');
const { notify } = require('../services/notificationService');
const { formatINR } = require('../utils/money');
const { sniff, saveBuffer, removeStored } = require('../services/fileStorage');

const GROUP_TYPES = ['Trip', 'Home', 'Dining', 'Office', 'Other'];
const inviteLink = (code) => `${env.appUrl.replace(/\/$/, '')}/join/${code.toLowerCase()}`;

async function newInviteCode(name) {
  const prefix = (name.replace(/[^a-z]/gi, '').toUpperCase().slice(0, 5) || 'GROUP');
  for (let i = 0; i < 8; i += 1) {
    const code = `${prefix}-${crypto.randomInt(1000, 10000)}`;
    // eslint-disable-next-line no-await-in-loop
    if (!(await Group.exists({ inviteCode: code }))) return code;
  }
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

/** Find a user by phone, or create an "invited" placeholder that activates on first sign-in. */
async function resolveUserByPhone(p, name, session) {
  let u = await User.findOne({ phone: p }).session(session);
  if (!u) {
    [u] = await User.create([{ phone: p, name: (name || '').trim().slice(0, 60), status: 'invited' }], { session });
  } else if (!u.name && name) {
    u.name = name.trim().slice(0, 60);
    await u.save({ session });
  }
  return u;
}

/** Users who share at least one active group with `userId` */
async function contactIds(userId) {
  const mine = await GroupMember.find({ user: userId, status: 'active' }, 'group').lean();
  const rows = await GroupMember.find({ group: { $in: mine.map((m) => m.group) }, status: 'active', user: { $ne: userId } }, 'user').lean();
  return [...new Set(rows.map((r) => String(r.user)))];
}

const memberInput = z.object({
  name: z.string().trim().max(60).optional(),
  phone,
});

/** GET /api/groups */
const listGroups = asyncHandler(async (req, res) => {
  const ov = await getUserOverview(req.user._id);
  res.json({ groups: await buildGroupCards(req.user._id, ov.perGroup) });
});

/** POST /api/groups { name, type, members: [{name, phone}], memberIds: [] } */
const createGroup = asyncHandler(async (req, res) => {
  const data = parseWith(
    z.object({
      name: z.string({ required_error: 'Please enter a group name' }).trim().min(2, 'Please enter a group name (at least 2 characters).').max(60).transform((s) => s.replace(/[<>]/g, '')),
      type: z.enum(GROUP_TYPES).default('Trip'),
      members: z.array(memberInput).max(50).default([]),
      memberIds: z.array(objectId).max(50).default([]),
    }),
    req.body
  );
  const allowedContacts = new Set(await contactIds(req.user._id));
  const badId = data.memberIds.find((id) => !allowedContacts.has(String(id)));
  if (badId) throw badRequest('You can only add people from your groups, or invite by phone number');

  const code = await newInviteCode(data.name);
  const result = await withTransaction(async (session) => {
    const [group] = await Group.create([{ name: data.name, type: data.type, host: req.user._id, inviteCode: code }], { session });
    const memberUsers = new Map();
    for (const m of data.members) {
      // eslint-disable-next-line no-await-in-loop
      const u = await resolveUserByPhone(m.phone, m.name, session);
      if (String(u._id) !== String(req.user._id)) memberUsers.set(String(u._id), u);
    }
    data.memberIds.forEach((id) => { if (!memberUsers.has(String(id))) memberUsers.set(String(id), { _id: id }); });
    await GroupMember.create(
      [
        { group: group._id, user: req.user._id, role: 'host', addedBy: req.user._id },
        ...[...memberUsers.values()].map((u) => ({ group: group._id, user: u._id, role: 'member', addedBy: req.user._id })),
      ],
      { session, ordered: true }
    );
    await Chat.create([{ type: 'group', group: group._id }], { session });
    return { group, memberIds: [...memberUsers.keys()] };
  });

  await notify(result.memberIds, {
    type: 'group_added',
    title: `Added to ${result.group.name}`,
    body: `${req.user.name || 'A friend'} added you to "${result.group.name}" on EVENLY.`,
    link: `/groups/${result.group._id}`,
    data: { groupId: String(result.group._id) },
  });
  res.status(201).json({ group: { id: String(result.group._id), name: result.group.name, inviteCode: code, inviteLink: inviteLink(code) } });
});

/** GET /api/groups/:id */
const getGroup = asyncHandler(async (req, res) => {
  const { group, membership, isHost } = await requireMember(req.params.id, req.user._id);
  const uid = String(req.user._id);
  const [members, ledger, prefs, chat] = await Promise.all([
    GroupMember.find({ group: group._id, status: 'active' }).populate('user').sort({ joinedAt: 1 }).lean(),
    getGroupLedger(group._id),
    UserPreference.forUser(req.user._id),
    // groups created before chat existed get their chat on first open
    Chat.findOneAndUpdate({ type: 'group', group: group._id }, { $setOnInsert: { type: 'group', group: group._id } }, { upsert: true, new: true, projection: '_id' }).lean(),
  ]);

  const visibleFilter = { group: group._id, status: 'active', ...expenseVisibilityFilter(req.user._id, isHost) };
  const expenses = await Expense.find(visibleFilter).sort({ date: -1, createdAt: -1 }).limit(200).populate('paidBy', 'name avatarPath status phone').lean();
  const hiddenPrivateCount = (await Expense.countDocuments({ group: group._id, status: 'active' })) - (await Expense.countDocuments(visibleFilter));
  const shares = await ExpenseParticipant.find({ user: req.user._id, expense: { $in: expenses.map((e) => e._id) } }).lean();
  const shareBy = new Map(shares.map((s) => [String(s.expense), s.amountPaise]));

  const relation = new Map();
  ledger.plan.forEach((e) => {
    if (e.to === uid) relation.set(e.from, { direction: 'owes_you', amountPaise: e.amountPaise });
    if (e.from === uid) relation.set(e.to, { direction: 'you_owe', amountPaise: e.amountPaise });
  });

  res.json({
    group: {
      id: String(group._id),
      name: group.name,
      type: group.type,
      coverImageUrl: group.coverImageUrl || null,
      ...Group.imageUrls(group),
      inviteCode: group.inviteCode,
      inviteLink: inviteLink(group.inviteCode),
      hostId: String(group.host),
      isHost,
      myRole: membership.role,
      pinned: (prefs.pinnedGroups || []).map(String).includes(String(group._id)),
      chatId: chat ? String(chat._id) : null,
      createdAt: group.createdAt,
    },
    members: members.filter((m) => m.user).map((m) => ({ ...User.toPublic(m.user), role: m.role, isYou: String(m.user._id) === uid, hasUpi: !!m.user.upiId })),
    totalSpentPaise: ledger.totalSpentPaise,
    myNetPaise: ledger.net.get(uid) || 0,
    balances: members
      .filter((m) => m.user && String(m.user._id) !== uid)
      .map((m) => ({ user: User.toPublic(m.user), ...(relation.get(String(m.user._id)) || { direction: 'settled', amountPaise: 0 }) })),
    expenses: expenses.map((e) => ({
      id: String(e._id),
      title: e.title,
      amountPaise: e.amountPaise,
      paidBy: User.toPublic(e.paidBy),
      date: e.date,
      category: e.category,
      notes: e.notes,
      isPrivate: e.isPrivate,
      mySharePaise: shareBy.get(String(e._id)) || 0,
      attachmentCount: (e.attachments || []).length,
    })),
    hiddenPrivateCount,
  });
});

/** PATCH /api/groups/:id { name?, type? } – host only */
const updateGroup = asyncHandler(async (req, res) => {
  await requireHost(req.params.id, req.user._id);
  const data = parseWith(
    z.object({ name: z.string().trim().min(2).max(60).optional(), type: z.enum(GROUP_TYPES).optional() }),
    req.body
  );
  const g = await Group.findByIdAndUpdate(req.params.id, { $set: data }, { new: true });
  res.json({ group: { id: String(g._id), name: g.name, type: g.type } });
});

/** POST /api/groups/:id/members { phone, name } or { userId } – any member can invite */
const addMember = asyncHandler(async (req, res) => {
  const { group } = await requireMember(req.params.id, req.user._id);
  const body = parseWith(z.union([memberInput, z.object({ userId: objectId })]), req.body);
  let user;
  if (body.userId) {
    if (!(await contactIds(req.user._id)).includes(String(body.userId))) throw badRequest('You can only add people from your groups, or invite by phone number');
    user = await User.findById(body.userId);
  } else {
    user = await resolveUserByPhone(body.phone, body.name, null);
  }
  if (!user || user.status === 'deleted') throw notFound('User not found');
  const existing = await GroupMember.findOne({ group: group._id, user: user._id });
  if (existing && existing.status === 'active') throw conflict(`${user.name || 'This person'} is already in the group`, 'ALREADY_MEMBER');
  if (existing) {
    existing.status = 'active';
    existing.role = 'member';
    await existing.save();
  } else {
    await GroupMember.create({ group: group._id, user: user._id, role: 'member', addedBy: req.user._id });
  }
  await Group.updateOne({ _id: group._id }, { $set: { updatedAt: new Date() } });
  await notify([user._id], {
    type: 'group_added',
    title: `Added to ${group.name}`,
    body: `${req.user.name || 'A friend'} added you to "${group.name}" on EVENLY.`,
    link: `/groups/${group._id}`,
    data: { groupId: String(group._id) },
  });
  res.status(201).json({ member: User.toPublic(user) });
});

/**
 * POST /api/groups/:id/members/bulk { members: [{ name?, phone }] } – add people picked from the phone's
 * contacts (WhatsApp-style). Registered users are added directly; others become "invited" and see the
 * group as soon as they sign in with that number.
 */
const addMembersBulk = asyncHandler(async (req, res) => {
  const { group } = await requireMember(req.params.id, req.user._id);
  const { members } = parseWith(z.object({ members: z.array(memberInput).min(1).max(100) }), req.body);
  const added = [];
  const already = [];
  for (const m of members) {
    // eslint-disable-next-line no-await-in-loop
    const user = await resolveUserByPhone(m.phone, m.name, null);
    if (String(user._id) === String(req.user._id) || user.status === 'deleted') continue;
    // eslint-disable-next-line no-await-in-loop
    const existing = await GroupMember.findOne({ group: group._id, user: user._id });
    if (existing && existing.status === 'active') { already.push(User.toPublic(user)); continue; }
    if (existing) { existing.status = 'active'; existing.role = 'member'; await existing.save(); } // eslint-disable-line no-await-in-loop
    else await GroupMember.create({ group: group._id, user: user._id, role: 'member', addedBy: req.user._id }); // eslint-disable-line no-await-in-loop
    added.push({ ...User.toPublic(user), invited: user.status === 'invited' });
  }
  await Group.updateOne({ _id: group._id }, { $currentDate: { updatedAt: true } });
  await notify(added.map((a) => a.id), { type: 'group_added', title: `Added to ${group.name}`, body: `${req.user.name || 'A friend'} added you to "${group.name}" on EVENLY.`, link: `/groups/${group._id}`, data: { groupId: String(group._id) } });
  res.status(201).json({ added, already, inviteLink: inviteLink(group.inviteCode) });
});

/** GET /api/groups/invite/:code – preview before joining */
const previewInvite = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ inviteCode: String(req.params.code).toUpperCase() }).lean();
  if (!group) throw notFound('This invite link is not valid');
  const memberCount = await GroupMember.countDocuments({ group: group._id, status: 'active' });
  const host = await User.findById(group.host).lean();
  const already = await GroupMember.exists({ group: group._id, user: req.user._id, status: 'active' });
  res.json({ group: { id: String(group._id), name: group.name, type: group.type, memberCount, hostName: host ? host.name : '' }, alreadyMember: !!already });
});

/** POST /api/groups/join/:code */
const joinByCode = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ inviteCode: String(req.params.code).toUpperCase() });
  if (!group) throw notFound('This invite link is not valid');
  await GroupMember.findOneAndUpdate(
    { group: group._id, user: req.user._id },
    { $set: { status: 'active' }, $setOnInsert: { role: 'member', addedBy: group.host, joinedAt: new Date() } },
    { upsert: true }
  );
  await notify([group.host], { type: 'group_added', title: `${req.user.name || 'Someone'} joined ${group.name}`, body: 'They joined using your invite link.', link: `/groups/${group._id}` }, { exclude: req.user._id });
  res.json({ group: { id: String(group._id), name: group.name } });
});

/** PUT /api/groups/:id/pin { pinned } – per-user preference, survives logout */
const pinGroup = asyncHandler(async (req, res) => {
  await requireMember(req.params.id, req.user._id);
  const { pinned } = parseWith(z.object({ pinned: z.boolean() }), req.body);
  const gid = new mongoose.Types.ObjectId(req.params.id);
  const update = pinned ? { $addToSet: { pinnedGroups: gid } } : { $pull: { pinnedGroups: gid } };
  const p = await UserPreference.findOneAndUpdate({ user: req.user._id }, update, { upsert: true, new: true });
  res.json({ pinned, pinnedGroups: p.pinnedGroups.map(String) });
});

function paymentRow(p, names) {
  return {
    id: String(p._id),
    from: names.get(String(p.from)),
    to: names.get(String(p.to)),
    amountPaise: p.amountPaise,
    resolvedAmountPaise: p.resolvedAmountPaise ?? null,
    status: p.status,
    method: p.method,
    note: p.note,
    utr: p.utr || null,
    disputeReason: p.disputeReason || null,
    date: p.confirmedAt || p.resolvedAt || p.disputedAt || p.submittedAt || p.initiatedAt || p.createdAt,
    initiatedAt: p.initiatedAt,
    submittedAt: p.submittedAt || null,
  };
}

/** GET /api/groups/:id/tracker – Pending Payment Tracker */
const tracker = asyncHandler(async (req, res) => {
  const { group } = await requireMember(req.params.id, req.user._id);
  const [ledger, members, payments] = await Promise.all([
    getGroupLedger(group._id),
    GroupMember.find({ group: group._id, status: 'active' }).populate('user').lean(),
    Payment.find({ group: group._id, status: { $nin: ['cancelled', 'failed'] } }).sort({ createdAt: -1 }).limit(300).lean(),
  ]);
  const names = new Map(members.filter((m) => m.user).map((m) => [String(m.user._id), User.toPublic(m.user)]));
  const missing = payments.flatMap((p) => [String(p.from), String(p.to)]).filter((id) => !names.has(id));
  if (missing.length) (await User.find({ _id: { $in: missing } }).lean()).forEach((u) => names.set(String(u._id), User.toPublic(u)));

  const owes = new Map();
  const recv = new Map();
  ledger.plan.forEach((e) => {
    owes.set(e.from, (owes.get(e.from) || 0) + e.amountPaise);
    recv.set(e.to, (recv.get(e.to) || 0) + e.amountPaise);
  });

  const rank = { disputed: 3, awaiting_confirmation: 2, initiated: 1 };
  const edges = ledger.plan.map((e) => {
    const inflight = payments
      .filter((p) => String(p.from) === e.from && String(p.to) === e.to && rank[p.status])
      .sort((a, b) => rank[b.status] - rank[a.status])[0];
    const last = inflight || payments.find((p) => String(p.from) === e.from && String(p.to) === e.to);
    return {
      from: names.get(e.from),
      to: names.get(e.to),
      amountPaise: e.amountPaise,
      status: inflight ? inflight.status : 'pending',
      latestPayment: last ? paymentRow(last, names) : null,
    };
  });

  res.json({
    group: { id: String(group._id), name: group.name },
    totalOutstandingPaise: ledger.plan.reduce((a, e) => a + e.amountPaise, 0),
    members: [...names.values()]
      .filter((u) => members.some((m) => m.user && String(m.user._id) === u.id))
      .map((u) => ({
        user: u,
        netPaise: ledger.net.get(u.id) || 0,
        owesPaise: owes.get(u.id) || 0,
        receivablePaise: recv.get(u.id) || 0,
      })),
    edges,
    payments: payments.map((p) => paymentRow(p, names)),
  });
});

/** GET /api/groups/:id/settlement-summary */
const settlementSummary = asyncHandler(async (req, res) => {
  const { group } = await requireMember(req.params.id, req.user._id);
  const ledger = await getGroupLedger(group._id);
  const history = await Settlement.find({ group: group._id }).sort({ settledAt: -1 }).limit(100).lean();
  const ids = new Set();
  ledger.plan.forEach((e) => { ids.add(e.from); ids.add(e.to); });
  history.forEach((s) => { ids.add(String(s.from)); ids.add(String(s.to)); });
  const users = await User.find({ _id: { $in: [...ids] } }).lean();
  const names = new Map(users.map((u) => [String(u._id), User.toPublic(u)]));
  const inflight = await Payment.find({ group: group._id, status: { $in: ['awaiting_confirmation', 'disputed'] } }).lean();
  res.json({
    group: { id: String(group._id), name: group.name },
    totalSpentPaise: ledger.totalSpentPaise,
    naiveTransactionCount: ledger.pairwiseCount,
    simplifiedTransactionCount: ledger.plan.length,
    plan: ledger.plan.map((e) => {
      const pend = inflight.find((p) => String(p.from) === e.from && String(p.to) === e.to);
      return { from: names.get(e.from), to: names.get(e.to), amountPaise: e.amountPaise, inflightStatus: pend ? pend.status : null, inflightAmountPaise: pend ? pend.amountPaise : 0 };
    }),
    history: history.map((s) => ({
      id: String(s._id),
      paymentId: String(s.payment),
      from: names.get(String(s.from)),
      to: names.get(String(s.to)),
      amountPaise: s.amountPaise,
      kind: s.kind,
      note: s.note,
      outstandingBeforePaise: s.outstandingBeforePaise,
      outstandingAfterPaise: s.outstandingAfterPaise,
      settledAt: s.settledAt,
    })),
  });
});

/** GET /api/users/contacts – people you share groups with (for quick-adding to a new group) */
const contacts = asyncHandler(async (req, res) => {
  const ids = await contactIds(req.user._id);
  const users = await User.find({ _id: { $in: ids }, status: { $ne: 'deleted' } }).sort({ name: 1 }).lean();
  res.json({ contacts: users.map((u) => ({ ...User.toPublic(u), phone: u.phone ? `+91 ${u.phone.slice(-10, -5)} ${u.phone.slice(-5)}` : null })) });
});

/** DELETE /api/groups/:id/members/:userId – host removes a member with no outstanding balance */
const removeMember = asyncHandler(async (req, res) => {
  const { group } = await requireHost(req.params.id, req.user._id);
  if (String(req.params.userId) === String(req.user._id)) throw badRequest('The host cannot remove themself');
  const ledger = await getGroupLedger(group._id);
  if ((ledger.net.get(String(req.params.userId)) || 0) !== 0) throw conflict('This member still has an outstanding balance in the group', 'BALANCE_OUTSTANDING');
  const r = await GroupMember.updateOne({ group: group._id, user: req.params.userId, status: 'active' }, { $set: { status: 'left' } });
  if (!r.matchedCount) throw notFound('Member not found');
  res.json({ ok: true });
});

/**
 * GET /api/groups/:id/members/:userId – a member's profile as other members of the SAME group
 * may see it (tap a member's picture). Includes the UPI ID so people can pay each other; the
 * phone number is never returned. Outsiders, or a user who isn't in this group, get 404.
 */
const memberProfile = asyncHandler(async (req, res) => {
  const { group } = await requireMember(req.params.id, req.user._id);
  if (!mongoose.isValidObjectId(req.params.userId)) throw notFound('Member not found');
  const m = await GroupMember.findOne({ group: group._id, user: req.params.userId, status: 'active' }).populate('user').lean();
  if (!m || !m.user || m.user.status === 'deleted') throw notFound('Member not found');
  const uid = String(req.user._id);
  const theirId = String(m.user._id);
  const ledger = await getGroupLedger(group._id);
  const iOwe = ledger.plan.find((e) => e.from === uid && e.to === theirId);
  const theyOwe = ledger.plan.find((e) => e.from === theirId && e.to === uid);
  const sharedGroups = await GroupMember.countDocuments({
    user: m.user._id,
    status: 'active',
    group: { $in: (await GroupMember.find({ user: req.user._id, status: 'active' }, 'group').lean()).map((r) => r.group) },
  });
  res.json({
    profile: {
      ...User.toPublic(m.user),
      userCode: m.user.userCode || null,
      upiId: m.user.upiId || null,
      role: m.role,
      isYou: theirId === uid,
      joinedGroupAt: m.joinedAt,
      sharedGroups,
      netInGroupPaise: ledger.net.get(theirId) || 0,
      youOwePaise: iOwe ? iOwe.amountPaise : 0,
      owesYouPaise: theyOwe ? theyOwe.amountPaise : 0,
    },
  });
});

/** PUT /api/groups/:id/photo and /cover (multipart: image) – host only. JPG/PNG checked by magic bytes. */
function uploadGroupImage(kind) {
  const field = kind === 'photo' ? 'photoPath' : 'coverPath';
  return asyncHandler(async (req, res) => {
    const { group } = await requireHost(req.params.id, req.user._id);
    if (!req.file) throw badRequest('Choose a photo to upload');
    const type = sniff(req.file.buffer, ['image/jpeg', 'image/png']);
    const name = await saveBuffer('groups', req.file.buffer, type.ext);
    await Group.updateOne(
      { _id: group._id },
      kind === 'cover' ? { $set: { coverPath: `groups/${name}` }, $unset: { coverPreset: 1, coverImageUrl: 1 } } : { $set: { photoPath: `groups/${name}` } }
    );
    if (group[field]) await removeStored('groups', group[field].replace(/^groups\//, ''));
    const fresh = await Group.findById(group._id).lean();
    const others = (await GroupMember.find({ group: group._id, status: 'active', user: { $ne: req.user._id } }, 'user').lean()).map((m) => m.user);
    await notify(others, { type: 'group_updated', title: `${group.name} has a new ${kind === 'photo' ? 'group photo' : 'cover photo'}`, body: `${req.user.name || 'The host'} changed it.`, link: `/groups/${group._id}`, data: { groupId: String(group._id) } });
    res.json(Group.imageUrls(fresh));
  });
}

/** DELETE /api/groups/:id/photo and /cover – host only */
function removeGroupImage(kind) {
  const field = kind === 'photo' ? 'photoPath' : 'coverPath';
  return asyncHandler(async (req, res) => {
    const { group } = await requireHost(req.params.id, req.user._id);
    const unset = kind === 'cover' ? { [field]: 1, coverImageUrl: 1 } : { [field]: 1 };
    await Group.updateOne({ _id: group._id }, { $unset: unset });
    if (group[field]) await removeStored('groups', group[field].replace(/^groups\//, ''));
    res.json(Group.imageUrls(await Group.findById(group._id).lean()));
  });
}

/**
 * PUT /api/groups/:id/cover-preset { preset } – host picks one of the built-in illustrated covers
 * (Trip / Home / Dining / Office / Other). Replaces an uploaded cover photo.
 */
const setCoverPreset = asyncHandler(async (req, res) => {
  const { group } = await requireHost(req.params.id, req.user._id);
  const { preset } = parseWith(z.object({ preset: z.enum(['Trip', 'Home', 'Dining', 'Office', 'Other']) }), req.body);
  await Group.updateOne({ _id: group._id }, { $set: { coverPreset: preset }, $unset: { coverPath: 1, coverImageUrl: 1 } });
  if (group.coverPath) await removeStored('groups', group.coverPath.replace(/^groups\//, ''));
  res.json(Group.imageUrls(await Group.findById(group._id).lean()));
});

/**
 * POST /api/groups/:id/members/:userId/request-upi – ask a member who has no UPI ID to add one,
 * so others can pay them with Google Pay / PhonePe. At most once every 6 hours per person.
 */
const requestUpi = asyncHandler(async (req, res) => {
  const { group } = await requireMember(req.params.id, req.user._id);
  if (!mongoose.isValidObjectId(req.params.userId) || String(req.params.userId) === String(req.user._id)) throw notFound('Member not found');
  const m = await GroupMember.findOne({ group: group._id, user: req.params.userId, status: 'active' }).populate('user').lean();
  if (!m || !m.user || m.user.status === 'deleted') throw notFound('Member not found');
  if (m.user.upiId) throw conflict(`${m.user.name || 'They'} already added a UPI ID. You can pay now.`, 'HAS_UPI');
  const recent = await Notification.exists({
    user: m.user._id, type: 'upi_request', 'data.fromUserId': String(req.user._id), createdAt: { $gt: new Date(Date.now() - 6 * 60 * 60 * 1000) },
  });
  if (recent) throw conflict(`You already asked ${m.user.name || 'them'} recently.`, 'ALREADY_ASKED');
  const ledger = await getGroupLedger(group._id);
  const owed = ledger.plan.find((e) => e.from === String(req.user._id) && e.to === String(m.user._id));
  await notify([m.user._id], {
    type: 'upi_request',
    title: `${req.user.name || 'A member'} wants to pay you`,
    body: `${req.user.name || 'A member'} wants to pay you${owed ? ` ${formatINR(owed.amountPaise)}` : ''} for "${group.name}" by UPI. Add your UPI ID in Profile so they can pay with Google Pay or PhonePe.`,
    link: '/profile',
    data: { groupId: String(group._id), fromUserId: String(req.user._id) },
  });
  res.json({ ok: true });
});

/** PUT /api/groups/:id/host { userId } – the host hands host rights to another active member */
const transferHost = asyncHandler(async (req, res) => {
  const { group } = await requireHost(req.params.id, req.user._id);
  const { userId } = parseWith(z.object({ userId: objectId }), req.body);
  if (String(userId) === String(req.user._id)) throw badRequest('You are already the host');
  const target = await GroupMember.findOne({ group: group._id, user: userId, status: 'active' }).populate('user').lean();
  if (!target || !target.user || target.user.status !== 'active') throw notFound('Member not found (invited people must sign in first)');
  await withTransaction(async (session) => {
    await GroupMember.updateOne({ group: group._id, user: req.user._id }, { $set: { role: 'member' } }, { session });
    await GroupMember.updateOne({ group: group._id, user: userId }, { $set: { role: 'host' } }, { session });
    await Group.updateOne({ _id: group._id }, { $set: { host: userId } }, { session });
  });
  await notify([userId], { type: 'group_updated', title: `You're now the host of ${group.name}`, body: `${req.user.name || 'The host'} made you the group host. You can now edit expenses and manage members.`, link: `/groups/${group._id}`, data: { groupId: String(group._id) } });
  res.json({ ok: true, hostId: String(userId) });
});

module.exports = {
  memberProfile, uploadGroupImage, removeGroupImage, transferHost, setCoverPreset, requestUpi,
  listGroups, createGroup, getGroup, updateGroup, addMember, addMembersBulk, previewInvite, joinByCode, pinGroup, tracker, settlementSummary, contacts, removeMember, contactIds,
};
