/**
 * Test harness: starts the real Express app on a random port with a temporary
 * data file, plus a FAKE Gemini server so AI flows can be tested offline.
 *
 * Environment variables must be set before server modules load, so call
 * startHarness() before anything imports server/config.js.
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export async function startHarness() {
  // ---- Fake Gemini: replies with queued JSON objects (or errors). ----
  const queue = [];
  const requests = [];
  const fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      requests.push({ url: req.url, body: JSON.parse(body || '{}'), key: req.headers['x-goog-api-key'] });
      const next = queue.shift();
      if (!next) { res.writeHead(500); return res.end('{"error":"no canned reply"}'); }
      if (next.status) { res.writeHead(next.status, { 'retry-after': '0' }); return res.end(next.body || '{}'); }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(next) }] } }] }));
    });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiag-test-'));
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.GEMINI_BASE_URL = `http://127.0.0.1:${fake.address().port}`;
  process.env.TEACHER_PIN = 'test-pin';
  process.env.AI_REQUESTS_PER_MINUTE = '1000';

  const { createApp } = await import('../server/index.js');
  const app = await createApp({ dataFile: path.join(dir, 'db.json'), databaseUrl: '' });
  const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api`;

  /** JSON request helper: returns { status, body }. */
  async function api(method, url, body, headers = {}) {
    const res = await fetch(base + url, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let parsed; try { parsed = JSON.parse(text); } catch { parsed = text; }
    return { status: res.status, body: parsed };
  }

  return {
    api,
    base,
    teacher: { 'x-teacher-pin': 'test-pin' },
    /** Queue one fake Gemini reply (object) or failure ({status: 429}). */
    reply: (obj) => queue.push(obj),
    lastPrompt: () => requests.at(-1),
    requests,
    queue,
    async close() {
      server.close(); fake.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Create a student, open a session on the sample passage, and advance it to "reading". */
export async function studentAtReading(h, wantGroup) {
  // Keep creating students until we get the requested group (block randomisation).
  for (let i = 0; i < 12; i++) {
    const s = await h.api('POST', '/students', { consent: true });
    if (wantGroup && s.body.group !== wantGroup) continue;
    const sess = await h.api('POST', '/sessions', { code: s.body.code, passageId: 'sample-algorithmic-bias' });
    const id = sess.body.id;
    await h.api('POST', `/sessions/${id}/confidence`, { value: 3 });
    const t = await h.api('GET', `/sessions/${id}/test`);
    const answers = Object.fromEntries(t.body.items.map((q) => [q.id, 0]));
    await h.api('POST', `/sessions/${id}/test`, { answers });
    await h.api('POST', `/sessions/${id}/effort`, { value: 3, strategies: { translating: true, breaking: false, rereading: true, guessing: true } });
    return { code: s.body.code, group: s.body.group, sessionId: id };
  }
  throw new Error('could not get requested group');
}
