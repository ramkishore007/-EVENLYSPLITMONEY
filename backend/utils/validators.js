const { z } = require('zod');
const mongoose = require('mongoose');

const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id');

/** Indian mobile: accepts "98765 43210", "+91 98765-43210", "919876543210" → "+919876543210" */
function normalizePhone(raw) {
  if (!raw) return null;
  let d = String(raw).replace(/[^\d]/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (!/^[6-9]\d{9}$/.test(d)) return null;
  return `+91${d}`;
}

const phone = z.string().transform((v, ctx) => {
  const p = normalizePhone(v);
  if (!p) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a valid 10-digit Indian mobile number' });
    return z.NEVER;
  }
  return p;
});

const UPI_RE = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;
const upiId = z.string().trim().regex(UPI_RE, 'Enter a valid UPI ID, e.g. name@okicici');

/** Amount in rupees as string/number with ≤2 decimals and > 0 */
const rupees = z.union([z.string(), z.number()]).refine((v) => {
  const s = typeof v === 'number' ? String(v) : String(v).trim();
  return /^\d+(\.\d{1,2})?$/.test(s) && Number(s) > 0;
}, 'Enter an amount greater than 0 with at most 2 decimals');

const cleanText = (max) => z.string().trim().min(1).max(max).transform((s) => s.replace(/[<>]/g, ''));
const note = z.string({ required_error: 'Notes are required' }).trim()
  .min(2, 'Please add a short note (at least 2 characters)')
  .max(200, 'Notes can be at most 200 characters')
  .transform((s) => s.replace(/[<>]/g, ''));

module.exports = { z, objectId, phone, normalizePhone, upiId, UPI_RE, rupees, cleanText, note };
