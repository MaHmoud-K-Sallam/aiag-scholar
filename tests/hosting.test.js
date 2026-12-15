/**
 * Hosting defaults: on Render the server must listen publicly even when the
 * service was not created from render.yaml (HOST not set). Each case runs in a
 * child process so environment variables are read fresh.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cleanDbUrl } from '../server/db.js';

const configWith = (env) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e',
  "const { config } = await import('./server/config.js'); console.log(JSON.stringify(config));"], {
  env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...env }, encoding: 'utf8',
}));

test('on Render without HOST: listen on 0.0.0.0, record "main", daily cap, Pages CORS from repo', () => {
  const c = configWith({ RENDER: 'true', RENDER_GIT_REPO_SLUG: 'MaHmoud-K-Sallam/aiag-scholar', PORT: '10000' });
  assert.equal(c.host, '0.0.0.0');
  assert.equal(c.port, 10000);
  assert.equal(c.storeId, 'main');
  assert.equal(c.aiDailyLimit, 1500);
  assert.equal(c.trustProxy, true);
  assert.deepEqual(c.corsOrigins, ['https://mahmoud-k-sallam.github.io']);
});

test('locally: localhost only, record "local", no cap', () => {
  const c = configWith({});
  assert.equal(c.host, '127.0.0.1');
  assert.equal(c.storeId, 'local');
});

test('DATABASE_URL=none forces the local file', () => {
  assert.equal(configWith({ DATABASE_URL: 'none' }).databaseUrl, '');
});

test('database URL pasted from Neon is tidied', () => {
  assert.equal(cleanDbUrl("psql 'postgresql://u:p@h/db?sslmode=require&channel_binding=require'"),
    'postgresql://u:p@h/db?sslmode=verify-full&channel_binding=require');
  assert.equal(cleanDbUrl('"postgresql://u:p@h/db"'), 'postgresql://u:p@h/db');
});
