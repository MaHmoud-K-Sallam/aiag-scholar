/**
 * Central configuration. Reads .env (if present) using Node's built-in loader,
 * so no extra dependency is needed. Secrets stay on the server.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

try {
  process.loadEnvFile(path.join(ROOT, '.env'));
} catch {
  // No .env file: fall back to real environment variables / defaults.
}

export const config = {
  root: ROOT,
  port: Number(process.env.PORT) || 3001,
  // Default: loopback only (localhost). Online hosting sets HOST=0.0.0.0.
  host: process.env.HOST || '127.0.0.1',
  // Behind a hosting proxy (Render sets RENDER=true): trust X-Forwarded-For for per-IP limits.
  trustProxy: Boolean(process.env.TRUST_PROXY || process.env.RENDER),
  // Websites allowed to call this API from another address (e.g. the GitHub Pages copy).
  corsOrigins: (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean),
  // Optional Postgres connection (e.g. a free Neon database). Without it, data is kept in data/db.json.
  databaseUrl: process.env.DATABASE_URL || '',
  // Which record in the database this server uses. Local development and the online
  // server can share one database without overwriting each other ("local" vs "main").
  storeId: process.env.STORE_ID || ((process.env.HOST || '127.0.0.1') === '127.0.0.1' ? 'local' : 'main'),
  // Optional safety cap on AI requests per day for the whole app (0 = no cap).
  aiDailyLimit: Number(process.env.AI_DAILY_LIMIT) || 0,
  geminiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash',
  // Thinking level for student-facing calls ("low" is ~5x faster; empty = model default).
  thinkingLevel: process.env.GEMINI_THINKING_LEVEL ?? 'low',
  // Overridable so automated tests can point at a fake Gemini server.
  geminiBaseUrl: process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com',
  teacherPin: process.env.TEACHER_PIN || 'change-me',
  aiPerMinute: Number(process.env.AI_REQUESTS_PER_MINUTE) || 20,
  dataFile: process.env.DATA_FILE || path.join(ROOT, 'data', 'db.json'),
};
