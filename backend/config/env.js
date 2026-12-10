const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const bool = (v, d = false) => (v === undefined || v === '' ? d : String(v).toLowerCase() === 'true');
const int = (v, d) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
};

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: int(process.env.PORT, 5000),
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
  appUrl: process.env.APP_URL || 'http://localhost:5173',

  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/evenly',
  allowStandaloneDb: bool(process.env.ALLOW_STANDALONE_DB, false),

  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

  otp: {
    provider: process.env.OTP_PROVIDER || 'dev',
    devEcho: bool(process.env.OTP_DEV_ECHO, true),
    length: Math.min(Math.max(int(process.env.OTP_LENGTH, 4), 4), 8),
    ttlSeconds: int(process.env.OTP_TTL_SECONDS, 300),
    resendSeconds: int(process.env.OTP_RESEND_SECONDS, 30),
    maxAttempts: int(process.env.OTP_MAX_ATTEMPTS, 5),
  },
  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID || '',
    authToken: process.env.TWILIO_AUTH_TOKEN || '',
    from: process.env.TWILIO_FROM_NUMBER || '',
  },
  msg91: {
    authKey: process.env.MSG91_AUTH_KEY || '',
    templateId: process.env.MSG91_TEMPLATE_ID || '',
  },
  // How users prove they own their phone number:
  //   firebase → Firebase Phone Authentication (Google sends the SMS; the app sends us a Firebase ID token)
  //   server   → this API sends the OTP itself through OTP_PROVIDER (msg91 / twilio / dev)
  phoneAuth: process.env.PHONE_AUTH === 'firebase' ? 'firebase' : 'server',
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || '',

  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
    // Route: transfer each collected payment straight to the receiver's Razorpay linked account
    routeEnabled: bool(process.env.RAZORPAY_ROUTE_ENABLED, false),
  },

  admin: {
    jwtSecret: process.env.ADMIN_JWT_SECRET || '',
    sessionHours: int(process.env.ADMIN_SESSION_HOURS, 8),
    maxFailedLogins: int(process.env.ADMIN_MAX_FAILED_LOGINS, 5),
    lockMinutes: int(process.env.ADMIN_LOCK_MINUTES, 15),
  },

  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  appleClientId: process.env.APPLE_CLIENT_ID || '',

  uploadDir: path.resolve(__dirname, '..', process.env.UPLOAD_DIR || 'uploads'),
  maxUploadBytes: int(process.env.MAX_UPLOAD_MB, 5) * 1024 * 1024,

  ocr: {
    provider: process.env.OCR_PROVIDER || 'tesseract',
    tesseractLangPath: process.env.TESSERACT_LANG_PATH || '',
    googleVisionKey: process.env.GOOGLE_VISION_API_KEY || '',
  },

  rewards: {
    thresholdPaise: int(process.env.REWARD_THRESHOLD_RUPEES, 1000) * 100,
    coins: int(process.env.REWARD_COINS, 2),
  },

  reminderIntervalMs: int(process.env.REMINDER_JOB_INTERVAL_SECONDS, 60) * 1000,
};

if (!env.jwtSecret) {
  if (env.isProd) {
    throw new Error('JWT_SECRET must be set in production');
  }
  env.jwtSecret = 'dev-only-insecure-secret-change-me';
  // eslint-disable-next-line no-console
  console.warn('[env] JWT_SECRET not set – using an insecure development secret.');
}

if (!env.admin.jwtSecret) {
  if (env.isProd) throw new Error('ADMIN_JWT_SECRET must be set in production');
  env.admin.jwtSecret = `${env.jwtSecret}-admin`;
}
if (env.admin.jwtSecret === env.jwtSecret) throw new Error('ADMIN_JWT_SECRET must differ from JWT_SECRET');
if (env.isProd && (env.jwtSecret.length < 32 || env.admin.jwtSecret.length < 32 || /change-me/.test(env.jwtSecret + env.admin.jwtSecret))) {
  throw new Error('JWT_SECRET and ADMIN_JWT_SECRET must be long random strings (32+ characters) in production');
}

// Production must never run with dummy logins or dummy payments
if (env.isProd) {
  env.otp.devEcho = false;
  if (env.phoneAuth === 'server' && env.otp.provider === 'dev') {
    throw new Error('Production needs real OTP delivery: set PHONE_AUTH=firebase (with FIREBASE_PROJECT_ID) or OTP_PROVIDER=msg91/twilio');
  }
}
if (env.phoneAuth === 'firebase' && !env.firebaseProjectId) throw new Error('PHONE_AUTH=firebase requires FIREBASE_PROJECT_ID');
if (env.razorpay.keyId && !env.razorpay.keySecret) throw new Error('RAZORPAY_KEY_SECRET is required when RAZORPAY_KEY_ID is set');
env.razorpay.enabled = !!(env.razorpay.keyId && env.razorpay.keySecret);

module.exports = env;
