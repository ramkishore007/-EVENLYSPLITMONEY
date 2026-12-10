class HttpError extends Error {
  constructor(status, message, code, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const badRequest = (msg, code, details) => new HttpError(400, msg, code || 'BAD_REQUEST', details);
const unauthorized = (msg = 'Please sign in again') => new HttpError(401, msg, 'UNAUTHORIZED');
const forbidden = (msg = 'You do not have permission to do this') => new HttpError(403, msg, 'FORBIDDEN');
const notFound = (msg = 'Not found') => new HttpError(404, msg, 'NOT_FOUND');
const conflict = (msg, code = 'CONFLICT', details) => new HttpError(409, msg, code, details);

/** Wrap async route handlers so rejections reach the error middleware. */
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Validate `data` with a zod schema, throwing a 400 HttpError with field messages. */
function parseWith(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) {
    const fields = r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    throw badRequest(fields[0] ? `${fields[0].path ? `${fields[0].path}: ` : ''}${fields[0].message}` : 'Invalid input', 'VALIDATION_ERROR', fields);
  }
  return r.data;
}

module.exports = { HttpError, badRequest, unauthorized, forbidden, notFound, conflict, asyncHandler, parseWith };
