const mongoose = require('mongoose');
const { Chat, Message, GroupMember, Group, User, UserPreference } = require('../models');
const { asyncHandler, parseWith, notFound, badRequest } = require('../utils/http');
const { z, objectId } = require('../utils/validators');
const { canAccessChat } = require('../services/chatAccess');
const { emitToChat } = require('../services/socket');
const { notify } = require('../services/notificationService');
const { contactIds } = require('./groupController');

async function loadChat(chatId, userId) {
  if (!mongoose.isValidObjectId(chatId)) throw notFound('Chat not found');
  const chat = await Chat.findById(chatId);
  // 404 (not 403) so private conversations are not even revealed to exist
  if (!chat || !(await canAccessChat(chat, userId))) throw notFound('Chat not found');
  return chat;
}

/** GET /api/chats – group chats for every group + direct chats; pinned first */
const listChats = asyncHandler(async (req, res) => {
  const uid = String(req.user._id);
  const memberships = await GroupMember.find({ user: req.user._id, status: 'active' }, 'group').lean();
  const groupIds = memberships.map((m) => m.group);
  // make sure every group has its chat (groups created before chat existed / seed data)
  await Promise.all(groupIds.map((g) => Chat.updateOne({ type: 'group', group: g }, { $setOnInsert: { type: 'group', group: g } }, { upsert: true })));
  const [chats, prefs, groups] = await Promise.all([
    Chat.find({ $or: [{ type: 'group', group: { $in: groupIds } }, { type: 'direct', members: req.user._id }] }).lean(),
    UserPreference.forUser(req.user._id),
    Group.find({ _id: { $in: groupIds } }, 'name type').lean(),
  ]);
  const gName = new Map(groups.map((g) => [String(g._id), g]));
  const others = chats.filter((c) => c.type === 'direct').map((c) => c.members.find((m) => String(m) !== uid));
  const users = await User.find({ _id: { $in: others } }).lean();
  const uBy = new Map(users.map((u) => [String(u._id), u]));
  const pinned = (prefs.pinnedChats || []).map(String);

  const out = chats.map((c) => {
    const other = c.type === 'direct' ? uBy.get(String(c.members.find((m) => String(m) !== uid))) : null;
    return {
      id: String(c._id),
      type: c.type,
      title: c.type === 'group' ? (gName.get(String(c.group)) || {}).name : User.toPublic(other)?.name,
      groupId: c.group ? String(c.group) : null,
      otherUser: other ? User.toPublic(other) : null,
      lastMessagePreview: c.lastMessagePreview || '',
      lastMessageAt: c.lastMessageAt || c.createdAt,
      pinned: pinned.includes(String(c._id)),
    };
  });
  out.sort((a, b) => (a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : new Date(b.lastMessageAt) - new Date(a.lastMessageAt)));
  res.json({ chats: out });
});

/** POST /api/chats/direct { userId } – only with someone you share a group with */
const openDirect = asyncHandler(async (req, res) => {
  const { userId } = parseWith(z.object({ userId: objectId }), req.body);
  if (String(userId) === String(req.user._id)) throw badRequest('You cannot chat with yourself');
  if (!(await contactIds(req.user._id)).includes(String(userId))) throw notFound('User not found');
  const pair = [String(req.user._id), String(userId)].sort();
  const chat = await Chat.findOneAndUpdate(
    { type: 'direct', directKey: pair.join(':') },
    { $setOnInsert: { type: 'direct', directKey: pair.join(':'), members: pair } },
    { upsert: true, new: true }
  );
  res.status(201).json({ chat: { id: String(chat._id) } });
});

/** GET /api/chats/:id/messages?before=<iso> */
const listMessages = asyncHandler(async (req, res) => {
  const chat = await loadChat(req.params.id, req.user._id);
  const q = { chat: chat._id };
  if (req.query.before) q.createdAt = { $lt: new Date(String(req.query.before)) };
  const msgs = await Message.find(q).sort({ createdAt: -1 }).limit(50).populate('sender', 'name avatarPath status').lean();
  let title = '';
  if (chat.type === 'group') title = ((await Group.findById(chat.group, 'name').lean()) || {}).name;
  else title = User.toPublic(await User.findById(chat.members.find((m) => String(m) !== String(req.user._id))).lean())?.name;
  res.json({
    chat: { id: String(chat._id), type: chat.type, title, groupId: chat.group ? String(chat.group) : null },
    messages: msgs.reverse().map((m) => ({ id: String(m._id), text: m.text, sender: User.toPublic(m.sender), mine: String(m.sender._id) === String(req.user._id), createdAt: m.createdAt })),
  });
});

/** POST /api/chats/:id/messages { text } */
const sendMessage = asyncHandler(async (req, res) => {
  const chat = await loadChat(req.params.id, req.user._id);
  const { text } = parseWith(z.object({ text: z.string().trim().min(1, 'Type a message').max(1000) }), req.body);
  const msg = await Message.create({ chat: chat._id, sender: req.user._id, text });
  chat.lastMessageAt = msg.createdAt;
  chat.lastMessagePreview = `${req.user.name || 'Member'}: ${text}`.slice(0, 120);
  await chat.save();
  const payload = { id: String(msg._id), chatId: String(chat._id), text, sender: User.toPublic(req.user), createdAt: msg.createdAt };
  emitToChat(String(chat._id), 'chat:message', payload);

  const recipients = chat.type === 'group'
    ? (await GroupMember.find({ group: chat.group, status: 'active' }, 'user').lean()).map((m) => String(m.user))
    : chat.members.map(String);
  await notify(recipients, { type: 'chat_message', title: `New message from ${req.user.name || 'a member'}`, body: text.slice(0, 140), link: `/chats/${chat._id}` }, { exclude: req.user._id });
  res.status(201).json({ message: { ...payload, mine: true } });
});

/** PUT /api/chats/:id/pin { pinned } – stored per user */
const pinChat = asyncHandler(async (req, res) => {
  const chat = await loadChat(req.params.id, req.user._id);
  const { pinned } = parseWith(z.object({ pinned: z.boolean() }), req.body);
  const update = pinned ? { $addToSet: { pinnedChats: chat._id } } : { $pull: { pinnedChats: chat._id } };
  await UserPreference.findOneAndUpdate({ user: req.user._id }, update, { upsert: true });
  res.json({ pinned });
});

module.exports = { listChats, openDirect, listMessages, sendMessage, pinChat };
