/**
 * Study flow (one "session" = one student working through one passage).
 *
 * Stages (enforced server-side, in order):
 *   confidence_pre -> pretest -> effort_pre (+ strategy check) -> reading
 *   -> posttest -> survey (effort, helpfulness, open question, confidence) -> done
 *
 * Test answer keys never leave the server; scoring happens here.
 * AI tools are only allowed while stage === 'reading' (see requireReading).
 */
import { Router } from 'express';
import { db, save, newId, now } from '../db.js';
import { AppError, wrap, requireInt, requireString } from '../errors.js';
import { logEvent, CLIENT_EVENT_TYPES } from '../logger.js';
import { requireStudent } from './students.js';
import { getPassage } from './passages.js';
import { STAGES, STRATEGIES } from '../../shared/instruments.js';
import { words } from '../../shared/text.js';

const router = Router();

export function getSession(id) {
  const s = db().sessions.find((x) => x.id === id);
  if (!s) throw new AppError(404, 'Study session not found. Please start again from the home page.');
  return s;
}

/** Throw unless the session is at one of the given stages. */
export function requireStage(session, ...stages) {
  if (!stages.includes(session.stage)) {
    throw new AppError(409, 'This step is not available right now. Please reload the page.', { stage: session.stage });
  }
}

/** AI tools are only usable during the reading stage, and only those of the student's group. */
export function requireReading(sessionId, group) {
  const s = getSession(sessionId);
  if (s.stage !== 'reading') throw new AppError(403, 'AI tools are only available during the reading stage.');
  if (group && s.group !== group) throw new AppError(403, 'This tool is not part of your study group.');
  return s;
}

function advance(session, to) {
  session.stage = to;
  session.stageTimes[to] = now();
  session.updatedAt = now();
  logEvent(session, 'stage', { to }, { persist: false });
}

/** Which test set to use. Post-test falls back to the pre-test if no parallel set exists. */
export function testItems(passage, phase) {
  const items = phase === 'post' && passage.tests?.post?.length ? passage.tests.post : passage.tests?.pre;
  return { items: items || [], parallel: phase === 'pre' || Boolean(passage.tests?.post?.length) };
}

/** What the browser is allowed to see about a session. */
function view(s) {
  const { pre, post, guide, ...rest } = s;
  return {
    ...rest,
    preDone: Boolean(pre?.submittedAt),
    postDone: Boolean(post?.submittedAt),
  };
}

/** Start (or resume) a session for a student on a passage. */
router.post('/', wrap(async (req, res) => {
  const student = requireStudent(req.body?.code);
  if (student.group === 'practice') {
    throw new AppError(403, 'This code is for practice only. To take part in the study, start again and choose "Take part in the study".');
  }
  const passage = getPassage(req.body?.passageId);
  if (passage.status !== 'ready') throw new AppError(404, 'That passage is not available yet.');

  let s = db().sessions.find((x) => x.code === student.code && x.passageId === passage.id);
  if (!s) {
    s = {
      id: newId('s'),
      code: student.code,
      group: student.group,
      passageId: passage.id,
      stage: STAGES[0],
      stageTimes: { [STAGES[0]]: now() },
      createdAt: now(),
      updatedAt: now(),
    };
    db().sessions.push(s);
    logEvent(s, 'session_start', {});
  }
  res.json(view(s));
}));

router.get('/:id', wrap(async (req, res) => res.json(view(getSession(req.params.id)))));

/** a. Confidence before starting. */
router.post('/:id/confidence', wrap(async (req, res) => {
  const s = getSession(req.params.id);
  requireStage(s, 'confidence_pre');
  s.confidencePre = requireInt(req.body?.value, 'Confidence', 1, 5);
  advance(s, 'pretest');
  save();
  res.json(view(s));
}));

/** b/e. Get the current test (pre or post), without answer keys. */
router.get('/:id/test', wrap(async (req, res) => {
  const s = getSession(req.params.id);
  requireStage(s, 'pretest', 'posttest');
  const phase = s.stage === 'pretest' ? 'pre' : 'post';
  const passage = getPassage(s.passageId);
  const { items, parallel } = testItems(passage, phase);
  s[phase] ||= {};
  if (!s[phase].startedAt) { s[phase].startedAt = now(); save(); }
  res.json({
    phase,
    parallel,
    items: items.map(({ id, type, stem, options }) => ({ id, type, stem, options })),
  });
}));

/** Submit test answers: { answers: { itemId: optionIndex } }. All items required. */
router.post('/:id/test', wrap(async (req, res) => {
  const s = getSession(req.params.id);
  requireStage(s, 'pretest', 'posttest');
  const phase = s.stage === 'pretest' ? 'pre' : 'post';
  const passage = getPassage(s.passageId);
  const { items, parallel } = testItems(passage, phase);
  const answers = req.body?.answers || {};
  const missing = items.filter((q) => !Number.isInteger(answers[q.id]));
  if (missing.length) throw new AppError(400, `Please answer all questions (${missing.length} left).`);

  const correct = {};
  for (const q of items) correct[q.id] = answers[q.id] === q.answer;
  const score = Object.values(correct).filter(Boolean).length;
  s[phase] = {
    ...(s[phase] || {}),
    answers: Object.fromEntries(items.map((q) => [q.id, answers[q.id]])),
    correct,
    // type per item, so the dashboard can aggregate by question type even if the test is edited later
    types: Object.fromEntries(items.map((q) => [q.id, q.type])),
    score,
    total: items.length,
    parallel,
    submittedAt: now(),
  };
  advance(s, phase === 'pre' ? 'effort_pre' : 'survey');
  save();
  // Scores are not shown to students during the study (avoids test effects).
  res.json(view(s));
}));

