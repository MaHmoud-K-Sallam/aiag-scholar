/**
 * Teacher area (protected by TEACHER_PIN from .env, sent as the x-teacher-pin header).
 *
 *  Passage library: list / create / update / delete, AI-drafted tests (teacher reviews and edits).
 *  Dashboard: per-student and per-group results, item difficulty, strategies, indices, tests.
 *  CSV export: sessions (one row per student x passage) and the raw event log.
 */
import { Router } from 'express';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { db, save, newId, now } from '../db.js';
import { AppError, wrap, requireString } from '../errors.js';
import { generateJSON, checkStudentRate } from '../gemini.js';
import { testDraftPrompt } from '../prompts.js';
import { sessionMetrics } from '../metrics.js';
import { pairedSummary, mean, sd, welchTTest } from '../stats.js';
import { SAMPLE_ID } from '../data/samplePassage.js';
import { isPublic, pinIsWeak, pinBlocked, pinFailed } from '../security.js';
import { QUESTION_TYPES, STRATEGIES } from '../../shared/instruments.js';
import { splitParagraphs, countWords } from '../../shared/text.js';

const router = Router();

/* ---------------- auth ---------------- */
function pinOk(pin) {
  const a = Buffer.from(String(pin || ''));
  const b = Buffer.from(config.teacherPin);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * PIN check for every teacher request. On a public host the teacher area stays
 * disabled until a strong PIN is set, and an IP is blocked for 15 minutes after
 * 10 wrong PINs (protects student data from guessing).
 */
function checkPin(req, pin) {
  if (isPublic() && pinIsWeak()) {
    throw new AppError(503, 'The teacher area is disabled: set a strong TEACHER_PIN (at least 8 characters) on the server first.');
  }
  if (pinBlocked(req)) throw new AppError(429, 'Too many wrong PINs. Please wait 15 minutes.');
  if (!pinOk(pin)) { pinFailed(req); throw new AppError(401, pin ? 'Wrong PIN.' : 'Teacher PIN required.'); }
}

router.post('/login', wrap(async (req, res) => {
  checkPin(req, req.body?.pin);
  res.json({ ok: true, defaultPin: config.teacherPin === 'change-me' });
}));

router.use((req, _res, next) => {
  try { checkPin(req, req.get('x-teacher-pin')); next(); } catch (e) { next(e); }
});

/* ---------------- passages ---------------- */
const getPassage = (id) => {
  const p = db().passages.find((x) => x.id === id && !x.practice);
  if (!p) throw new AppError(404, 'Passage not found.');
  return p;
};

/** Validate and normalise a test (array of MC items). Ids follow position: pre-1, post-3... */
export function cleanTest(items, phase) {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 30).map((q, i) => {
    const n = i + 1;
    if (!QUESTION_TYPES[q?.type]) throw new AppError(400, `${phase} item ${n}: choose a question type.`);
    const stem = typeof q.stem === 'string' ? q.stem.trim() : '';
    if (!stem) throw new AppError(400, `${phase} item ${n}: the question text is empty.`);
    if (!Array.isArray(q.options) || q.options.length !== 4 || q.options.some((o) => typeof o !== 'string' || !o.trim())) {
      throw new AppError(400, `${phase} item ${n}: needs exactly 4 non-empty options.`);
    }
    const answer = Number(q.answer);
    if (!Number.isInteger(answer) || answer < 0 || answer > 3) throw new AppError(400, `${phase} item ${n}: mark the correct option.`);
    return { id: `${phase}-${n}`, type: q.type, stem: stem.slice(0, 600), options: q.options.map((o) => o.trim().slice(0, 300)), answer };
  });
}

/**
 * Models tend to put the correct answer in the same few positions. Re-place each
 * item's correct option so A-D are used about equally, in a random order.
 */
export function balanceAnswers(items) {
  const positions = items.map((_, i) => i % 4);
  for (let i = positions.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [positions[i], positions[j]] = [positions[j], positions[i]];
  }
  return items.map((q, i) => {
    const correct = q.options[q.answer];
    const options = q.options.filter((_, k) => k !== q.answer);
    options.splice(positions[i], 0, correct);
    return { ...q, options, answer: positions[i] };
  });
}

const summaryOf = (p) => ({
  ...p,
  wordCount: countWords(p.text),
  sessions: db().sessions.filter((s) => s.passageId === p.id).length,
});

router.get('/passages', wrap(async (_req, res) => res.json(db().passages.filter((p) => !p.practice).map(summaryOf))));

