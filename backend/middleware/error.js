const multer = require('multer');
const env = require('../config/env');
const { HttpError } = require('../utils/http');
const { SplitError } = require('../utils/splits');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status = 500;
  let body = { message: 'Something went wrong. Please try again.', code: 'SERVER_ERROR' };

  if (err instanceof HttpError) {
    status = err.status;
    body = { message: err.message, code: err.code, details: err.details };
  } else if (err instanceof SplitError) {
    status = 400;
    body = { message: err.message, code: 'SPLIT_INVALID', details: err.details };
  } else if (err instanceof multer.MulterError) {
    status = 400;
    body = { message: err.code === 'LIMIT_FILE_SIZE' ? `File is larger than ${Math.round(env.maxUploadBytes / 1048576)} MB` : err.message, code: err.code };
  } else if (err && err.name === 'CastError') {
    status = 400;
    body = { message: 'Invalid identifier', code: 'INVALID_ID' };
  } else if (err && err.name === 'ValidationError') {
    status = 400;
    const first = Object.values(err.errors || {})[0];
    body = { message: first ? first.message : 'Invalid data', code: 'VALIDATION_ERROR' };
  } else if (err && err.code === 11000) {
    status = 409;
    const key = Object.keys(err.keyPattern || {})[0];
    body = {
      message: key === 'utr' ? 'This UPI reference ID has already been used.' : key === 'phone' ? 'This mobile number is already registered.' : 'Duplicate record',
      code: 'DUPLICATE',
    };
  }

  if (status >= 500) {
    // eslint-disable-next-line no-console
    console.error(err);
    if (!env.isProd && err && err.message) body.debug = err.message;
  }
  res.status(status).json({ error: body });
}

function notFoundHandler(req, res) {
  res.status(404).json({ error: { message: `Route ${req.method} ${req.originalUrl} not found`, code: 'NOT_FOUND' } });
}

module.exports = { errorHandler, notFoundHandler };
