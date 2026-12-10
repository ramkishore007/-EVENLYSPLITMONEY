const multer = require('multer');
const env = require('../config/env');
const { badRequest } = require('../utils/http');

/**
 * Files are held in memory, then validated by magic bytes (services/fileStorage.sniff)
 * BEFORE anything is written to disk.
 */
const ALLOWED_MIME = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];

const memory = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadBytes, files: 5 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME.includes(file.mimetype)) return cb(badRequest('Only JPG, JPEG, PNG or PDF files are allowed', 'INVALID_FILE'));
    return cb(null, true);
  },
});

/** Parse `data` (JSON string) from multipart bodies into req.body */
function parseMultipartJson(req, res, next) {
  if (req.is('multipart/form-data') && typeof req.body.data === 'string') {
    try {
      req.body = { ...JSON.parse(req.body.data) };
    } catch (e) {
      return next(badRequest('Malformed form data'));
    }
  }
  return next();
}

module.exports = { memory, parseMultipartJson };
