const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { Admin, AdminAuditLog } = require('../models');
const { unauthorized, forbidden } = require('../utils/http');
const { can } = require('../utils/permissions');

const AUDIENCE = 'evenly-admin';

function signAdminToken(admin) {
  return jwt.sign({ sub: String(admin._id), tv: admin.tokenVersion || 0, role: admin.role }, env.admin.jwtSecret, {
    expiresIn: `${env.admin.sessionHours}h`,
    audience: AUDIENCE,
  });
}

/** Requires an admin JWT (signed with ADMIN_JWT_SECRET – app-user tokens can never pass this check). */
async function requireAdmin(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw unauthorized('Admin sign-in required');
    let payload;
    try {
      payload = jwt.verify(token, env.admin.jwtSecret, { audience: AUDIENCE });
    } catch (e) {
      throw unauthorized('Your admin session has expired. Please sign in again.');
    }
    const admin = await Admin.findById(payload.sub);
    if (!admin || admin.status !== 'active' || (admin.tokenVersion || 0) !== (payload.tv || 0)) throw unauthorized('Your admin session has expired. Please sign in again.');
    req.admin = admin;
    next();
  } catch (err) {
    next(err);
  }
}

/** Route guard: `permit('users:suspend')` */
const permit = (...permissions) => (req, res, next) => {
  if (!req.admin || !permissions.every((p) => can(req.admin.role, p))) return next(forbidden('Your admin role does not allow this action'));
  return next();
};

/** Write an audit entry; never throws (auditing must not break the action's response). */
async function audit(req, action, { targetType = 'system', targetId, details } = {}) {
  try {
    await AdminAuditLog.create({
      admin: req.admin ? req.admin._id : undefined,
      adminEmail: req.admin ? req.admin.email : details && details.email,
      action,
      targetType,
      targetId: targetId ? String(targetId) : undefined,
      details,
      ip: req.ip,
    });
  } catch (e) {
    console.error('[audit] failed:', e.message); // eslint-disable-line no-console
  }
}

module.exports = { signAdminToken, requireAdmin, permit, audit, AUDIENCE };
