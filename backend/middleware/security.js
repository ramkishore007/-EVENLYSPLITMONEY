const rateLimit = require('express-rate-limit');

/** Strip MongoDB operator keys ($gt, $where, a.b) from user input to block NoSQL injection. */
function sanitize(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 10) return obj;
  Object.keys(obj).forEach((k) => {
    if (k.startsWith('$') || k.includes('.')) delete obj[k];
    else sanitize(obj[k], depth + 1);
  });
  return obj;
}

function mongoSanitize(req, res, next) {
  sanitize(req.body);
  sanitize(req.params);
  // req.query is a getter in Express 5 but a plain object in Express 4
  sanitize(req.query);
  next();
}

const json = (message) => ({ error: { message, code: 'RATE_LIMITED' } });

const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: 'draft-7', legacyHeaders: false, message: json('Too many requests. Please slow down.') });
const otpRequestLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false, message: json('Too many OTP requests. Try again in a few minutes.') });
const authLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false, message: json('Too many sign-in attempts. Try again in a few minutes.') });

const lookupLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, message: json('Too many contact lookups. Try again later.') });
const adminLoginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, message: json('Too many sign-in attempts. Try again in 15 minutes.') });

module.exports = { mongoSanitize, apiLimiter, otpRequestLimiter, authLimiter, lookupLimiter, adminLoginLimiter };
