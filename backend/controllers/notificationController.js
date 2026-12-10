const mongoose = require('mongoose');
const { Notification } = require('../models');
const { asyncHandler, notFound } = require('../utils/http');

/** GET /api/notifications?limit=50 */
const list = asyncHandler(async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
  const [items, unread] = await Promise.all([
    Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(limit).lean(),
    Notification.countDocuments({ user: req.user._id, readAt: null }),
  ]);
  res.json({
    unread,
    items: items.map((n) => ({ id: String(n._id), type: n.type, title: n.title, body: n.body, link: n.link, readAt: n.readAt, createdAt: n.createdAt })),
  });
});

/** POST /api/notifications/:id/read */
const markRead = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound();
  const r = await Notification.updateOne({ _id: req.params.id, user: req.user._id }, { $set: { readAt: new Date() } });
  if (!r.matchedCount) throw notFound('Notification not found');
  res.json({ ok: true });
});

/** POST /api/notifications/read-all */
const markAllRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ user: req.user._id, readAt: null }, { $set: { readAt: new Date() } });
  res.json({ ok: true });
});

module.exports = { list, markRead, markAllRead };
