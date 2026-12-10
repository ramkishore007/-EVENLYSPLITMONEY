const mongoose = require('mongoose');
const env = require('../config/env');

let warned = false;

function isTxnUnsupported(err) {
  return (
    err &&
    (err.code === 20 ||
      err.codeName === 'IllegalOperation' ||
      /Transaction numbers are only allowed on a replica set member or mongos/i.test(err.message || ''))
  );
}

/**
 * Run `fn(session)` inside a MongoDB multi-document transaction.
 * Retries transient errors (handled by session.withTransaction).
 *
 * If the database is a standalone server (no replica set) the call fails, unless
 * ALLOW_STANDALONE_DB=true – a development-only fallback that runs `fn(null)` without a session.
 */
async function withTransaction(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (err) {
    if (isTxnUnsupported(err) && env.allowStandaloneDb && !env.isProd) {
      if (!warned) {
        // eslint-disable-next-line no-console
        console.warn('[db] Transactions unavailable (standalone MongoDB). Running without a transaction – development only.');
        warned = true;
      }
      return fn(null);
    }
    if (isTxnUnsupported(err)) {
      err.message = 'MongoDB transactions require a replica set. Start mongod with --replSet or use MongoDB Atlas (see README).';
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

module.exports = { withTransaction };
