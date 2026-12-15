/**
 * AppError carries an HTTP status and a student-friendly message.
 * Route handlers throw it; the error middleware turns it into JSON.
 */
export class AppError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/** Wrap async route handlers so thrown errors reach Express. */
export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Express error middleware: never leak stack traces to the browser. */
export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.message, ...err.extra });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: req.path === '/api/extract' ? 'That file is too large (maximum 15 MB).' : 'That text is too long. Please use a shorter passage.' });
  }
  console.error('[server error]', err);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
}

/** Small validation helpers used by routes. */
export function requireString(value, name, { min = 1, max = 5000 } = {}) {
  if (typeof value !== 'string' || value.trim().length < min) {
    throw new AppError(400, `Please provide ${name}.`);
  }
  if (value.length > max) throw new AppError(400, `${name} is too long (max ${max} characters).`);
  return value.trim();
}

export function requireInt(value, name, min, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new AppError(400, `${name} must be a whole number from ${min} to ${max}.`);
  }
  return n;
}
