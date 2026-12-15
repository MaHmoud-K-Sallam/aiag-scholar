/**
 * Personal vocabulary list (per anonymous student code).
 * Saved words keep the sentence they came from, so students review them in context.
 */
import { Router } from 'express';
import { db, save, newId, now } from '../db.js';
import { AppError, wrap, requireString } from '../errors.js';
import { requireStudent } from './students.js';
import { getSession } from './sessions.js';
import { logEvent } from '../logger.js';

const router = Router();

router.get('/', wrap(async (req, res) => {
  const student = requireStudent(req.query.code);
  res.json(db().words.filter((w) => w.code === student.code).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
}));

/** body: { sessionId, word, definition, meaningHere, example, sentence, arabic? } */
router.post('/', wrap(async (req, res) => {
  const session = getSession(requireString(req.body?.sessionId, 'a session id', { max: 64 }));
  const word = requireString(req.body?.word, 'a word', { max: 60 });
  const field = (k, max = 500) => (typeof req.body?.[k] === 'string' ? req.body[k].trim().slice(0, max) : '');
  const list = db().words;
  const existing = list.find((w) => w.code === session.code && w.word.toLowerCase() === word.toLowerCase());
  if (existing) return res.json(existing);
  const entry = {
    id: newId('w'), code: session.code, passageId: session.passageId, word,
    definition: field('definition'), meaningHere: field('meaningHere'), example: field('example'),
    sentence: field('sentence', 1500), arabic: field('arabic', 200),
    pronunciation: field('pronunciation', 80), simplerWord: field('simplerWord', 120), createdAt: now(),
  };
  list.push(entry);
  logEvent(session, 'word_saved', { word });
  res.status(201).json(entry);
}));

router.delete('/:id', wrap(async (req, res) => {
  const student = requireStudent(req.query.code);
  const list = db().words;
  const i = list.findIndex((w) => w.id === req.params.id && w.code === student.code);
  if (i < 0) throw new AppError(404, 'Word not found.');
  list.splice(i, 1);
  save();
  res.json({ ok: true });
}));

export default router;
