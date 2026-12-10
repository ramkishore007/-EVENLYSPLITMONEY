/**
 * Split engine – pure functions, shared logic with the frontend (frontend/src/utils/splits.js).
 *
 * Every result reconciles EXACTLY with the total: amounts are integer paise and any
 * remainder paise are distributed by the largest-remainder method (ties → list order).
 */
const { parseScaled } = require('./money');

const SPLIT_MODES = ['equal', 'exact', 'percent', 'shares'];

class SplitError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'SplitError';
    this.details = details;
  }
}

/**
 * Allocate `total` (integer) proportionally to integer `weights` with exact reconciliation.
 * Uses BigInt so very large totals × weights never overflow.
 */
function allocateByWeights(total, weights) {
  const T = BigInt(total);
  const W = weights.map((w) => BigInt(w));
  const sumW = W.reduce((a, b) => a + b, 0n);
  if (sumW <= 0n) throw new SplitError('Weights must add up to more than zero');
  const floors = [];
  const rems = [];
  W.forEach((w, i) => {
    const raw = T * w;
    floors.push(raw / sumW);
    rems.push({ i, r: raw % sumW });
  });
  let leftover = T - floors.reduce((a, b) => a + b, 0n);
  rems.sort((a, b) => (b.r === a.r ? a.i - b.i : b.r > a.r ? 1 : -1));
  for (let k = 0; leftover > 0n; k += 1, leftover -= 1n) {
    floors[rems[k % rems.length].i] += 1n;
  }
  return floors.map((f) => Number(f));
}

/**
 * @param {number} totalPaise  integer > 0
 * @param {'equal'|'exact'|'percent'|'shares'} mode
 * @param {Array<{userId:string, value?:string|number}>} entries  participants (already filtered to included ones)
 *   - equal:   value ignored
 *   - exact:   value = rupees owed (max 2 decimals)
 *   - percent: value = percentage (max 2 decimals), must total 100
 *   - shares:  value = share weight > 0 (max 2 decimals)
 * @returns {Array<{userId:string, amountPaise:number, inputValue:number|null}>}
 */
function computeSplit(totalPaise, mode, entries) {
  if (!Number.isSafeInteger(totalPaise) || totalPaise <= 0) throw new SplitError('Total amount must be greater than zero');
  if (!SPLIT_MODES.includes(mode)) throw new SplitError(`Unknown split mode "${mode}"`);
  if (!Array.isArray(entries) || entries.length === 0) throw new SplitError('Select at least 1 member');
  const ids = entries.map((e) => String(e.userId));
  if (new Set(ids).size !== ids.length) throw new SplitError('A member appears more than once in the split');

  const parse = (v, label) => {
    try {
      return parseScaled(v, 2);
    } catch (e) {
      throw new SplitError(`${label}: ${e.message}`);
    }
  };

  if (mode === 'equal') {
    const amounts = allocateByWeights(totalPaise, entries.map(() => 1));
    return entries.map((e, i) => ({ userId: ids[i], amountPaise: amounts[i], inputValue: null }));
  }

  if (mode === 'exact') {
    const amounts = entries.map((e) => parse(e.value, 'Exact amount'));
    const sum = amounts.reduce((a, b) => a + b, 0);
    if (sum !== totalPaise) {
      throw new SplitError('Split amounts must match the total exactly', { diffPaise: totalPaise - sum });
    }
    return entries.map((e, i) => ({ userId: ids[i], amountPaise: amounts[i], inputValue: amounts[i] }));
  }

  if (mode === 'percent') {
    const bps = entries.map((e) => parse(e.value, 'Percentage')); // 2-dec percentages → basis points ×100
    const sum = bps.reduce((a, b) => a + b, 0);
    if (sum !== 10000) {
      throw new SplitError('Percentages must add up to exactly 100%', { diffBasisPoints: 10000 - sum });
    }
    const amounts = allocateByWeights(totalPaise, bps);
    return entries.map((e, i) => ({ userId: ids[i], amountPaise: amounts[i], inputValue: bps[i] / 100 }));
  }

  // shares
  const weights = entries.map((e) => parse(e.value, 'Shares'));
  if (weights.some((w) => w <= 0)) throw new SplitError('Each selected member needs more than 0 shares');
  const amounts = allocateByWeights(totalPaise, weights);
  return entries.map((e, i) => ({ userId: ids[i], amountPaise: amounts[i], inputValue: weights[i] / 100 }));
}

module.exports = { SPLIT_MODES, SplitError, allocateByWeights, computeSplit };
