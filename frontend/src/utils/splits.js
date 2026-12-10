/**
 * Client copy of the backend split engine (backend/utils/splits.js) for live previews.
 * The backend recomputes and is the source of truth – this only drives the UI.
 */
import { parseScaled } from './money.js';

export const SPLIT_MODES = ['equal', 'exact', 'percent', 'shares'];

export function allocateByWeights(total, weights) {
  const T = BigInt(total);
  const W = weights.map((w) => BigInt(w));
  const sumW = W.reduce((a, b) => a + b, 0n);
  if (sumW <= 0n) throw new Error('Weights must add up to more than zero');
  const floors = [];
  const rems = [];
  W.forEach((w, i) => {
    floors.push((T * w) / sumW);
    rems.push({ i, r: (T * w) % sumW });
  });
  let left = T - floors.reduce((a, b) => a + b, 0n);
  rems.sort((a, b) => (b.r === a.r ? a.i - b.i : b.r > a.r ? 1 : -1));
  for (let k = 0; left > 0n; k += 1, left -= 1n) floors[rems[k % rems.length].i] += 1n;
  return floors.map(Number);
}

/** Default input values when switching mode (mirrors the prototype's behaviour). */
export function defaultValues(mode, totalPaise, count) {
  if (!count) return [];
  if (mode === 'percent') {
    const bp = allocateByWeights(10000, Array(count).fill(1));
    return bp.map((b) => (b / 100).toFixed(2));
  }
  if (mode === 'shares') return Array(count).fill('1');
  const amounts = allocateByWeights(Math.max(totalPaise || 0, 0), Array(count).fill(1));
  return amounts.map((a) => (a / 100).toFixed(2));
}

/**
 * Preview: per-member paise + validity message, never throws.
 * @returns {{amounts:number[], valid:boolean, message:string}}
 */
export function previewSplit(totalPaise, mode, values) {
  const n = values.length;
  if (!n) return { amounts: [], valid: false, message: 'Select at least 1 member' };
  if (!totalPaise || totalPaise <= 0) return { amounts: values.map(() => 0), valid: false, message: 'Enter the total amount' };
  try {
    if (mode === 'equal') {
      return { amounts: allocateByWeights(totalPaise, values.map(() => 1)), valid: true, message: '₹0.00 left to assign' };
    }
    const scaled = values.map((v) => {
      try {
        return parseScaled(v === '' ? '0' : v, 2);
      } catch (e) {
        return NaN;
      }
    });
    if (scaled.some((x) => Number.isNaN(x))) return { amounts: values.map(() => 0), valid: false, message: 'Use numbers with up to 2 decimals' };
    const sum = scaled.reduce((a, b) => a + b, 0);
    if (mode === 'exact') {
      const diff = totalPaise - sum;
      const fmt = (p) => `₹${(Math.abs(p) / 100).toFixed(2)}`;
      return { amounts: scaled, valid: diff === 0, message: diff === 0 ? '₹0.00 left to assign' : diff > 0 ? `${fmt(diff)} left to assign` : `${fmt(diff)} over` };
    }
    if (mode === 'percent') {
      const diff = 10000 - sum;
      const amounts = sum > 0 ? allocateByWeights(totalPaise, scaled) : scaled.map(() => 0);
      return {
        amounts: diff === 0 ? amounts : scaled.map((bp) => Math.floor((totalPaise * bp) / 10000)),
        valid: diff === 0,
        message: diff === 0 ? '100% assigned' : diff > 0 ? `${(diff / 100).toFixed(2)}% left` : `${(-diff / 100).toFixed(2)}% over`,
      };
    }
    // shares
    if (scaled.some((w) => w <= 0)) return { amounts: scaled.map(() => 0), valid: false, message: 'Each member needs more than 0 shares' };
    const amounts = allocateByWeights(totalPaise, scaled);
    return { amounts, valid: true, message: `${(sum / 100).toString()} shares total` };
  } catch (e) {
    return { amounts: values.map(() => 0), valid: false, message: e.message };
  }
}
