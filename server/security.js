/**
 * Protection for running the app on the public internet.
 *  - securityHeaders: basic browser hardening headers (+ CSP for the built app).
 *  - ipLimit: sliding-window request limit per client IP (in memory).
 *  - pinGuard: blocks an IP after repeated wrong teacher PINs.
 *  - strongPin: on a public host, the teacher area is disabled until a strong PIN is set.
 */
import { config } from './config.js';
import { AppError } from './errors.js';

export function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
    + "connect-src 'self'; font-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  next();
}

/**
 * CORS for a frontend hosted elsewhere (e.g. GitHub Pages calling the Render server).
 * Only origins listed in CORS_ORIGINS (comma-separated) are allowed; none by default.
 */
export function cors(req, res, next) {
  const origin = req.get('origin');
  if (origin && config.corsOrigins.includes(origin.replace(/\/+$/, ''))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-teacher-pin');
    res.setHeader('Access-Control-Max-Age', '600');
    if (req.method === 'OPTIONS') return res.status(204).end();
  }
  next();
}

const buckets = new Map();
function hit(key, max, windowMs) {
  const t = Date.now();
  const list = (buckets.get(key) || []).filter((x) => t - x < windowMs);
  if (list.length >= max) {
    buckets.set(key, list);
    return Math.ceil((windowMs - (t - list[0])) / 1000);
  }
  list.push(t);
  buckets.set(key, list);
  return 0;
}
// keep memory bounded
setInterval(() => { const t = Date.now(); for (const [k, v] of buckets) if (!v.length || t - v.at(-1) > 3_600_000) buckets.delete(k); }, 600_000).unref();

/**
 * Limit requests per IP: e.g. ipLimit('ai', 60, 60_000).
 * Only active on a public host (or with FORCE_IP_LIMITS=1): on localhost a whole
 * class may share one machine and there is no outside traffic.
 */
export const ipLimit = (name, max, windowMs, message = 'Too many requests from this device. Please wait a little and try again.') => (req, _res, next) => {
  if (!isPublic() && !process.env.FORCE_IP_LIMITS) return next();
  const wait = hit(`${name}:${req.ip}`, max, windowMs);
  if (wait) return next(new AppError(429, message, { retryAfter: wait }));
  next();
};

/** Count wrong PINs per IP; after 10 in 15 minutes, block that IP from the teacher area. */
export function pinFailed(req) { hit(`pinfail:${req.ip}`, Infinity, 15 * 60_000); }
export function pinBlocked(req) {
  const t = Date.now();
  const list = (buckets.get(`pinfail:${req.ip}`) || []).filter((x) => t - x < 15 * 60_000);
  return list.length >= 10;
}

/** A public deployment needs a strong teacher PIN (8+ characters, not the default). */
export const isPublic = () => config.host !== '127.0.0.1' && config.host !== 'localhost';
export const pinIsWeak = () => config.teacherPin === 'change-me' || config.teacherPin.length < 8;
