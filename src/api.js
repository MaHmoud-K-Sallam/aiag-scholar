/**
 * Fetch wrapper for the AIAG API. Every error becomes an Error with a
 * student-friendly message (the server already sends friendly text).
 */
const TEACHER_KEY = 'aiag.teacherPin';

/**
 * Where the API lives. Empty = same site (local dev, or the server serving the app).
 * On GitHub Pages it is the online server, set at build time (VITE_API_BASE).
 */
export const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/+$/, '');
export const apiUrl = (path) => `${API_BASE}/api${path}`;
/** True when this build is a static site (e.g. GitHub Pages) with a separate server. */
export const isStaticBuild = Boolean(import.meta.env.VITE_STATIC_SITE);

export const teacherPin = {
  get: () => sessionStorage.getItem(TEACHER_KEY) || '',
  set: (pin) => sessionStorage.setItem(TEACHER_KEY, pin),
  clear: () => sessionStorage.removeItem(TEACHER_KEY),
};

export async function api(method, url, body, { teacher = false, raw = false } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (teacher) headers['x-teacher-pin'] = teacherPin.get();
  let res;
  try {
    res = await fetch(apiUrl(url), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error('Cannot reach the AIAG Scholar server. Is it running? (npm run dev)');
  }
  if (raw && res.ok) return res;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status}). Please try again.`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

/** Fire-and-forget interaction log (never blocks the UI). */
export function logClient(sessionId, type, data = {}) {
  api('POST', `/sessions/${sessionId}/log`, { type, data }).catch(() => {});
}

/** Download a teacher CSV (needs the PIN header, so fetch + blob). */
export async function downloadCsv(path, filename) {
  const res = await api('GET', path, undefined, { teacher: true, raw: true });
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
