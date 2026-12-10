/**
 * Money helpers. All amounts are stored and computed as integer PAISE
 * (1 rupee = 100 paise) so there is never floating-point drift.
 */

const DECIMAL_RE = /^\d+(\.\d{1,2})?$/;

/**
 * Parse a non-negative decimal with up to `scale` fractional digits into a scaled integer.
 * parseScaled('12.5', 2) === 1250. Throws on invalid input.
 */
function parseScaled(value, scale = 2) {
  if (value === null || value === undefined || value === '') throw new Error('Value is required');
  let s;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) throw new Error('Invalid number');
    s = value.toFixed(scale);
  } else {
    s = String(value).trim().replace(/,/g, '');
  }
  const re = new RegExp(`^\\d+(\\.\\d{1,${scale}})?$`);
  if (!re.test(s)) throw new Error(`Invalid amount "${value}" (max ${scale} decimals)`);
  const [intPart, frac = ''] = s.split('.');
  const scaled = Number(intPart) * 10 ** scale + Number((frac + '0'.repeat(scale)).slice(0, scale) || 0);
  if (!Number.isSafeInteger(scaled)) throw new Error('Amount too large');
  return scaled;
}

/** Rupees (string or number) → integer paise */
function toPaise(rupees) {
  return parseScaled(rupees, 2);
}

/** Integer paise → "1600.00" */
function paiseToRupeeString(paise) {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Integer paise → "₹1,600.00" (Indian digit grouping) */
function formatINR(paise, { decimals = true } = {}) {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const grouped = rupees.toLocaleString('en-IN');
  return `${sign}₹${grouped}${decimals ? `.${String(abs % 100).padStart(2, '0')}` : ''}`;
}

module.exports = { DECIMAL_RE, parseScaled, toPaise, paiseToRupeeString, formatINR };
