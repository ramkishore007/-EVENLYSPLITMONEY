/* eslint-disable no-console */
/**
 * Create (or reset) an admin account.
 *
 *   npm run create-admin -- --email you@company.com --name "Your Name" --role superadmin
 *
 * The password is read from the ADMIN_PASSWORD environment variable or typed at the prompt
 * (hidden). It must be ≥ 12 characters with letters and numbers, and is stored as a bcrypt hash.
 */
const readline = require('readline');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const { Admin } = require('../models');
const { PASSWORD } = require('../controllers/adminController');

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : def;
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

async function main() {
  const email = String(arg('email', '')).toLowerCase();
  const name = arg('name', 'Administrator');
  const role = arg('role', 'superadmin');
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Pass --email you@company.com');
  if (!['superadmin', 'admin', 'support'].includes(role)) throw new Error('--role must be superadmin, admin or support');
  const password = process.env.ADMIN_PASSWORD || (await askHidden('Password (min 12 chars, letters + numbers): '));
  const check = PASSWORD.safeParse(password);
  if (!check.success) throw new Error(check.error.issues[0].message);

  await connectDB();
  const passwordHash = await bcrypt.hash(password, 12);
  const existing = await Admin.findOne({ email });
  if (existing) {
    Object.assign(existing, { name, role, passwordHash, status: 'active', failedLogins: 0, lockedUntil: undefined, passwordChangedAt: new Date() });
    existing.tokenVersion += 1;
    await existing.save();
    console.log(`Updated admin ${email} (${role}).`);
  } else {
    await Admin.create({ email, name, role, passwordHash, passwordChangedAt: new Date() });
    console.log(`Created admin ${email} (${role}).`);
  }
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error(`create-admin failed: ${e.message}`);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
