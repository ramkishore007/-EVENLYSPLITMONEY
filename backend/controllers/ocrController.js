const env = require('../config/env');
const { asyncHandler, badRequest } = require('../utils/http');
const { sniff } = require('../services/fileStorage');
const { scanReceipt } = require('../services/ocrService');

/** GET /api/ocr/status */
const status = asyncHandler(async (req, res) => {
  let available = env.ocr.provider !== 'none';
  if (env.ocr.provider === 'tesseract') {
    try {
      require.resolve('tesseract.js');
    } catch (e) {
      available = false;
    }
  }
  if (env.ocr.provider === 'google' && !env.ocr.googleVisionKey) available = false;
  res.json({ provider: env.ocr.provider, available });
});

/** POST /api/ocr/scan (multipart: receipt) → extracted fields for the user to review */
const scan = asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest('Choose a photo of the bill');
  const kind = sniff(req.file.buffer, ['image/jpeg', 'image/png', 'application/pdf']);
  const result = await scanReceipt(req.file.buffer, kind.mime);
  res.json(result);
});

module.exports = { status, scan };
