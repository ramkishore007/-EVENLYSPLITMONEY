const jwt = require('jsonwebtoken');
const env = require('../config/env');

let io = null;

/**
 * Attach Socket.IO to the HTTP server. Clients authenticate with the same JWT
 * (`auth: { token }`) and are placed in a private room `user:<id>`.
 * Chat rooms are joined via the `chat:join` event after a membership check.
 */
function initSocket(server) {
  // Lazy-require so tests / scripts don't need socket.io
  // eslint-disable-next-line global-require
  const { Server } = require('socket.io');
  // eslint-disable-next-line global-require
  const { User, Chat } = require('../models');
  // eslint-disable-next-line global-require
  const { canAccessChat } = require('./chatAccess');

  io = new Server(server, { cors: { origin: env.corsOrigins, credentials: true } });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      const payload = jwt.verify(token, env.jwtSecret);
      const user = await User.findById(payload.sub).lean();
      if (!user || ['deleted', 'suspended'].includes(user.status) || (user.tokenVersion || 0) !== (payload.tv || 0)) return next(new Error('unauthorized'));
      socket.userId = String(user._id);
      return next();
    } catch (e) {
      return next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.userId}`);

    socket.on('chat:join', async (chatId, ack) => {
      try {
        const chat = await Chat.findById(chatId).lean();
        if (!chat || !(await canAccessChat(chat, socket.userId))) throw new Error('forbidden');
        socket.join(`chat:${chatId}`);
        if (typeof ack === 'function') ack({ ok: true });
      } catch (e) {
        if (typeof ack === 'function') ack({ ok: false });
      }
    });
    socket.on('chat:leave', (chatId) => socket.leave(`chat:${chatId}`));
  });

  return io;
}

function emitToUser(userId, event, payload) {
  if (io) io.to(`user:${userId}`).emit(event, payload);
}

function emitToChat(chatId, event, payload) {
  if (io) io.to(`chat:${chatId}`).emit(event, payload);
}

module.exports = { initSocket, emitToUser, emitToChat };
