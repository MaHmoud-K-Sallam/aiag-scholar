/** Protection used when the app is hosted publicly. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.FORCE_IP_LIMITS = '1';
process.env.CORS_ORIGINS = 'https://mahmoud-k-sallam.github.io/';
const { ipLimit, pinBlocked, pinFailed, securityHeaders, cors } = await import('../server/security.js');

test('CORS: only listed origins are allowed; preflight answered', () => {
  const mk = (origin, method = 'GET') => {
    const h = {}; let status = null; let nexted = false;
    const req = { method, get: (k) => (k === 'origin' ? origin : undefined) };
    const res = { setHeader: (k, v) => { h[k] = v; }, status: (s) => { status = s; return { end: () => {} }; } };
    cors(req, res, () => { nexted = true; });
    return { h, status, nexted };
  };
  const ok = mk('https://mahmoud-k-sallam.github.io');
  assert.equal(ok.h['Access-Control-Allow-Origin'], 'https://mahmoud-k-sallam.github.io');
  assert.match(ok.h['Access-Control-Allow-Headers'], /x-teacher-pin/);
  const pre = mk('https://mahmoud-k-sallam.github.io', 'OPTIONS');
  assert.equal(pre.status, 204);
  assert.equal(pre.nexted, false);
  const evil = mk('https://evil.example');
  assert.equal(evil.h['Access-Control-Allow-Origin'], undefined);
  assert.equal(evil.nexted, true);
});

const run = (mw, req) => new Promise((resolve) => mw(req, {}, (err) => resolve(err)));

test('ipLimit blocks an IP after the limit, other IPs unaffected', async () => {
  const mw = ipLimit('t', 3, 60_000);
  for (let i = 0; i < 3; i++) assert.equal(await run(mw, { ip: '1.1.1.1' }), undefined);
  const err = await run(mw, { ip: '1.1.1.1' });
  assert.equal(err.status, 429);
  assert.ok(err.extra.retryAfter > 0);
  assert.equal(await run(mw, { ip: '2.2.2.2' }), undefined);
});

test('10 wrong teacher PINs block that IP', () => {
  const req = { ip: '9.9.9.9' };
  for (let i = 0; i < 9; i++) pinFailed(req);
  assert.equal(pinBlocked(req), false);
  pinFailed(req);
  assert.equal(pinBlocked(req), true);
  assert.equal(pinBlocked({ ip: '8.8.8.8' }), false);
});

test('security headers are set', () => {
  const h = {};
  securityHeaders({}, { setHeader: (k, v) => { h[k] = v; } }, () => {});
  assert.equal(h['X-Frame-Options'], 'DENY');
  assert.match(h['Content-Security-Policy'], /default-src 'self'/);
});
