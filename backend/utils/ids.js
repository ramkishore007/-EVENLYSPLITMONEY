const crypto = require('crypto');

// Crockford base32 (no I, L, O, U) – easy to read out over the phone
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Random human-friendly code, e.g. EVN-7K3P9QXA (40 bits of randomness) */
function randomCode(prefix = 'EVN', length = 8) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) out += ALPHABET[bytes[i] % 32];
  return `${prefix}-${out}`;
}

/** E.164 phone check (any country). Indian numbers are normalised separately by validators.normalizePhone */
const isE164 = (p) => /^\+[1-9]\d{7,14}$/.test(String(p || ''));

module.exports = { randomCode, isE164, ALPHABET };
