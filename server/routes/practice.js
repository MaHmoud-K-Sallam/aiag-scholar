/**
 * Practice with your own text.
 *
 * A student pastes or uploads any English text and reads it with the full
 * scaffold toolset (word help, sentence splitter, Socratic tutor, critical
 * prompts, own-words summary). Practice texts are private to the student's
 * anonymous code and are NEVER part of the study data (dashboard / CSV).
 *
 * Who can practise:
 *  - "practice-only" codes (people who are not in the study, e.g. visitors/judges): always
 *  - study participants: after finishing at least one study passage, so practice
 *    cannot give either study group extra tool exposure before their tests
 */
import { Router } from 'express';
import { db, save, newId, now } from '../db.js';
import { AppError, wrap, requireString } from '../errors.js';
import { requireStudent } from './students.js';
import { publicPassage } from './passages.js';
import { logEvent } from '../logger.js';
import { countWords, splitParagraphs } from '../../shared/text.js';

const router = Router();
const MIN_WORDS = 30;
const MAX_WORDS = 3000;
const MAX_TEXTS = 30;

export function practiceAccess(student) {
  if (student.group === 'practice') return { allowed: true };
  const finished = db().sessions.some((s) => s.code === student.code && !s.practice && s.stage === 'done');
  return finished
    ? { allowed: true }
    : { allowed: false, reason: 'Finish your study passage first. Then you can practise with your own texts.' };
}

function ownPassage(id, code) {
  const student = requireStudent(code);
  const p = db().passages.find((x) => x.id === id && x.practice && x.ownerCode === student.code);
  if (!p) throw new AppError(404, 'That text was not found.');
  return { p, student };
}

/** List my practice texts. */
router.get('/', wrap(async (req, res) => {
  const student = requireStudent(req.query.code);
  const items = db().passages
    .filter((p) => p.practice && p.ownerCode === student.code)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((p) => ({ id: p.id, title: p.title, wordCount: countWords(p.text), createdAt: p.createdAt }));
  res.json({ ...practiceAccess(student), items, limits: { minWords: MIN_WORDS, maxWords: MAX_WORDS } });
}));

/** Add a text: { code, title?, text } */
router.post('/', wrap(async (req, res) => {
  const student = requireStudent(req.body?.code);
  const access = practiceAccess(student);
  if (!access.allowed) throw new AppError(403, access.reason);
  const text = requireString(req.body?.text, 'a text', { min: 1, max: 25000 }).replace(/\r\n?/g, '\n');
  const n = countWords(text);
  if (n < MIN_WORDS) throw new AppError(400, `Please paste a longer text (at least ${MIN_WORDS} words; this one has ${n}).`);
  if (n > MAX_WORDS) throw new AppError(400, `This text is too long (${n} words). Please use up to ${MAX_WORDS} words, for example one section or chapter part.`);
  const mine = db().passages.filter((p) => p.practice && p.ownerCode === student.code);
  if (mine.length >= MAX_TEXTS) throw new AppError(400, `You have ${MAX_TEXTS} texts. Delete one before adding another.`);
  const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
  const title = rawTitle || `${splitParagraphs(text)[0].split(/\s+/).slice(0, 8).join(' ')}…`;

  const passage = {
    id: newId('pp'), practice: true, ownerCode: student.code, title, level: 'Own text', text,
    tests: { pre: [], post: [] }, status: 'private', createdAt: now(), updatedAt: now(),
  };
  const session = {
    id: newId('s'), code: student.code, group: 'scaffold', practice: true, passageId: passage.id,
    stage: 'reading', stageTimes: { reading: now() }, createdAt: now(), updatedAt: now(),
  };
  db().passages.push(passage);
  db().sessions.push(session);
  logEvent(session, 'practice_text_added', { words: n });
  res.status(201).json({ id: passage.id });
}));

/** Open one of my texts: passage structure + the session to use with the tools. */
router.get('/:id', wrap(async (req, res) => {
  const { p, student } = ownPassage(req.params.id, req.query.code);
  const session = db().sessions.find((s) => s.passageId === p.id && s.code === student.code && s.practice);
  res.json({ passage: publicPassage(p), session });
}));

/** Delete one of my texts and everything recorded about it. */
router.delete('/:id', wrap(async (req, res) => {
  const { p } = ownPassage(req.params.id, req.query.code);
  const d = db();
  const sessionIds = new Set(d.sessions.filter((s) => s.passageId === p.id).map((s) => s.id));
  d.passages = d.passages.filter((x) => x.id !== p.id);
  d.sessions = d.sessions.filter((s) => !sessionIds.has(s.id));
  d.events = d.events.filter((e) => !sessionIds.has(e.sessionId));
  d.lookups = d.lookups.filter((l) => !sessionIds.has(l.sessionId));
  d.threads = d.threads.filter((t) => !sessionIds.has(t.sessionId));
  save();
  res.json({ ok: true });
}));

export default router;