router.post('/passages', wrap(async (req, res) => {
  const title = requireString(req.body?.title, 'a title', { max: 200 });
  const text = requireString(req.body?.text, 'the passage text', { min: 200, max: 20000 });
  const p = {
    id: newId('p'), title, level: ['B2', 'C1', 'C2'].includes(req.body?.level) ? req.body.level : 'C1',
    text, tests: { pre: [], post: [] }, status: 'draft', createdAt: now(), updatedAt: now(),
  };
  db().passages.push(p);
  save();
  res.status(201).json(summaryOf(p));
}));

router.put('/passages/:id', wrap(async (req, res) => {
  const p = getPassage(req.params.id);
  const b = req.body || {};
  if (b.title !== undefined) p.title = requireString(b.title, 'a title', { max: 200 });
  if (b.level !== undefined) p.level = ['B2', 'C1', 'C2'].includes(b.level) ? b.level : p.level;
  if (b.text !== undefined) p.text = requireString(b.text, 'the passage text', { min: 200, max: 20000 });
  if (b.tests !== undefined) p.tests = { pre: cleanTest(b.tests?.pre, 'pre'), post: cleanTest(b.tests?.post, 'post') };
  if (b.status !== undefined) {
    if (!['draft', 'ready'].includes(b.status)) throw new AppError(400, 'Unknown status.');
    if (b.status === 'ready' && !p.tests?.pre?.length) throw new AppError(400, 'Add a pre-test before making the passage available to students.');
    p.status = b.status;
  }
  p.updatedAt = now();
  save();
  res.json(summaryOf(p));
}));

router.delete('/passages/:id', wrap(async (req, res) => {
  const list = db().passages;
  const i = list.findIndex((p) => p.id === req.params.id);
  if (i < 0) throw new AppError(404, 'Passage not found.');
  if (list[i].id === SAMPLE_ID) db().meta.sampleRemoved = true;
  list.splice(i, 1);
  save();
  res.json({ ok: true });
}));

/** AI drafts two parallel 10-item tests. Saved as the passage's tests but status stays draft. */
router.post('/passages/:id/generate-tests', wrap(async (req, res) => {
  const p = getPassage(req.params.id);
  checkStudentRate('teacher');
  const numbered = splitParagraphs(p.text).map((para, i) => `[Paragraph ${i + 1}] ${para}`).join('\n\n');
  // Full model thinking here: test quality matters more than speed for the teacher.
  const out = await generateJSON({ ...testDraftPrompt({ title: p.title, text: numbered }), temperature: 0.5, thinking: null, timeoutMs: 150_000 });
  let tests;
  try {
    tests = { pre: balanceAnswers(cleanTest(out.pre, 'pre')), post: balanceAnswers(cleanTest(out.post, 'post')) };
  } catch (e) {
    throw new AppError(502, `The AI draft was incomplete (${e.message}). Please click "Generate" again.`);
  }
  if (tests.pre.length < 5) throw new AppError(502, 'The AI draft was too short. Please try again.');
  p.tests = tests;
  p.status = 'draft';
  p.updatedAt = now();
  save();
  res.json(summaryOf(p));
}));

/* ---------------- dashboard ---------------- */
const GROUPS = ['scaffold', 'standard'];
const round = (x, d = 2) => (x == null || Number.isNaN(x) ? null : Math.round(x * 10 ** d) / 10 ** d);

function selectSessions(passageId) {
  // Practice sessions (students' own texts) are never part of the study data.
  return db().sessions.filter((s) => !s.practice && (!passageId || s.passageId === passageId));
}

function rowFor(s) {
  return {
    sessionId: s.id, code: s.code, group: s.group, passageId: s.passageId,
    passageTitle: db().passages.find((p) => p.id === s.passageId)?.title || '(deleted passage)',
    stage: s.stage, createdAt: s.createdAt,
    confidencePre: s.confidencePre ?? null, confidencePost: s.confidencePost ?? null,
    effortPre: s.effortPre ?? null, effortPost: s.effortPost ?? null,
    helpfulness: s.helpfulness ?? null, mostHelpful: s.mostHelpful || '',
    strategies: s.strategies || null,
    summary: s.summary?.text || '', summaryCopiedRatio: s.summary?.copiedRatio ?? null,
    postParallel: s.post?.parallel ?? null,
    ...sessionMetrics(s),
  };
}

