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

// Hosting platforms that route public traffic to the app (they set these variables themselves).
const ON_HOST_PLATFORM = Boolean(process.env.RENDER || process.env.RAILWAY_ENVIRONMENT || process.env.FLY_APP_NAME || process.env.K_SERVICE);
// Listen publicly on a hosting platform; otherwise localhost only.
const HOST = process.env.HOST || (ON_HOST_PLATFORM ? '0.0.0.0' : '127.0.0.1');
const IS_PUBLIC = HOST !== '127.0.0.1' && HOST !== 'localhost';

export const config = {
  root: ROOT,
  port: Number(process.env.PORT) || 3001,
  // Default: loopback only (localhost). On Render & co it is 0.0.0.0 automatically (or set HOST).
  host: HOST,
  // Behind a hosting proxy: trust X-Forwarded-For for per-IP limits.
  trustProxy: Boolean(process.env.TRUST_PROXY || ON_HOST_PLATFORM),
  // Websites allowed to call this API from another address (e.g. the GitHub Pages copy).
  // Default on Render: the GitHub Pages address of the repository it deploys (RENDER_GIT_REPO_SLUG = owner/repo).
  corsOrigins: (process.env.CORS_ORIGINS
    || (process.env.RENDER_GIT_REPO_SLUG ? `https://${process.env.RENDER_GIT_REPO_SLUG.split('/')[0].toLowerCase()}.github.io` : ''))
    .split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean),
  // Optional Postgres connection (e.g. a free Neon database). Without it, data is kept in data/db.json.
  // DATABASE_URL=none forces the local file even when .env has a database (useful for test runs).
  databaseUrl: process.env.DATABASE_URL === 'none' ? '' : (process.env.DATABASE_URL || ''),
  // Which record in the database this server uses. Local development and the online
  // server can share one database without overwriting each other ("local" vs "main").
  storeId: process.env.STORE_ID || (IS_PUBLIC ? 'main' : 'local'),
  // Safety cap on AI requests per day for the whole app (0 = no cap). Public sites default to 1500.
  aiDailyLimit: Number(process.env.AI_DAILY_LIMIT) || (IS_PUBLIC ? 1500 : 0),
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
