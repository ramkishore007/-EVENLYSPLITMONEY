const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User } = require('../models');
const { unauthorized, HttpError } = require('../utils/http');

function signToken(user) {
  return jwt.sign({ sub: String(user._id), tv: user.tokenVersion || 0 }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

/** Requires `Authorization: Bearer <jwt>`; loads req.user (a Mongoose document). */
async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw unauthorized('Please sign in');
    let payload;
    try {
      payload = jwt.verify(token, env.jwtSecret);
    } catch (e) {
      throw unauthorized('Your session has expired. Please sign in again.');
    }
    const user = await User.findById(payload.sub);
    if (!user || user.status === 'deleted' || (user.tokenVersion || 0) !== (payload.tv || 0)) {
      throw unauthorized('Your session has expired. Please sign in again.');
    }
    if (user.status === 'suspended') throw new HttpError(403, 'Your account has been suspended. Contact support@evenly.in.', 'ACCOUNT_SUSPENDED');
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { signToken, requireAuth };