/** c. Mental effort (pre) + yes/no strategy check. */
router.post('/:id/effort', wrap(async (req, res) => {
  const s = getSession(req.params.id);
  requireStage(s, 'effort_pre');
  s.effortPre = requireInt(req.body?.value, 'Mental effort', 1, 5);
  const st = req.body?.strategies || {};
  s.strategies = {};
  for (const { key } of STRATEGIES) {
    if (typeof st[key] !== 'boolean') throw new AppError(400, 'Please answer yes or no for every strategy.');
    s.strategies[key] = st[key];
  }
  advance(s, 'reading');
  save();
  res.json(view(s));
}));

/**
 * d. Finish reading. Scaffold group must first write a 1-2 sentence summary
 * in their own words (critical-thinking requirement).
 */
router.post('/:id/finish-reading', wrap(async (req, res) => {
  const s = getSession(req.params.id);
  requireStage(s, 'reading');
  if (s.group === 'scaffold') {
    const summary = requireString(req.body?.summary, 'a short summary', { max: 800 });
    const n = words(summary).length;
    if (n < 8) throw new AppError(400, 'Your summary is very short. Write 1-2 full sentences in your own words.');
    if (n > 80) throw new AppError(400, 'Please keep your summary to 1-2 sentences.');
    const passage = getPassage(s.passageId);
    const copied = copiedRatio(summary, passage.text);
    s.summary = { text: summary, words: n, copiedRatio: copied, at: now() };
    logEvent(s, 'summary_submitted', { words: n, copiedRatio: copied }, { persist: false });
  }
  if (s.practice) {
    // Practice texts have no tests: keep the text open for later reading.
    save();
    return res.json(view(s));
  }
  advance(s, 'posttest');
  save();
  res.json(view(s));
}));

/** Share of the summary's 4-word sequences copied verbatim from the passage (0-1). */
export function copiedRatio(summary, text) {
  const a = words(summary), b = words(text);
  if (a.length < 4) return 0;
  const grams = new Set();
  for (let i = 0; i + 4 <= b.length; i++) grams.add(b.slice(i, i + 4).join(' '));
  let hit = 0, total = 0;
  for (let i = 0; i + 4 <= a.length; i++) { total++; if (grams.has(a.slice(i, i + 4).join(' '))) hit++; }
  return total ? Math.round((hit / total) * 100) / 100 : 0;
}

/** Check a summary for copying before submitting (no AI; instant feedback). */
router.post('/:id/check-summary', wrap(async (req, res) => {
  const s = getSession(req.params.id);
  const summary = requireString(req.body?.summary, 'a summary', { max: 800 });
  res.json({ copiedRatio: copiedRatio(summary, getPassage(s.passageId).text), words: words(summary).length });
}));

/** f. Final survey: effort (same wording), helpfulness, open question, confidence again. */
router.post('/:id/survey', wrap(async (req, res) => {
  const s = getSession(req.params.id);
  requireStage(s, 'survey');
  const b = req.body || {};
  s.effortPost = requireInt(b.effort, 'Mental effort', 1, 5);
  s.helpfulness = requireInt(b.helpfulness, 'Helpfulness', 1, 5);
  s.confidencePost = requireInt(b.confidence, 'Confidence', 1, 5);
  s.mostHelpful = requireString(b.mostHelpful, 'an answer to "Which feature helped most?"', { max: 1000 });
  advance(s, 'done');
  save();
  res.json(view(s));
}));

/**
 * Study guide: GET returns the saved guide (student's version, and the AI comparison
 * once made) plus the words looked up in this session, for the vocabulary table.
 */
router.get('/:id/guide', wrap(async (req, res) => {
  const s = getSession(req.params.id);
  const vocab = db().lookups
    .filter((l) => l.sessionId === s.id && l.details)
    .map((l) => ({ ...l.details, arabic: l.arabicShown ? l.arabic : '' }))
    // one row per word (latest lookup wins)
    .reduceRight((acc, v) => (acc.some((x) => x.word.toLowerCase() === v.word.toLowerCase()) ? acc : [...acc, v]), [])
    .reverse();
  res.json({ guide: s.guide || null, vocab, title: getPassage(s.passageId).title });
}));

/** Save the student's own draft (no AI involved). */
router.post('/:id/guide', wrap(async (req, res) => {
  const s = getSession(req.params.id);
  requireStage(s, 'reading');
  const { cleanGuide } = await import('./ai.js');
  const student = cleanGuide(req.body);
  s.guide = { ...(s.guide || {}), student, updatedAt: now() };
  save();
  res.json(s.guide);
}));

/** Browser-side interaction events (whitelisted types only). */
router.post('/:id/log', wrap(async (req, res) => {
  const s = getSession(req.params.id);
  const type = req.body?.type;
  if (!CLIENT_EVENT_TYPES.has(type)) throw new AppError(400, 'Unknown event type.');
  const data = req.body?.data && typeof req.body.data === 'object' ? req.body.data : {};
  if (JSON.stringify(data).length > 2000) throw new AppError(400, 'Event data too large.');
  logEvent(s, type, data);
  res.json({ ok: true });
}));

export default router;
