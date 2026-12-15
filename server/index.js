/**
 * AIAG Scholar API server.
 *
 * createApp() builds the Express app (used by tests). Running this file directly
 * starts it: on 127.0.0.1 (localhost) by default, or on HOST=0.0.0.0 when hosted
 * online (see README "Publishing online"). After `npm run build` it also serves
 * the website itself.
 */
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { initDb, flush } from './db.js';
import { errorHandler, wrap, AppError } from './errors.js';
import { extractText } from './extract.js';
import { countWords } from '../shared/text.js';
import { aiConfigured } from './gemini.js';
import { seedDefaultPassage } from './seed.js';
import { securityHeaders, cors, ipLimit, isPublic, pinIsWeak } from './security.js';
import studentsRouter from './routes/students.js';
import passagesRouter from './routes/passages.js';
import sessionsRouter from './routes/sessions.js';
import aiRouter from './routes/ai.js';
import wordsRouter from './routes/words.js';
import teacherRouter from './routes/teacher.js';
import practiceRouter from './routes/practice.js';

export async function createApp({ dataFile, databaseUrl } = {}) {
  await initDb({ dataFile, databaseUrl: databaseUrl ?? config.databaseUrl });
  seedDefaultPassage();

  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.use('/api', cors);

  // File upload for passages / practice texts: raw bytes, file name in ?name=
  app.post('/api/extract', ipLimit('extract', 20, 60_000), express.raw({ type: () => true, limit: '15mb' }), wrap(async (req, res) => {
    if (!req.body?.length) throw new AppError(400, 'The file is empty.');
    const { text, kind } = await extractText(req.body, req.query.name);
    const title = String(req.query.name || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 120);
    res.json({ text, kind, title, words: countWords(text) });
  }));

  app.use(express.json({ limit: '300kb' }));

  // Health + setup status. Teacher status never reveals the PIN or its length.
  app.get('/api/health', (_req, res) => res.json({
    ok: true,
    aiConfigured: aiConfigured(),
    teacherArea: !process.env.TEACHER_PIN ? 'pin-missing' : (isPublic() && pinIsWeak() ? 'pin-too-weak' : 'ready'),
  }));
  // Per-device limits (in addition to the per-student AI limit) for a public site.
  app.post('/api/students', ipLimit('students', 30, 60 * 60_000, 'Too many new codes from this device. Please use your existing code.'));
  app.use('/api/ai', ipLimit('ai', 60, 60_000));
  app.use('/api/students', studentsRouter);
  app.use('/api/passages', passagesRouter);
  app.use('/api/sessions', sessionsRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/words', wordsRouter);
  app.use('/api/teacher', teacherRouter);
  app.use('/api/practice', practiceRouter);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

  // Serve the built frontend if `npm run build` was run.
  const dist = path.join(config.root, 'dist');
  if (fs.existsSync(dist)) {
    // index.html must never be cached (it points to the newest build); the hashed
    // files in /assets never change, so they can be cached for a long time.
    const noCache = (res) => res.setHeader('Cache-Control', 'no-cache');
    app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '365d' }));
    app.use(express.static(dist, { index: false, maxAge: 0, setHeaders: noCache }));
    app.get('*', (_req, res) => { noCache(res); res.sendFile(path.join(dist, 'index.html')); });
  }

  app.use(errorHandler);
  return app;
}

// Start the server when run directly (not when imported by tests).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = await createApp();
  const server = app.listen(config.port, config.host, () => {
    console.log(`AIAG Scholar on http://${config.host}:${config.port}`);
    console.log(`Data: ${config.databaseUrl ? `Postgres (DATABASE_URL), record "${config.storeId}"` : config.dataFile}`);
    if (!aiConfigured()) console.warn('WARNING: GEMINI_API_KEY is not set. AI features will show a friendly error.');
    if (isPublic() && pinIsWeak()) console.warn('WARNING: public host with a weak TEACHER_PIN: the teacher area is disabled until a PIN of 8+ characters is set.');
    else if (config.teacherPin === 'change-me') console.warn('WARNING: TEACHER_PIN is the default. Set it in .env.');
  });
  // Hosts stop the app with SIGTERM on redeploy: save pending data first.
  const stop = async () => { server.close(); await flush(); process.exit(0); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
