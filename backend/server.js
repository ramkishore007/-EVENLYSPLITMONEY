const http = require('http');
const env = require('./config/env');
const { connectDB } = require('./config/db');
const { createApp } = require('./app');
const { initSocket } = require('./services/socket');
const { startReminderJob } = require('./services/reminderService');
const { runMigrations } = require('./services/migrations');

async function main() {
  await connectDB();
  await runMigrations();
  const app = createApp();
  const server = http.createServer(app);
  initSocket(server);
  startReminderJob();
  server.listen(env.port, () => {
    // eslint-disable-next-line no-console
    console.log(`[api] EVENLY API listening on http://localhost:${env.port} (${env.nodeEnv}) · OTP=${env.otp.provider} · OCR=${env.ocr.provider}`);
  });

  const shutdown = (sig) => {
    // eslint-disable-next-line no-console
    console.log(`[api] ${sig} received, shutting down`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 8000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  // eslint-disable-next-line no-console
console.error('[api] failed to start:', err.stack);
  process.exit(1);
});
