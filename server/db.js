/**
 * Data store.
 *
 * All data lives in memory and is written out after every change:
 *  - locally: to data/db.json (atomic write: temp file + rename);
 *  - online:  if DATABASE_URL is set, to one row of a Postgres table, so data
 *             survives restarts on hosts whose files are temporary (e.g. Render free).
 * This is plenty for a classroom study (tens of students, thousands of events).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './config.js';

const EMPTY = () => ({
  passages: [],   // reading texts + their pre/post tests
  students: [],   // anonymous codes + study group
  sessions: [],   // one study run of a student on a passage
  events: [],     // interaction log
  words: [],      // personal vocabulary lists
  threads: [],    // Socratic tutoring threads (hidden answer kept server-side)
  lookups: [],    // vocabulary lookups (Arabic hint kept server-side until asked)
  meta: { groupBlock: [] },
});

let data = null;
let file = config.dataFile;
let pool = null;          // Postgres pool when DATABASE_URL is used
let pgTimer = null;
let pgWrite = Promise.resolve();

/**
 * Tidy a pasted connection string: accept `psql 'postgresql://...'` or quoted values,
 * and request full certificate checks explicitly (what pg already does for
 * sslmode=require; saying so removes pg's warning).
 */
export function cleanDbUrl(raw) {
  let u = String(raw).trim().replace(/^psql\s+/i, '').replace(/^['"]|['"]$/g, '').trim();
  u = u.replace(/([?&])sslmode=(require|prefer|verify-ca)\b/i, '$1sslmode=verify-full');
  return u;
}

/**
 * Load (or create) the store.
 * @param {{dataFile?: string, databaseUrl?: string}} [opts]
 */
export async function initDb({ dataFile = config.dataFile, databaseUrl = config.databaseUrl } = {}) {
  if (databaseUrl) {
    const { default: pg } = await import('pg');
    pool = new pg.Pool({ connectionString: cleanDbUrl(databaseUrl), max: 3 });
    await pool.query('CREATE TABLE IF NOT EXISTS aiag_store (id text PRIMARY KEY, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())');
    const r = await pool.query('SELECT data FROM aiag_store WHERE id = $1', [config.storeId]);
    data = { ...EMPTY(), ...(r.rows[0]?.data || {}) };
    if (!r.rows.length) await writePg();
    return data;
  }
  file = dataFile;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) {
    data = { ...EMPTY(), ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } else {
    data = EMPTY();
    save();
  }
  return data;
}

function writePg() {
  const json = JSON.stringify(data);
  pgWrite = pgWrite.then(() => pool.query(
    'INSERT INTO aiag_store (id, data, updated_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()',
    [config.storeId, json],
  )).catch((e) => console.error('[db] save failed:', e.message));
  return pgWrite;
}

/** Persist the whole store (Postgres: batched within 300 ms). */
export function save() {
  if (pool) {
    clearTimeout(pgTimer);
    pgTimer = setTimeout(writePg, 300);
    return;
  }
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, file);
}

/** Write any pending change now (used on shutdown). */
export async function flush() {
  if (!pool) return;
  clearTimeout(pgTimer);
  await writePg();
}

export function db() {
  if (!data) throw new Error('Database not initialised: call initDb() first.');
  return data;
}

export const newId = (prefix = '') => prefix + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
export const now = () => new Date().toISOString();
