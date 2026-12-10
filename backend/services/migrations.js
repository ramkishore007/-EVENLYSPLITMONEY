const { User } = require('../models');
const { randomCode } = require('../utils/ids');

/** Idempotent start-up migrations. Safe to run on every boot. */
async function runMigrations() {
  // 1. Every user has a unique userCode (users created before userCodes existed)
  const missing = await User.find({ userCode: { $exists: false } }, '_id').lean();
  for (const u of missing) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await User.updateOne({ _id: u._id, userCode: { $exists: false } }, { $set: { userCode: randomCode('EVN') } });
        break;
      } catch (e) {
        if (e.code !== 11000) throw e; // retry only on the (very unlikely) duplicate code
      }
    }
  }
  if (missing.length) console.log(`[migrate] assigned userCode to ${missing.length} user(s)`); // eslint-disable-line no-console
}

module.exports = { runMigrations };
