const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { User, OtpCode, UserPreference } = require('../models');
const { signToken } = require('../middleware/auth');
const { sendOtpSms } = require('../services/smsService');
const { asyncHandler, parseWith, badRequest, unauthorized, HttpError } = require('../utils/http');
const { z, phone, normalizePhone } = require('../utils/validators');
const { isE164 } = require('../utils/ids');

function generateOtp() {
  const len = env.otp.length;
  return String(crypto.randomInt(0, 10 ** len)).padStart(len, '0');
}

const PLATFORMS = ['web', 'android', 'ios'];

/** Record a successful sign-in; the first one also stores the registration details. */
function recordLogin(user, req, method) {
  const platform = PLATFORMS.includes(req.get('x-client-platform')) ? req.get('x-client-platform') : 'unknown';
  if (!user.registration || !user.registration.at) {
    user.registration = { method, platform, ip: req.ip, userAgent: String(req.get('user-agent') || '').slice(0, 300), at: new Date() };
  }
  user.lastLoginAt = new Date();
  user.lastLoginPlatform = platform;
  user.loginCount = (user.loginCount || 0) + 1;
}

function assertCanSignIn(user) {
  if (user.status === 'suspended') throw new HttpError(403, 'Your account has been suspended. Contact support@evenly.in.', 'ACCOUNT_SUSPENDED');
  if (user.status === 'deleted') throw unauthorized('This account was deleted');
}

/** Find or create the user who owns a verified phone number */
async function userForVerifiedPhone(phoneE164, extra = {}) {
  let user = await User.findOne({ $or: [{ phone: phoneE164 }, ...(extra.firebaseUid ? [{ firebaseUid: extra.firebaseUid }] : [])] });
  let isNewUser = false;
  if (!user) {
    user = new User({ phone: phoneE164, status: 'active', ...extra });
    isNewUser = true;
  } else {
    assertCanSignIn(user);
    if (user.status === 'invited') { user.status = 'active'; isNewUser = true; }
    if (extra.firebaseUid && !user.firebaseUid) user.firebaseUid = extra.firebaseUid;
  }
  if (!user.name) isNewUser = true;
  return { user, isNewUser };
}

async function sessionPayload(user, isNewUser) {
  const prefs = await UserPreference.forUser(user._id);
  return {
    token: signToken(user),
    user: user.toSelf(),
    preferences: { theme: prefs.theme, language: prefs.language },
    isNewUser,
  };
}

/** GET /api/auth/providers – which sign-in methods this server supports */
const providers = asyncHandler(async (req, res) => {
  res.json({
    phoneAuth: env.phoneAuth, // 'firebase' | 'server'
    otp: { mode: env.phoneAuth === 'firebase' ? 'firebase' : env.otp.provider, length: env.phoneAuth === 'firebase' ? 6 : env.otp.length, resendSeconds: env.otp.resendSeconds },
    razorpay: env.razorpay.enabled ? { keyId: env.razorpay.keyId } : null,
    google: env.googleClientId ? { clientId: env.googleClientId } : null,
    apple: env.appleClientId ? { clientId: env.appleClientId } : null,
  });
});

/** POST /api/auth/otp/request { phone } */
const serverOtpOnly = () => {
  if (env.phoneAuth === 'firebase') throw badRequest('This server uses Firebase phone sign-in. Update the app.', 'USE_FIREBASE');
};

const requestOtp = asyncHandler(async (req, res) => {
  serverOtpOnly();
  const { phone: p } = parseWith(z.object({ phone }), req.body);
  const existing = await OtpCode.findOne({ phone: p });
  const now = Date.now();
  if (existing && now - existing.lastSentAt.getTime() < env.otp.resendSeconds * 1000) {
    const wait = Math.ceil((env.otp.resendSeconds * 1000 - (now - existing.lastSentAt.getTime())) / 1000);
    throw new HttpError(429, `Please wait ${wait}s before requesting a new OTP`, 'OTP_COOLDOWN', { retryAfter: wait });
  }
  const code = generateOtp();
  const codeHash = await bcrypt.hash(code, 10);
  await OtpCode.findOneAndUpdate(
    { phone: p },
    { phone: p, codeHash, attempts: 0, lastSentAt: new Date(now), expiresAt: new Date(now + env.otp.ttlSeconds * 1000) },
    { upsert: true }
  );
  try {
    await sendOtpSms(p, code);
  } catch (e) {
    await OtpCode.deleteOne({ phone: p });
    throw new HttpError(502, 'Could not send the OTP SMS. Please try again.', 'SMS_FAILED');
  }
  const body = { message: 'OTP sent', phone: p, resendIn: env.otp.resendSeconds, length: env.otp.length };
  if (env.otp.provider === 'dev' && env.otp.devEcho && !env.isProd) body.devOtp = code;
  res.json(body);
});

