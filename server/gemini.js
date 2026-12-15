/**
 * Gemini REST client (server-side only; the API key never reaches the browser).
 *
 * - generateJSON(): asks for a JSON response and parses it robustly.
 * - Retries transient errors (429 / 5xx) with backoff, then throws an AppError
 *   with a friendly message the UI can show to students.
 * - perStudentLimiter(): simple sliding-window limit per anonymous student code
 *   so one student cannot exhaust the class's API quota.
 */
import { config } from './config.js';
import { AppError } from './errors.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const aiConfigured = () => Boolean(config.geminiKey);

const BUSY_MSG = 'The AI tutor is getting too many requests right now. Please wait about 30 seconds and try again.';

/**
 * Call Gemini and return parsed JSON.
 * @param {object} o
 * @param {string} o.system   system instruction (rules for the model)
 * @param {string} o.prompt   user content
 * @param {number} [o.temperature]
 * @param {string|null} [o.thinking] thinking level ("low", "high"...); null = model default
 */
export async function generateJSON({ system, prompt, temperature = 0.3, thinking = config.thinkingLevel, timeoutMs = 45_000 }) {
  if (!aiConfigured()) {
    throw new AppError(503, 'The AI is not set up yet. Please ask your teacher to add a Gemini API key to the .env file.');
  }
  countDaily();
  const url = `${config.geminiBaseUrl}/v1beta/models/${encodeURIComponent(config.geminiModel)}:generateContent`;
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature,
      responseMimeType: 'application/json',
      ...(thinking ? { thinkingConfig: { thinkingLevel: thinking } } : {}),
    },
  };

  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.geminiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (attempt < maxAttempts) { await sleep(800 * attempt); continue; }
      const timedOut = err?.name === 'TimeoutError';
      throw new AppError(504, timedOut
        ? 'The AI took too long to answer. Please try again.'
        : 'Could not reach the AI service. Check the internet connection and try again.');
    }

    if (res.ok) {
      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      if (!text) {
        const reason = json?.promptFeedback?.blockReason || json?.candidates?.[0]?.finishReason;
        throw new AppError(502, `The AI could not answer this request${reason ? ` (${reason})` : ''}. Try rephrasing.`);
      }
      return parseJSONLoose(text);
    }

    // Daily quota used up: retrying will not help, say so clearly.
    if (res.status === 429) {
      const detail = await res.clone().text().catch(() => '');
      if (/PerDay|per day/i.test(detail)) {
        console.error(`[gemini] daily quota exhausted for ${config.geminiModel}`);
        throw new AppError(429, `The AI has used up its daily limit for "${config.geminiModel}". Please tell your teacher. (The free Gemini plan allows only a few requests per day; the teacher can switch GEMINI_MODEL in .env or enable billing.)`);
      }
    }
    // Transient: rate limit or server overload -> back off and retry.
    if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
      const retryAfter = Number(res.headers.get('retry-after'));
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 10) * 1000 : 1500 * attempt);
      continue;
    }
    if (res.status === 429) throw new AppError(429, BUSY_MSG);
    if (res.status === 404) {
      throw new AppError(502, `The AI model "${config.geminiModel}" was not found. Your teacher should check GEMINI_MODEL in the .env file (for example gemini-3.5-flash).`);
    }
    if (res.status === 400 || res.status === 403 || res.status === 401) {
      const detail = await res.text().catch(() => '');
      // Some models do not support thinkingConfig: retry once without it.
      if (res.status === 400 && body.generationConfig.thinkingConfig && /thinking/i.test(detail)) {
        delete body.generationConfig.thinkingConfig;
        attempt--;
        continue;
      }
      console.error('[gemini]', res.status, detail.slice(0, 300));
      throw new AppError(502, 'The AI service rejected the request. Your teacher should check the API key and model name in .env.');
    }
    throw new AppError(502, 'The AI service is having problems. Please try again in a minute.');
  }
  throw new AppError(429, BUSY_MSG);
}

/** Parse model output that should be JSON (tolerates ```json fences). */
export function parseJSONLoose(text) {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.search(/[{[]/);
    const end = Math.max(cleaned.lastIndexOf('}'), cleaned.lastIndexOf(']'));
    if (start >= 0 && end > start) {
      try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { /* fall through */ }
    }
    throw new AppError(502, 'The AI gave an answer in an unexpected format. Please try again.');
  }
}

/** Optional app-wide daily cap (AI_DAILY_LIMIT) so a public site cannot run up the API bill. */
const daily = { day: '', count: 0 };
function countDaily() {
  if (!config.aiDailyLimit) return;
  const day = new Date().toISOString().slice(0, 10);
  if (daily.day !== day) { daily.day = day; daily.count = 0; }
  if (daily.count >= config.aiDailyLimit) {
    throw new AppError(429, 'The AI has reached today\'s limit for this website. Please try again tomorrow.');
  }
  daily.count++;
}

/** Sliding-window limiter keyed by student code (in memory). */
const windows = new Map();
export function checkStudentRate(key) {
  const nowMs = Date.now();
  const recent = (windows.get(key) || []).filter((t) => nowMs - t < 60_000);
  if (recent.length >= config.aiPerMinute) {
    const waitS = Math.ceil((60_000 - (nowMs - recent[0])) / 1000);
    throw new AppError(429, `You are asking very quickly. Take a moment to think, then try again in ${waitS} seconds.`, { retryAfter: waitS });
  }
  recent.push(nowMs);
  windows.set(key, recent);
}