/** Group statistics: scores, effort, confidence (paired), indices, change counts. */
function groupStats(rows) {
  const paired = (a, b) => {
    const r = rows.filter((x) => x[a] != null && x[b] != null);
    return pairedSummary(r.map((x) => x[a]), r.map((x) => x[b]));
  };
  const val = (k) => rows.map((r) => r[k]).filter((v) => v != null);
  const desc = (k) => ({ n: val(k).length, mean: round(mean(val(k))), sd: round(sd(val(k))) });
  const scored = rows.filter((r) => r.scoreChange != null);
  // Subgroups by starting level, as in the study (Table 4: began with 8 or more / 7 or less).
  const band = (test) => {
    const r = scored.filter((x) => test(x.preScore));
    return { n: r.length, pre: round(mean(r.map((x) => x.preScore))), post: round(mean(r.map((x) => x.postScore))) };
  };
  const byChange = [...scored].sort((a, b) => a.scoreChange - b.scoreChange);
  const fmtMove = (r) => (r ? { code: r.code, pre: r.preScore, post: r.postScore, change: r.scoreChange } : null);
  return {
    sessions: rows.length,
    completed: rows.filter((r) => r.stage === 'done').length,
    score: paired('preScore', 'postScore'),
    effort: paired('effortPre', 'effortPost'),
    confidence: paired('confidencePre', 'confidencePost'),
    changeCounts: {
      gain: scored.filter((r) => r.scoreChange > 0).length,
      drop: scored.filter((r) => r.scoreChange < 0).length,
      noChange: scored.filter((r) => r.scoreChange === 0).length,
    },
    startBands: { high: band((p) => p >= 8), low: band((p) => p <= 7) },
    largestGain: byChange.length && byChange.at(-1).scoreChange > 0 ? fmtMove(byChange.at(-1)) : null,
    largestDrop: byChange.length && byChange[0].scoreChange < 0 ? fmtMove(byChange[0]) : null,
    helpfulness: desc('helpfulness'),
    offloadingIndex: desc('offloadingIndex'),
    scaffoldIndex: desc('scaffoldIndex'),
    hintsUsed: desc('hintsUsed'),
    attemptsBeforeReveal: desc('attemptsBeforeReveal'),
    wordsLookedUp: desc('wordsLookedUp'),
    arabicHints: desc('arabicHints'),
    sentencesSplit: desc('sentencesSplit'),
    strategies: Object.fromEntries(STRATEGIES.map(({ key }) => [key, {
      yes: rows.filter((r) => r.strategies?.[key] === true).length,
      answered: rows.filter((r) => r.strategies && typeof r.strategies[key] === 'boolean').length,
    }])),
  };
}

/** Per-question % correct, per group, for one passage; flags the hardest item(s). */
function itemStats(passage, sessions) {
  const result = {};
  for (const phase of ['pre', 'post']) {
    const items = passage.tests?.[phase]?.length ? passage.tests[phase] : [];
    const rows = items.map((q) => {
      const byGroup = {};
      for (const g of [...GROUPS, 'all']) {
        const taken = sessions.filter((s) => (g === 'all' || s.group === g) && s[phase]?.correct && q.id in s[phase].correct);
        const correct = taken.filter((s) => s[phase].correct[q.id]).length;
        byGroup[g] = { n: taken.length, correct, pct: taken.length ? round((100 * correct) / taken.length, 1) : null };
      }
      return { id: q.id, type: q.type, typeLabel: QUESTION_TYPES[q.type], stem: q.stem, ...byGroup };
    });
    const pcts = rows.map((r) => r.all.pct).filter((v) => v != null);
    const min = pcts.length ? Math.min(...pcts) : null;
    const max = pcts.length ? Math.max(...pcts) : null;
    // Only flag when items actually differ (if all tie, nothing is "hardest").
    rows.forEach((r) => { r.hardest = min != null && min < max && r.all.pct === min; });
    result[phase] = rows;
  }
  // Accuracy by question type (pre vs post), per group
  const byType = Object.entries(QUESTION_TYPES).map(([type, label]) => {
    const row = { type, label };
    for (const g of [...GROUPS, 'all']) {
      for (const phase of ['pre', 'post']) {
        let n = 0, c = 0;
        for (const s of sessions) {
          if ((g !== 'all' && s.group !== g) || !s[phase]?.correct) continue;
          for (const [id, ok] of Object.entries(s[phase].correct)) {
            if (s[phase].types?.[id] === type) { n++; if (ok) c++; }
          }
        }
        row[`${g}_${phase}`] = n ? round((100 * c) / n, 1) : null;
      }
    }
    return row;
  });
  return { ...result, byType };
}

