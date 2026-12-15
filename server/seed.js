/**
 * Insert the default sample passage on first run. If an older version of the
 * sample is stored and no student has used it yet, upgrade it in place.
 */
import { db, save, now } from './db.js';
import { samplePassage, SAMPLE_ID, SAMPLE_VERSION } from './data/samplePassage.js';

export function seedDefaultPassage() {
  const d = db();
  if (d.meta.sampleRemoved) return;
  const i = d.passages.findIndex((p) => p.id === SAMPLE_ID);
  if (i < 0) {
    d.passages.unshift({ ...structuredClone(samplePassage), status: 'ready', createdAt: now(), updatedAt: now() });
    save();
    return;
  }
  const stored = d.passages[i];
  const used = d.sessions.some((s) => s.passageId === SAMPLE_ID);
  if ((stored.version || 0) < SAMPLE_VERSION && !used) {
    d.passages[i] = { ...structuredClone(samplePassage), status: stored.status, createdAt: stored.createdAt, updatedAt: now() };
    save();
  }
}
