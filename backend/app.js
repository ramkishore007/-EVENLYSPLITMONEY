const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const env = require('./config/env');
const { mongoSanitize, apiLimiter } = require('./middleware/security');
const { errorHandler, notFoundHandler } = require('./middleware/error');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // CSP matters when this server also serves the web app (see below). It allows exactly the third
  // parties the app uses: Razorpay Checkout, Firebase Phone Auth (reCAPTCHA), Google/Apple sign-in, Google Fonts.
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, // Google / Apple / Razorpay popups
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://checkout.razorpay.com', 'https://www.google.com', 'https://www.gstatic.com', 'https://apis.google.com', 'https://accounts.google.com', 'https://appleid.cdn-apple.com'],
        frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com', 'https://www.google.com', 'https://recaptcha.google.com', 'https://*.firebaseapp.com', 'https://accounts.google.com', 'https://appleid.apple.com'],
        connectSrc: ["'self'", 'wss:', 'https://*.googleapis.com', 'https://*.razorpay.com', 'https://accounts.google.com', 'https://www.google.com', ...env.corsOrigins.filter((o) => o.startsWith('https://'))],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://accounts.google.com'],
        fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
        workerSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'", 'https://api.razorpay.com'],
      },
    },
  }));
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || env.corsOrigins.includes(origin)) return cb(null, true);
        return cb(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
    })
  );
  // Razorpay webhooks need the exact raw body to verify the signature, so this route comes before express.json
  app.post('/api/webhooks/razorpay', express.raw({ type: 'application/json', limit: '1mb' }), require('./controllers/razorpayController').webhook);
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(mongoSanitize);
  if (!env.isProd) app.use(morgan('dev'));

  // Public files: ONLY profile photos and group photos/covers (random names). Receipts are never served statically –
  // they go through GET /api/expenses/:id/attachments/:attId with a privacy check.
  fs.mkdirSync(path.join(env.uploadDir, 'avatars'), { recursive: true });
  fs.mkdirSync(path.join(env.uploadDir, 'receipts'), { recursive: true });
  fs.mkdirSync(path.join(env.uploadDir, 'groups'), { recursive: true });
  app.use('/uploads/avatars', express.static(path.join(env.uploadDir, 'avatars'), { maxAge: '7d', index: false, dotfiles: 'deny' }));
  app.use('/uploads/groups', express.static(path.join(env.uploadDir, 'groups'), { maxAge: '7d', index: false, dotfiles: 'deny' }));

  app.use('/api', apiLimiter, require('./routes'));

  // Optional: serve the built web app from the same origin in production.
  // FRONTEND_DIST overrides; otherwise app/dist (TypeScript app), then frontend/dist (legacy JS app).
  const dist = [process.env.FRONTEND_DIST, path.join(__dirname, '..', 'app', 'dist'), path.join(__dirname, '..', 'frontend', 'dist')]
    .filter(Boolean).map((d) => path.resolve(d)).find((d) => fs.existsSync(path.join(d, 'index.html')));
  if (env.isProd && dist) {
    app.use(express.static(dist, { index: false }));
    app.get(/^\/(?!api|uploads|socket\.io).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