/** POST /api/auth/otp/verify { phone, otp } */
const verifyOtp = asyncHandler(async (req, res) => {
  serverOtpOnly();
  const { phone: p, otp } = parseWith(
    z.object({ phone, otp: z.string().regex(/^\d{4,8}$/, 'Enter the OTP digits') }),
    req.body
  );
  const rec = await OtpCode.findOne({ phone: p });
  if (!rec || rec.expiresAt.getTime() < Date.now()) throw badRequest('This OTP has expired. Request a new code.', 'OTP_EXPIRED');
  if (rec.attempts >= env.otp.maxAttempts) {
    await OtpCode.deleteOne({ _id: rec._id });
    throw new HttpError(429, 'Too many wrong attempts. Request a new code.', 'OTP_LOCKED');
  }
  const ok = await bcrypt.compare(otp, rec.codeHash);
  if (!ok) {
    await OtpCode.updateOne({ _id: rec._id }, { $inc: { attempts: 1 } });
    throw badRequest('Wrong OTP. Check the code or request a new one.', 'OTP_INVALID');
  }
  await OtpCode.deleteOne({ _id: rec._id });

  const { user, isNewUser } = await userForVerifiedPhone(p);
  recordLogin(user, req, 'server_otp');
  await user.save();
  res.json(await sessionPayload(user, isNewUser));
});

let firebaseJwks = null;
/**
 * POST /api/auth/firebase { idToken }
 * The app signs in with Firebase Phone Auth (Google sends and checks the SMS code), then sends us the
 * Firebase ID token. We verify its signature against Google's public keys, issuer, audience and expiry,
 * and only then trust the phone number inside it.
 */
const firebaseLogin = asyncHandler(async (req, res) => {
  if (env.phoneAuth !== 'firebase') throw new HttpError(501, 'Firebase sign-in is not enabled on this server', 'NOT_CONFIGURED');
  const { idToken } = parseWith(z.object({ idToken: z.string().min(100) }), req.body);
  const { createRemoteJWKSet, jwtVerify } = await import('jose');
  if (!firebaseJwks) firebaseJwks = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, firebaseJwks, {
      issuer: `https://securetoken.google.com/${env.firebaseProjectId}`,
      audience: env.firebaseProjectId,
      algorithms: ['RS256'],
    }));
  } catch (e) {
    throw unauthorized('Phone verification failed. Please try again.');
  }
  const phoneNumber = payload.phone_number;
  if (!phoneNumber || !payload.sub || (payload.firebase && payload.firebase.sign_in_provider !== 'phone')) {
    throw unauthorized('Please sign in with your phone number.');
  }
  const p = normalizePhone(phoneNumber) || (isE164(phoneNumber) ? phoneNumber : null);
  if (!p) throw badRequest('Unsupported phone number');
  const { user, isNewUser } = await userForVerifiedPhone(p, { firebaseUid: payload.sub });
  recordLogin(user, req, 'firebase_phone');
  await user.save();
  res.json(await sessionPayload(user, isNewUser));
});

/** POST /api/auth/google { credential } – Google Identity Services ID token */
const google = asyncHandler(async (req, res) => {
  if (!env.googleClientId) throw new HttpError(501, 'Google sign-in is not configured', 'NOT_CONFIGURED');
  const { credential } = parseWith(z.object({ credential: z.string().min(20) }), req.body);
  const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
  if (!r.ok) throw unauthorized('Google sign-in failed');
  const info = await r.json();
  if (info.aud !== env.googleClientId || !['accounts.google.com', 'https://accounts.google.com'].includes(info.iss)) throw unauthorized('Google sign-in failed');
  if (info.email_verified !== 'true' && info.email_verified !== true) throw unauthorized('Google email is not verified');

  let user = await User.findOne({ $or: [{ googleId: info.sub }, { email: info.email }] });
  let isNewUser = false;
  if (!user) {
    user = await User.create({ googleId: info.sub, email: info.email, name: info.name || '', status: 'active' });
    isNewUser = true;
  } else if (!user.googleId) user.googleId = info.sub;
  assertCanSignIn(user);
  recordLogin(user, req, 'google');
  await user.save();
  res.json(await sessionPayload(user, isNewUser || !user.name));
});

/** POST /api/auth/apple { idToken, name? } – Sign in with Apple JS identity token */
const apple = asyncHandler(async (req, res) => {
  if (!env.appleClientId) throw new HttpError(501, 'Apple sign-in is not configured', 'NOT_CONFIGURED');
  const { idToken, name } = parseWith(z.object({ idToken: z.string().min(20), name: z.string().max(60).optional() }), req.body);
  // eslint-disable-next-line global-require
  const { createRemoteJWKSet, jwtVerify } = await import('jose');
  const JWKS = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));
  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, JWKS, { issuer: 'https://appleid.apple.com', audience: env.appleClientId }));
  } catch (e) {
    throw unauthorized('Apple sign-in failed');
  }
  let user = await User.findOne({ $or: [{ appleId: payload.sub }, ...(payload.email ? [{ email: payload.email }] : [])] });
  let isNewUser = false;
  if (!user) {
    user = await User.create({ appleId: payload.sub, email: payload.email, name: name || '', status: 'active' });
    isNewUser = true;
  } else if (!user.appleId) user.appleId = payload.sub;
  assertCanSignIn(user);
  recordLogin(user, req, 'apple');
  await user.save();
  res.json(await sessionPayload(user, isNewUser || !user.name));
});

/** GET /api/auth/me */
const me = asyncHandler(async (req, res) => {
  const prefs = await UserPreference.forUser(req.user._id);
  res.json({ user: req.user.toSelf(), preferences: { theme: prefs.theme, language: prefs.language } });
});

module.exports = { providers, requestOtp, verifyOtp, firebaseLogin, google, apple, me };