router.get('/dashboard', wrap(async (req, res) => {
  const passageId = typeof req.query.passageId === 'string' && req.query.passageId ? req.query.passageId : null;
  // Optional supplementary analysis from the study (section 3.6): leave out students who scored 0 on the pre-test.
  const excludeZeroPre = req.query.excludeZeroPre === '1';
  const sessions = selectSessions(passageId);
  const allRows = sessions.map(rowFor);
  const excluded = excludeZeroPre ? allRows.filter((r) => r.preScore === 0) : [];
  const rows = allRows.filter((r) => !excluded.includes(r));
  const statRows = (g) => rows.filter((r) => r.group === g);
  const passage = passageId ? db().passages.find((p) => p.id === passageId) : null;
  const changes = (g) => statRows(g).filter((r) => r.scoreChange != null).map((r) => r.scoreChange);
  const minN = 5;
  const [ca, cb] = [changes('scaffold'), changes('standard')];
  res.json({
    passages: db().passages.filter((p) => !p.practice).map((p) => ({ id: p.id, title: p.title })),
    passageId,
    excludeZeroPre,
    excludedCodes: excluded.map((r) => r.code),
    rows: allRows.map((r) => ({ ...r, excluded: excluded.includes(r) })),
    groups: Object.fromEntries([...GROUPS.map((g) => [g, groupStats(statRows(g))]), ['all', groupStats(rows)]]),
    // Between-group comparison of score change (listed as missing in the study's limits, section 5.3).
    groupComparison: ca.length >= minN && cb.length >= minN
      ? { measure: 'score change (post - pre)', ...welchTTest(ca, cb) }
      : { note: `Needs n ≥ ${minN} completed students in each group (scaffold ${ca.length}, standard ${cb.length}).` },
    items: passage ? itemStats(passage, sessions.filter((s) => !excluded.some((r) => r.sessionId === s.id))) : null,
    note: 'Small samples limit conclusions. With fewer than about 20-30 students per group, p-values are unstable and a non-significant result does not show that there is no effect. Treat these results as exploratory.',
    generatedAt: now(),
  });
}));

/* ---------------- CSV export ---------------- */
function toCsv(header, rows) {
  const esc = (v) => {
    if (v == null) return '';
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // BOM so Excel opens UTF-8 (Arabic) correctly
  return '﻿' + [header.join(','), ...rows.map((r) => header.map((h) => esc(r[h])).join(','))].join('\r\n');
}

function sendCsv(res, name, csv) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(csv);
}

router.get('/export/sessions.csv', wrap(async (req, res) => {
  const passageId = req.query.passageId || null;
  const sessions = selectSessions(passageId);
  const itemIds = { pre: new Set(), post: new Set() };
  sessions.forEach((s) => ['pre', 'post'].forEach((ph) => Object.keys(s[ph]?.correct || {}).forEach((id) => itemIds[ph].add(id))));
  const sortIds = (set) => [...set].sort((a, b) => Number(a.split('-')[1]) - Number(b.split('-')[1]));
  const preIds = sortIds(itemIds.pre), postIds = sortIds(itemIds.post);

  const rows = sessions.map((s) => {
    const r = rowFor(s);
    const flat = { ...r };
    delete flat.strategies;
    for (const { key } of STRATEGIES) flat[`strategy_${key}`] = r.strategies ? (r.strategies[key] ? 1 : 0) : '';
    for (const id of preIds) flat[`item_${id}`] = s.pre?.correct ? (s.pre.correct[id] ? 1 : 0) : '';
    for (const id of postIds) flat[`item_${id}`] = s.post?.correct ? (s.post.correct[id] ? 1 : 0) : '';
    return flat;
  });
  const header = rows.length ? Object.keys(rows[0]) : ['sessionId'];
  sendCsv(res, `aiag-sessions${passageId ? `-${passageId}` : ''}.csv`, toCsv(header, rows));
}));

router.get('/export/events.csv', wrap(async (req, res) => {
  const passageId = req.query.passageId || null;
  const practiceIds = new Set(db().sessions.filter((s) => s.practice).map((s) => s.id));
  const events = db().events.filter((e) => !practiceIds.has(e.sessionId) && (!passageId || e.passageId === passageId));
  const header = ['id', 'ts', 'code', 'sessionId', 'group', 'passageId', 'type', 'attemptedFirst', 'data'];
  const rows = events.map((e) => ({ ...e, attemptedFirst: e.data?.attemptedFirst ?? '' }));
  sendCsv(res, `aiag-events${passageId ? `-${passageId}` : ''}.csv`, toCsv(header, rows));
}));

export default router;
