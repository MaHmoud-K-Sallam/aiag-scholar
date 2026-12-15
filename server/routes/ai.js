/**
 * AI tool endpoints (reading stage only).
 *
 * Scaffold group:  /split, /vocab, /vocab/:id/arabic, /socratic/*, /critical
 * Standard group:  /standard/summary, /standard/translate
 * Both:            /source (chunks for "Check the AI")
 *
 * Principle: hidden information (Socratic answers, Arabic hints) is kept on the
 * server and only released when the pedagogical conditions are met, so it
 * cannot be read early from the browser's network tab.
 */
import { Router } from 'express';
import { db, save, newId, now } from '../db.js';
import { AppError, wrap, requireString } from '../errors.js';
import { generateJSON, checkStudentRate } from '../gemini.js';
import { indexFor, retrieve, chunkContaining } from '../rag.js';
import { logEvent } from '../logger.js';
import { requireReading, getSession } from './sessions.js';
import { getPassage } from './passages.js';
import * as P from '../prompts.js';
import { words, splitParagraphs, sectionize } from '../../shared/text.js';

const router = Router();

/* ---------- small output sanitisers (model output is untrusted) ---------- */
const str = (v, max = 1500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const arr = (v) => (Array.isArray(v) ? v : []);
const validIds = (ids, index) => {
  const known = new Set(index.chunks.map((c) => c.id));
  return [...new Set(arr(ids).map(String).filter((id) => known.has(id)))];
};
const norm = (t) => t.replace(/\s+/g, ' ').trim();

/**
 * Student-facing text: remove internal chunk IDs the model may still mention
 * ("[C8 | paragraph 5]" -> "paragraph 5", "chunk C3" / "(C3)" -> "") and
 * leading hint labels ("NUDGE: ...").
 */
export function studentText(v, max = 1500) {
  return str(v, max)
    .replace(/\[\s*C\d+\s*\|\s*(paragraph \d+)\s*\]/gi, '$1')
    .replace(/\bchunks?\s+(paragraph \d+)/gi, '$1')
    .replace(/\s*\(\s*(?:chunks?\s+)?C\d+(?:\s*(?:,|and)\s*C\d+)*\s*\)/g, '')
    .replace(/\b(?:in |from )?chunks?\s+\[?C\d+\]?/gi, (m) => (/^(in|from)/i.test(m) ? 'in the text' : 'the text'))
    .replace(/\[C\d+\]/g, '')
    .replace(/^\s*(?:hint\s*\d\s*[:.-]|\(?(?:nudge|clue|explanation)\)?\s*[:.-])\s*/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Load session (must be reading + right group), passage and index; apply rate limit. */
function context(req, group) {
  const session = requireReading(requireString(req.body?.sessionId, 'a session id', { max: 64 }), group);
  checkStudentRate(session.code);
  const passage = getPassage(session.passageId);
  return { session, passage, index: indexFor(passage) };
}

/** Chunks around a sentence: its own chunk, the one before (for pronoun antecedents) + BM25 hits. */
function chunksForSentence(index, sentence) {
  const own = chunkContaining(index, sentence);
  const picked = new Map();
  if (own) {
    const i = index.chunks.indexOf(own);
    if (i > 0) picked.set(index.chunks[i - 1].id, index.chunks[i - 1]);
    picked.set(own.id, own);
  }
  for (const c of retrieve(index, sentence, { k: 2 }).chunks) picked.set(c.id, c);
  return [...picked.values()].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
}

function requireSentenceInPassage(passage, sentence) {
  if (!norm(passage.text).includes(norm(sentence))) {
    throw new AppError(400, 'Please choose a sentence from the passage.');
  }
}

/**
 * Compare the words a student marked with the AI's main clause (multiset overlap).
 * Finding the subject + main verb (the core) counts as a good start even if the
 * rest of the clause (object/complement) was not marked.
 */
export function scoreMainClause(selected, mainClause, { subject = '', mainVerb = '' } = {}) {
  const sel = selected.map((w) => w.toLowerCase());
  const main = words(mainClause);
  if (!sel.length || !main.length) return { precision: 0, recall: 0, foundCore: false, feedback: '' };
  const pool = [...main];
  let hit = 0;
  for (const w of sel) {
    const i = pool.indexOf(w);
    if (i >= 0) { hit++; pool.splice(i, 1); }
  }
  const precision = hit / sel.length, recall = hit / main.length;
  const core = words(`${subject} ${mainVerb}`);
  const selSet = new Set(sel);
  const foundCore = core.length > 0 && core.every((w) => selSet.has(w));
  const feedback = recall >= 0.8 && precision >= 0.8
    ? 'Well done: you found the main clause.'
    : foundCore && precision >= 0.6
      ? 'Good: you found the subject and the main verb, the core of the sentence. The full main clause also includes what comes after the verb; compare below.'
      : recall >= 0.5
        ? 'Good start: you found part of the main clause. Compare your choice with the highlighted main clause.'
        : 'Not quite. Look at the main clause below: find its subject and main verb first.';
  return { precision: +precision.toFixed(2), recall: +recall.toFixed(2), foundCore, feedback };
}

/* =====================================================================
 * 3. SENTENCE SPLITTER
 * body: { sessionId, sentence, attempt: string[] | null }
 *   attempt = the words the student marked as the main clause (null = skipped)
 * ===================================================================== */
router.post('/split', wrap(async (req, res) => {
  const { session, passage, index } = context(req, 'scaffold');
  const sentence = requireString(req.body?.sentence, 'a sentence', { max: 1500 });
  requireSentenceInPassage(passage, sentence);
  const attempt = Array.isArray(req.body?.attempt) ? req.body.attempt.map(String).slice(0, 200) : null;
  const attemptedFirst = Boolean(attempt?.length);

  const chunks = chunksForSentence(index, sentence);
  const out = await generateJSON(P.splitPrompt({ sentence, chunks }));

  const result = {
    id: newId('sp'),
    mainClause: str(out.mainClause),
    subject: str(out.subject, 300),
    mainVerb: str(out.mainVerb, 200),
    parts: arr(out.parts).slice(0, 12).map((p) => ({
      text: str(p?.text, 600), role: str(p?.role, 60), connector: str(p?.connector, 40), explanation: studentText(p?.explanation, 400),
    })).filter((p) => p.text),
    connections: studentText(out.connections, 600),
    references: arr(out.references).slice(0, 12).map((r) => ({
      phrase: str(r?.phrase, 200), kind: r?.kind === 'pronoun' ? 'pronoun' : 'noun phrase', refersTo: studentText(r?.refersTo, 400), chunkId: str(r?.chunkId, 8),
    })).filter((r) => r.phrase && r.refersTo),
    simpleVersion: arr(out.simpleVersion).map((s) => studentText(s, 300)).filter(Boolean).slice(0, 5),
    chunkIds: validIds(out.chunkIds, index),
  };
  if (!result.chunkIds.length) result.chunkIds = chunks.map((c) => c.id);
  result.attemptScore = attemptedFirst ? scoreMainClause(attempt, result.mainClause, result) : null;

  logEvent(session, 'sentence_split', {
    attemptedFirst,
    sentence: sentence.slice(0, 300),
    recall: result.attemptScore?.recall ?? null,
    precision: result.attemptScore?.precision ?? null,
  });
  res.json(result);
}));

/* =====================================================================
 * 4. VOCABULARY
 * body: { sessionId, word, sentence, guess: string | null }
 * The Arabic hint is generated now but held back until requested.
 * ===================================================================== */
router.post('/vocab', wrap(async (req, res) => {
  const { session, passage, index } = context(req, 'scaffold');
  const word = requireString(req.body?.word, 'a word', { max: 60 });
  const sentence = requireString(req.body?.sentence, 'the sentence', { max: 1500 });
  requireSentenceInPassage(passage, sentence);
  const guess = typeof req.body?.guess === 'string' && req.body.guess.trim() ? req.body.guess.trim().slice(0, 300) : null;

  const chunks = chunksForSentence(index, sentence);
  const out = await generateJSON(P.vocabPrompt({ word, sentence, chunks, guess }));

  const verdict = ['correct', 'close', 'incorrect'].includes(out.guessVerdict) && guess ? out.guessVerdict : 'none';
  const details = {
    word: str(out.word, 60) || word,
    baseForm: str(out.baseForm, 60),
    partOfSpeech: str(out.partOfSpeech, 40),
    pronunciation: str(out.pronunciation, 80),
    ipa: str(out.ipa, 80),
    simplerWord: studentText(out.simplerWord, 120),
    simpleDefinition: studentText(out.simpleDefinition, 400),
    meaningHere: studentText(out.meaningHere, 400),
    example: studentText(out.example, 400),
  };
  const lookup = {
    id: newId('v'),
    sessionId: session.id,
    word,
    sentence,
    guess,
    attemptedFirst: Boolean(guess),
    details, // kept for the study guide's vocabulary table
    arabic: str(out.arabicHint, 200),
    arabicShown: false,
    createdAt: now(),
  };
  db().lookups.push(lookup);
  logEvent(session, 'vocab_lookup', { word, attemptedFirst: lookup.attemptedFirst, guessVerdict: verdict });

  res.json({
    lookupId: lookup.id,
    ...details,
    contextClue: studentText(out.contextClue, 300),
    guessVerdict: verdict,
    guessFeedback: guess ? studentText(out.guessFeedback, 400) : '',
    hasArabic: Boolean(lookup.arabic),
    chunkIds: validIds(out.chunkIds, index).length ? validIds(out.chunkIds, index) : chunks.map((c) => c.id),
  });
}));

/** Reveal the Arabic hint for a lookup (only now does it leave the server). */
router.post('/vocab/:lookupId/arabic', wrap(async (req, res) => {
  const lookup = db().lookups.find((l) => l.id === req.params.lookupId);
  if (!lookup) throw new AppError(404, 'That word lookup was not found.');
  const session = requireReading(lookup.sessionId, 'scaffold');
  if (!lookup.arabicShown) {
    lookup.arabicShown = true;
    logEvent(session, 'arabic_hint', { word: lookup.word, attemptedFirst: lookup.attemptedFirst });
  }
  res.json({ arabic: lookup.arabic || 'لا يوجد تلميح عربي لهذه الكلمة.' });
}));

/* =====================================================================
 * EASY ENGLISH: rewrite one paragraph at B1 or A2 level (CEFR mediation:
 * meaning made easier through simplification and synonyms). The student
 * then rereads the original; the request is logged as help.
 * Results are cached per passage, paragraph and level (one AI call each).
 * ===================================================================== */
export const LEVELS = ['B1', 'A2'];

router.post('/simplify', wrap(async (req, res) => {
  const session = requireReading(requireString(req.body?.sessionId, 'a session id', { max: 64 }), 'scaffold');
  const passage = getPassage(session.passageId);
  const level = LEVELS.includes(req.body?.level) ? req.body.level : 'B1';
  const sections = sectionize(splitParagraphs(passage.text));
  const i = Number(req.body?.section);
  if (!Number.isInteger(i) || i < 0 || i >= sections.length) throw new AppError(400, 'Please choose a section of the text.');
  const sec = sections[i];

  if (!passage.simplified || passage.simplified.text !== passage.text || passage.simplified.v !== 2) {
    passage.simplified = { text: passage.text, v: 2, items: {} };
  }
  const key = `${level}:${i}`;
  let item = passage.simplified.items[key];
  if (!item) {
    checkStudentRate(session.code);
    const index = indexFor(passage);
    const chunks = index.chunks.filter((c) => c.paragraph >= sec.paraStart + 1 && c.paragraph <= sec.paraEnd + 1);
    const out = await generateJSON({ ...P.simplifyPrompt({ paragraph: sec.text, level }), timeoutMs: 60_000 });
    const simplified = studentText(out.simplified, 6000);
    if (!simplified) throw new AppError(502, 'The AI could not simplify this paragraph. Please try again.');
    item = {
      simplified,
      replacements: arr(out.replacements).map((r) => ({ original: str(r?.original, 80), simple: studentText(r?.simple, 80) }))
        .filter((r) => r.original && r.simple && r.original.toLowerCase() !== r.simple.toLowerCase()).slice(0, 12),
      chunkIds: chunks.map((c) => c.id),
    };
    passage.simplified.items[key] = item;
    save();
  }
  logEvent(session, 'simplify_paragraph', { section: i + 1, paragraphs: `${sec.paraStart + 1}-${sec.paraEnd + 1}`, level, attemptedFirst: false });
  res.json({ section: i, paraStart: sec.paraStart, paraEnd: sec.paraEnd, original: sec.text, level, ...item });
}));

/* =====================================================================
 * PRACTICE ONLY: summary of the whole text in easy English (B1/A2).
 * Not available in the study, where students write their own summary first
 * (Study guide), so the research comparison is not affected. Cached per level.
 * ===================================================================== */
router.post('/easy-summary', wrap(async (req, res) => {
  const session = requireReading(requireString(req.body?.sessionId, 'a session id', { max: 64 }), 'scaffold');
  if (!session.practice) {
    throw new AppError(403, 'In the study, write your own summary first in the Study guide, then compare it with the AI.');
  }
  const passage = getPassage(session.passageId);
  const level = LEVELS.includes(req.body?.level) ? req.body.level : 'B1';
  if (!passage.easySummary || passage.easySummary.text !== passage.text) passage.easySummary = { text: passage.text, items: {} };
  let item = passage.easySummary.items[level];
  if (!item) {
    checkStudentRate(session.code);
    const index = indexFor(passage);
    const out = await generateJSON({ ...P.easySummaryPrompt({ chunks: index.chunks, level }), timeoutMs: 60_000 });
    item = {
      generalIdea: studentText(out.generalIdea, 800),
      mainIdeas: arr(out.mainIdeas).slice(0, 8).map((m) => ({
        idea: studentText(m?.idea, 400),
        subIdeas: arr(m?.subIdeas).map((s) => studentText(s, 300)).filter(Boolean).slice(0, 4),
        chunkIds: validIds(m?.chunkIds, index),
      })).filter((m) => m.idea),
    };
    if (!item.generalIdea && !item.mainIdeas.length) throw new AppError(502, 'The AI could not summarise this text. Please try again.');
    passage.easySummary.items[level] = item;
    save();
  }
  logEvent(session, 'easy_summary', { level, attemptedFirst: false });
  res.json({ level, ...item });
}));

/* =====================================================================
 * HARD WORDS: highlight words students are likely to find hard (academic or
 * hard to pronounce). Only the words are returned, never their meaning:
 * the student still taps a word and guesses first. Cached per passage.
 * ===================================================================== */
router.post('/hard-words', wrap(async (req, res) => {
  const session = requireReading(requireString(req.body?.sessionId, 'a session id', { max: 64 }), 'scaffold');
  const passage = getPassage(session.passageId);
  if (!passage.hardWords || passage.hardWords.text !== passage.text) {
    checkStudentRate(session.code);
    const index = indexFor(passage);
    const out = await generateJSON(P.hardWordsPrompt({ chunks: index.chunks }));
    const lower = passage.text.toLowerCase();
    const seen = new Set();
    const list = arr(out.words)
      .map((w) => ({ word: str(w?.word, 40), reason: ['academic', 'pronunciation', 'both'].includes(w?.reason) ? w.reason : 'academic' }))
      // keep only single words that really occur in the passage
      .filter((w) => /^[A-Za-z][A-Za-z'’-]*$/.test(w.word) && new RegExp(`\\b${w.word.replace(/[-'’]/g, '.')}\\b`, 'i').test(lower))
      .filter((w) => !seen.has(w.word.toLowerCase()) && seen.add(w.word.toLowerCase()))
      .slice(0, 15);
    passage.hardWords = { text: passage.text, words: list, at: now() };
    save();
  }
  logEvent(session, 'hard_words_shown', { count: passage.hardWords.words.length });
  res.json({ words: passage.hardWords.words });
}));

/* =====================================================================
 * STUDY GUIDE: the student writes the general idea and main/sub-ideas FIRST;
 * only then can they compare with the AI's version (with sources + feedback).
 * ===================================================================== */
export function cleanGuide(body) {
  const generalIdea = typeof body?.generalIdea === 'string' ? body.generalIdea.trim().slice(0, 1200) : '';
  const mainIdeas = arr(body?.mainIdeas).slice(0, 10).map((m) => ({
    idea: typeof m?.idea === 'string' ? m.idea.trim().slice(0, 500) : '',
    subIdeas: arr(m?.subIdeas).map((s) => (typeof s === 'string' ? s.trim().slice(0, 400) : '')).filter(Boolean).slice(0, 8),
  })).filter((m) => m.idea || m.subIdeas.length);
  return { generalIdea, mainIdeas };
}

const countAnyWords = (t) => (t.match(/[\p{L}\p{N}]+/gu) || []).length; // works for English and Arabic

router.post('/guide', wrap(async (req, res) => {
  const { session, index } = context(req, 'scaffold');
  const student = cleanGuide(req.body);
  if (countAnyWords(student.generalIdea) < 8) {
    throw new AppError(400, 'First write the general idea in your own words (at least one full sentence).');
  }
  if (!student.mainIdeas.some((m) => countAnyWords(m.idea) >= 3)) {
    throw new AppError(400, 'First write at least one main idea in your own words.');
  }
  const level = LEVELS.includes(req.body?.level) ? req.body.level : 'B1';
  const out = await generateJSON(P.guidePrompt({ chunks: index.chunks, student, level }));
  const ai = {
    generalIdea: studentText(out.generalIdea, 800),
    mainIdeas: arr(out.mainIdeas).slice(0, 8).map((m) => ({
      idea: studentText(m?.idea, 400),
      subIdeas: arr(m?.subIdeas).map((s) => studentText(s, 300)).filter(Boolean).slice(0, 6),
      chunkIds: validIds(m?.chunkIds, index),
    })).filter((m) => m.idea),
  };
  const f = out.feedback || {};
  const list = (v) => arr(v).map((s) => studentText(s, 300)).filter(Boolean).slice(0, 8);
  const feedback = { generalIdea: studentText(f.generalIdea, 600), covered: list(f.covered), missing: list(f.missing), notSupported: list(f.notSupported) };

  session.guide = { student, ai, feedback, comparedAt: now(), updatedAt: now() };
  logEvent(session, 'study_guide_compare', {
    attemptedFirst: true, mainIdeas: student.mainIdeas.length, covered: feedback.covered.length, missing: feedback.missing.length,
  });
  res.json(session.guide);
}));

/* =====================================================================
 * 5. SOCRATIC MODE
 * start -> (attempt | hint)* -> reveal
 * Reveal is allowed only after >= 1 attempt AND >= 1 hint
 * (or once the student has already answered correctly).
 * ===================================================================== */
const HINT_NAMES = ['nudge', 'clue', 'explanation'];
const DEEP = new Set(['main_claim', 'gist', 'inference']);

function getThread(id) {
  const t = db().threads.find((x) => x.id === id);
  if (!t) throw new AppError(404, 'That question thread was not found.');
  return t;
}

const canReveal = (t) => t.solved || (t.attempts.length >= 1 && t.hintLevel >= 1);

function threadView(t) {
  return {
    threadId: t.id,
    question: t.question,
    questionType: t.plan.questionType,
    deep: DEEP.has(t.plan.questionType),
    guidingQuestion: t.plan.guidingQuestion,
    attempts: t.attempts.map(({ text, verdict, feedback, followUpQuestion }) => ({ text, verdict, feedback, followUpQuestion })),
    hints: t.plan.hints.slice(0, t.hintLevel).map((h, i) => ({ level: i + 1, name: HINT_NAMES[i], text: h })),
    hintLevel: t.hintLevel,
    maxHints: t.plan.hints.length,
    solved: t.solved,
    canReveal: canReveal(t),
    revealed: t.revealed ? { answer: t.plan.answer, evidenceQuote: t.plan.evidenceQuote, chunkIds: t.plan.evidenceChunkIds } : null,
  };
}

/** Context for a thread action (session must still be reading). */
function threadContext(req) {
  const t = getThread(req.params.threadId);
  const session = requireReading(t.sessionId, 'scaffold');
  return { t, session };
}

router.post('/socratic/start', wrap(async (req, res) => {
  const { session, index } = context(req, 'scaffold');
  const question = requireString(req.body?.question, 'a question', { min: 3, max: 500 });
  const { chunks, mode } = retrieve(index, question, { k: 3 });
  const out = await generateJSON(P.socraticPlanPrompt({ question, chunks }));

  const inPassage = out.inPassage !== false;
  const plan = {
    inPassage,
    questionType: ['main_claim', 'gist', 'inference', 'detail', 'vocab', 'pronoun', 'noun_phrase'].includes(out.questionType) ? out.questionType : 'other',
    guidingQuestion: studentText(out.guidingQuestion, 500),
    hints: arr(out.hints).map((h) => studentText(h, 800)).filter(Boolean).slice(0, 3),
    answer: studentText(out.answer, 1200),
    evidenceQuote: str(out.evidenceQuote, 600),
    evidenceChunkIds: validIds(out.evidenceChunkIds, index),
  };
  if (!plan.evidenceChunkIds.length) plan.evidenceChunkIds = chunks.map((c) => c.id);

  logEvent(session, 'socratic_question', { question: question.slice(0, 300), questionType: plan.questionType, inPassage, retrieval: mode });

  if (!inPassage || !plan.guidingQuestion || !plan.hints.length) {
    return res.json({
      inPassage: false,
      message: studentText(out.notInPassageMessage, 600) || 'The passage does not answer this question. Try asking about what the passage says.',
    });
  }

  const thread = {
    id: newId('t'), sessionId: session.id, question, plan,
    attempts: [], hintLevel: 0, solved: false, revealed: false, createdAt: now(),
  };
  db().threads.push(thread);
  save();
  res.json({ inPassage: true, ...threadView(thread) });
}));

router.post('/socratic/:threadId/attempt', wrap(async (req, res) => {
  const { t, session } = threadContext(req);
  checkStudentRate(session.code);
  if (t.revealed || t.solved) return res.json(threadView(t));
  const attempt = requireString(req.body?.text, 'your answer', { min: 2, max: 1000 });
  const passage = getPassage(session.passageId);
  const index = indexFor(passage);
  const chunks = index.chunks.filter((c) => t.plan.evidenceChunkIds.includes(c.id));
  const out = await generateJSON(P.socraticCheckPrompt({ question: t.question, plan: t.plan, attempt, chunks }));

  const verdict = ['correct', 'partial', 'incorrect'].includes(out.verdict) ? out.verdict : 'partial';
  t.attempts.push({
    text: attempt, verdict, feedback: studentText(out.feedback, 600),
    followUpQuestion: verdict === 'correct' ? '' : studentText(out.followUpQuestion, 500), at: now(), hintLevelAtAttempt: t.hintLevel,
  });
  if (verdict === 'correct') t.solved = true;
  logEvent(session, 'socratic_attempt', { threadId: t.id, n: t.attempts.length, verdict, hintLevel: t.hintLevel, questionType: t.plan.questionType });
  res.json(threadView(t));
}));

router.post('/socratic/:threadId/hint', wrap(async (req, res) => {
  const { t, session } = threadContext(req);
  if (t.hintLevel >= t.plan.hints.length) throw new AppError(400, 'You have seen all the hints. Try an answer, or reveal the answer.');
  t.hintLevel += 1;
  logEvent(session, 'socratic_hint', {
    threadId: t.id, level: t.hintLevel, name: HINT_NAMES[t.hintLevel - 1],
    attemptedFirst: t.attempts.length > 0, questionType: t.plan.questionType,
  });
  res.json(threadView(t));
}));

router.post('/socratic/:threadId/reveal', wrap(async (req, res) => {
  const { t, session } = threadContext(req);
  if (!canReveal(t)) {
    throw new AppError(403, t.attempts.length
      ? 'Use at least one hint before the answer is shown.'
      : 'Try answering first. Then use at least one hint before the answer is shown.');
  }
  if (!t.revealed) {
    t.revealed = true;
    logEvent(session, 'socratic_reveal', {
      threadId: t.id, attemptsBeforeReveal: t.attempts.length, hintLevel: t.hintLevel,
      solved: t.solved, attemptedFirst: true, questionType: t.plan.questionType,
    });
  }
  res.json(threadView(t));
}));

/* =====================================================================
 * 6. CRITICAL THINKING: student's response to an AI explanation
 * body: { sessionId, source: 'split'|'vocab'|'socratic'|'summary'|'translate', refId,
 *         agreement: 'agree'|'partly'|'disagree', evidence: string }
 * ===================================================================== */
router.post('/critical', wrap(async (req, res) => {
  const session = requireReading(requireString(req.body?.sessionId, 'a session id', { max: 64 }));
  const agreement = req.body?.agreement;
  if (!['agree', 'partly', 'disagree'].includes(agreement)) throw new AppError(400, 'Please choose agree, partly or disagree.');
  const evidence = requireString(req.body?.evidence, 'where in the text the evidence is', { min: 3, max: 1000 });
  const source = str(req.body?.source, 20);
  logEvent(session, 'critical_response', {
    source, refId: str(req.body?.refId, 40), agreement, evidence: evidence.slice(0, 500),
    evidenceInText: norm(getPassage(session.passageId).text).toLowerCase().includes(norm(evidence).toLowerCase()),
  });
  res.json({ ok: true });
}));

/** "Check the AI": return source chunks by ID (both groups). */
router.post('/source', wrap(async (req, res) => {
  const session = getSession(requireString(req.body?.sessionId, 'a session id', { max: 64 }));
  const index = indexFor(getPassage(session.passageId));
  const ids = new Set(arr(req.body?.chunkIds).map(String));
  const chunks = index.chunks.filter((c) => ids.has(c.id));
  logEvent(session, 'check_ai', { source: str(req.body?.source, 20), chunkIds: [...ids].slice(0, 20) });
  res.json({ chunks });
}));

/* =====================================================================
 * STANDARD AI (comparison group): plain summary + translation, no scaffolding
 * ===================================================================== */
router.post('/standard/summary', wrap(async (req, res) => {
  const { session, index } = context(req, 'standard');
  const out = await generateJSON(P.standardSummaryPrompt({ chunks: index.chunks }));
  logEvent(session, 'standard_summary', { attemptedFirst: false });
  const ids = validIds(out.chunkIds, index);
  res.json({ summary: studentText(out.summary, 3000), chunkIds: ids.length ? ids : index.chunks.map((c) => c.id) });
}));

router.post('/standard/translate', wrap(async (req, res) => {
  const { session, passage, index } = context(req, 'standard');
  const text = requireString(req.body?.text, 'text to translate', { max: 2500 });
  if (!norm(passage.text).includes(norm(text))) throw new AppError(400, 'Please choose text from the passage to translate.');
  const own = chunkContaining(index, text);
  // Neighbouring text helps the translator resolve pronouns ("Their" -> algorithms).
  const i = own ? index.chunks.indexOf(own) : -1;
  const surrounding = i >= 0 ? [index.chunks[i - 1], own].filter(Boolean).map((c) => c.text).join(' ') : '';
  const out = await generateJSON(P.standardTranslatePrompt({ text, context: surrounding }));
  logEvent(session, 'standard_translate', { attemptedFirst: false, chars: text.length });
  res.json({ translation: str(out.translation, 6000), chunkIds: own ? [own.id] : [] });
}));

export default router;
