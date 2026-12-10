const env = require('../config/env');
const { HttpError } = require('../utils/http');

/**
 * Evenly Smart receipt OCR. Provider is chosen with OCR_PROVIDER:
 *   tesseract → tesseract.js running locally in Node (optional dependency)
 *   google    → Google Cloud Vision `images:annotate` (TEXT_DETECTION) with an API key
 *   none      → disabled
 * The extracted values are ALWAYS returned for the user to review/correct – nothing is saved here.
 */

let tesseractWorker = null;

async function ocrTesseract(buffer) {
  let Tesseract;
  try {
    // eslint-disable-next-line global-require
    Tesseract = require('tesseract.js');
  } catch (e) {
    throw new HttpError(501, 'OCR engine not installed. Run `npm install tesseract.js` in backend/ or set OCR_PROVIDER.', 'OCR_NOT_CONFIGURED');
  }
  if (!tesseractWorker) {
    const opts = env.ocr.tesseractLangPath ? { langPath: env.ocr.tesseractLangPath } : {};
    tesseractWorker = await Tesseract.createWorker('eng', 1, opts);
  }
  const { data } = await tesseractWorker.recognize(buffer);
  return { text: data.text || '', confidence: Math.round(data.confidence || 0) };
}

async function ocrGoogle(buffer) {
  if (!env.ocr.googleVisionKey) throw new HttpError(501, 'Google Vision OCR needs GOOGLE_VISION_API_KEY', 'OCR_NOT_CONFIGURED');
  const res = await fetch(`https://vision.googleapis.com/v1/images:annotate?key=${env.ocr.googleVisionKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [{ image: { content: buffer.toString('base64') }, features: [{ type: 'TEXT_DETECTION' }] }] }),
  });
  if (!res.ok) throw new HttpError(502, `Google Vision error ${res.status}`, 'OCR_FAILED');
  const json = await res.json();
  const r = json.responses && json.responses[0];
  const text = (r && r.fullTextAnnotation && r.fullTextAnnotation.text) || '';
  return { text, confidence: text ? 90 : 0 };
}

const NUM = /(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/g;
const toNumber = (s) => Number(String(s).replace(/,/g, ''));

/** Heuristic parser for Indian restaurant / retail bills. Exported for unit tests. */
function parseReceiptText(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const skip = /(invoice|bill\s*no|receipt|gstin|gst|tax|date|time|tel|phone|mob|www|table|cashier|order)/i;
  const merchant = lines.find((l) => /[a-z]{3,}/i.test(l) && !skip.test(l) && !/\d{4,}/.test(l)) || '';

  const priorities = [/grand\s*total/i, /net\s*(amount|payable)/i, /amount\s*payable/i, /total\s*amount/i, /\btotal\b/i, /amount/i];
  let amount = null;
  for (const re of priorities) {
    const hits = lines.filter((l) => re.test(l) && !/sub\s*total/i.test(l));
    for (let i = hits.length - 1; i >= 0 && amount === null; i -= 1) {
      const nums = (hits[i].match(NUM) || []).map(toNumber).filter((n) => n > 0);
      if (nums.length) amount = nums[nums.length - 1];
    }
    if (amount !== null) break;
  }
  if (amount === null) {
    const decimals = (String(text).match(/\d[\d,]*\.\d{2}\b/g) || []).map(toNumber);
    if (decimals.length) amount = Math.max(...decimals);
  }

  let date = null;
  const dm = String(text).match(/\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})\b/);
  if (dm) {
    const d = Number(dm[1]);
    const m = Number(dm[2]);
    let y = Number(dm[3]);
    if (y < 100) y += 2000;
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  return {
    merchant: merchant.slice(0, 80),
    amount: amount !== null ? amount.toFixed(2) : '',
    date,
  };
}

async function scanReceipt(buffer, mime) {
  if (mime === 'application/pdf') throw new HttpError(400, 'Scan a photo (JPG/PNG) of the bill. PDFs can still be attached to the expense.', 'OCR_IMAGE_ONLY');
  const provider = env.ocr.provider;
  let result;
  if (provider === 'tesseract') result = await ocrTesseract(buffer);
  else if (provider === 'google') result = await ocrGoogle(buffer);
  else throw new HttpError(501, 'Receipt scanning is turned off on this server (OCR_PROVIDER=none).', 'OCR_NOT_CONFIGURED');
  return { provider, confidence: result.confidence, rawText: result.text.slice(0, 4000), ...parseReceiptText(result.text) };
}

module.exports = { scanReceipt, parseReceiptText };
