/**
 * Student-facing passage library. Only passages the teacher marked "ready"
 * (text + tests) are listed. Test answer keys are never sent from here.
 */
import { Router } from 'express';
import { db } from '../db.js';
import { AppError, wrap } from '../errors.js';
import { indexFor } from '../rag.js';
import { structurePassage, countWords } from '../../shared/text.js';

const router = Router();

export function getPassage(id) {
  const p = db().passages.find((x) => x.id === id);
  if (!p) throw new AppError(404, 'That passage was not found. It may have been removed by the teacher.');
  return p;
}

/** Public, answer-free view of a passage. */
export function publicPassage(p) {
  return {
    id: p.id,
    title: p.title,
    level: p.level,
    wordCount: countWords(p.text),
    paragraphs: structurePassage(p.text),
    chunks: indexFor(p).chunks, // used by "Check the AI" to show sources
  };
}

router.get('/', wrap(async (_req, res) => {
  const list = db().passages
    .filter((p) => p.status === 'ready')
    .map((p) => ({ id: p.id, title: p.title, level: p.level, wordCount: countWords(p.text) }));
  res.json(list);
}));

router.get('/:id', wrap(async (req, res) => {
  const p = getPassage(req.params.id);
  if (p.status !== 'ready') throw new AppError(404, 'That passage is not available yet.');
  res.json(publicPassage(p));
}));

export default router;
