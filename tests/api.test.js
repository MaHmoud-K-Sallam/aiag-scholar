/**
 * API tests: the real server + a fake Gemini. One harness for the whole file
 * (server modules are singletons).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startHarness, studentAtReading } from './helpers.js';

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

const LONG = 'A hiring model trained on a decade of successful employees at a firm that seldom promoted women will tend to treat the characteristics of those employees as signs of merit, and it may consequently downgrade applicants whose CVs mention a women\'s sports club or a career break.';

/* ---------------- 1. setup / backend ---------------- */
test('health reports AI configured', async () => {
  const r = await h.api('GET', '/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.aiConfigured, true);
  assert.equal(r.body.teacherArea, 'ready');
  assert.ok(!JSON.stringify(r.body).includes('test-pin'));
});

test('students: consent required, anonymous code, balanced random groups', async () => {
  assert.equal((await h.api('POST', '/students', {})).status, 400);
  const groups = [];
  for (let i = 0; i < 8; i++) {
    const r = await h.api('POST', '/students', { consent: true });
    assert.equal(r.status, 201);
    assert.match(r.body.code, /^SCH-[A-Z2-9]{4}$/);
    groups.push(r.body.group);
  }
  // permuted blocks of 4 -> exactly 4/4 after 8 (if no earlier students in a partial block)
  const sc = groups.filter((g) => g === 'scaffold').length;
  assert.ok(sc >= 2 && sc <= 6, `unbalanced: ${groups}`);
  const resume = await h.api('POST', '/students', { code: groups.length && (await h.api('POST', '/students', { consent: true })).body.code.toLowerCase() });
  assert.equal(resume.body.resumed, true);
  assert.equal((await h.api('POST', '/students', { code: 'SCH-ZZZZ' })).status, 404);
});

/* ---------------- 2. passages + RAG ---------------- */
test('passages: sample listed, structure + chunks, no answer keys', async () => {
  const list = await h.api('GET', '/passages');
  assert.equal(list.body[0].id, 'sample-algorithmic-bias');
  const p = await h.api('GET', '/passages/sample-algorithmic-bias');
  assert.equal(p.body.paragraphs.length, 5);
  assert.ok(p.body.chunks.length >= 5);
  assert.ok(!JSON.stringify(p.body).includes('"answer"'));
});

/* ---------------- 7 (backend). study flow gating ---------------- */
test('study flow: stages enforced, tests have no keys, tools locked before reading', async () => {
  const s = await h.api('POST', '/students', { consent: true });
  const sess = await h.api('POST', '/sessions', { code: s.body.code, passageId: 'sample-algorithmic-bias' });
  const id = sess.body.id;
  assert.equal(sess.body.stage, 'confidence_pre');

  // pre-test before confidence -> 409
  assert.equal((await h.api('GET', `/sessions/${id}/test`)).status, 409);
  assert.equal((await h.api('POST', `/sessions/${id}/confidence`, { value: 9 })).status, 400);
  assert.equal((await h.api('POST', `/sessions/${id}/confidence`, { value: 2 })).body.stage, 'pretest');

  // NO tool access during the pre-test
  const blocked = await h.api('POST', '/ai/split', { sessionId: id, sentence: LONG, attempt: null });
  assert.equal(blocked.status, 403);

  const t = await h.api('GET', `/sessions/${id}/test`);
  assert.equal(t.body.phase, 'pre');
  assert.equal(t.body.items.length, 10);
  assert.ok(t.body.items.every((q) => q.answer === undefined));
  assert.equal((await h.api('POST', `/sessions/${id}/test`, { answers: {} })).status, 400);
  const answers = Object.fromEntries(t.body.items.map((q) => [q.id, 1]));
  const sub = await h.api('POST', `/sessions/${id}/test`, { answers });
  assert.equal(sub.body.stage, 'effort_pre');
  assert.equal(sub.body.pre, undefined, 'scores are not exposed to the student');

  assert.equal((await h.api('POST', `/sessions/${id}/effort`, { value: 4, strategies: { translating: true } })).status, 400);
  const eff = await h.api('POST', `/sessions/${id}/effort`, { value: 4, strategies: { translating: true, breaking: false, rereading: true, guessing: false } });
  assert.equal(eff.body.stage, 'reading');

  // resume returns the same session
  const again = await h.api('POST', '/sessions', { code: s.body.code, passageId: 'sample-algorithmic-bias' });
  assert.equal(again.body.id, id);
});

/* ---------------- 3. sentence splitter ---------------- */
test('splitter: attempt scored against main clause, logged, grounded prompt', async () => {
  const st = await studentAtReading(h, 'scaffold');
  h.reply({
    mainClause: 'A hiring model will tend to treat the characteristics of those employees as signs of merit',
    subject: 'A hiring model', mainVerb: 'will tend to treat',
    parts: [{ text: 'A hiring model', role: 'subject', connector: '', explanation: 'What we talk about.' }],
    connections: 'The second part is a result.',
    references: [{ phrase: 'it', kind: 'pronoun', refersTo: 'the hiring model', chunkId: 'C4' }],
    simpleVersion: ['A hiring model learns from old data.'],
    chunkIds: ['C4', 'C99'],
  });
  const attempt = 'A hiring model will tend to treat the characteristics'.split(' ');
  const r = await h.api('POST', '/ai/split', { sessionId: st.sessionId, sentence: LONG, attempt });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.subject, 'A hiring model');
  assert.deepEqual(r.body.chunkIds, ['C4'], 'unknown chunk IDs are dropped');
  assert.equal(r.body.attemptScore.precision, 1);
  assert.ok(r.body.attemptScore.recall > 0.4 && r.body.attemptScore.recall < 1);

  const prompt = h.lastPrompt().body;
  assert.match(prompt.systemInstruction.parts[0].text, /Use ONLY the passage excerpts/);
  assert.match(prompt.contents[0].parts[0].text, /\[C\d+ \| paragraph 2\]/);
  assert.equal(h.lastPrompt().key, 'test-key');

  // sentence not from the passage is rejected without calling the AI
  const bad = await h.api('POST', '/ai/split', { sessionId: st.sessionId, sentence: 'Cats are nice.', attempt: null });
  assert.equal(bad.status, 400);
});

test('splitter: standard group cannot use scaffold tools', async () => {
  const st = await studentAtReading(h, 'standard');
  const r = await h.api('POST', '/ai/split', { sessionId: st.sessionId, sentence: LONG, attempt: null });
  assert.equal(r.status, 403);
});

/* ---------------- 4. vocabulary ---------------- */
const VOCAB_REPLY = {
  word: 'diffuse', baseForm: 'diffuse', partOfSpeech: 'adjective',
  simpleDefinition: 'spread over a wide area', meaningHere: 'nobody is clearly responsible',
  example: 'The light was soft and diffuse.', contextClue: 'the developer blames the data, the bank blames the vendor',
  guessVerdict: 'close', guessFeedback: 'Good, look at who blames whom.', arabicHint: 'مُشتَّتة', chunkIds: ['C8'],
};
const DIFFUSE_SENT = 'When the rejection is produced by a proprietary model whose inner workings are protected as a trade secret, responsibility becomes diffuse: the developer blames the data, the bank blames the vendor, and the applicant is left with no one to answer.';

test('vocab: guess first, Arabic withheld until requested, saved to word list', async () => {
  const st = await studentAtReading(h, 'scaffold');
  h.reply(VOCAB_REPLY);
  const r = await h.api('POST', '/ai/vocab', { sessionId: st.sessionId, word: 'diffuse', sentence: DIFFUSE_SENT, guess: 'unclear, shared' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.guessVerdict, 'close');
  assert.equal(r.body.hasArabic, true);
  assert.ok(!JSON.stringify(r.body).includes('مُشتَّتة'), 'Arabic must not be in the first response');

  const ar = await h.api('POST', `/ai/vocab/${r.body.lookupId}/arabic`, {});
  assert.equal(ar.body.arabic, 'مُشتَّتة');

  const saved = await h.api('POST', '/words', { sessionId: st.sessionId, word: 'diffuse', definition: r.body.simpleDefinition, sentence: DIFFUSE_SENT, arabic: ar.body.arabic });
  assert.equal(saved.status, 201);
  const dup = await h.api('POST', '/words', { sessionId: st.sessionId, word: 'Diffuse' });
  assert.equal(dup.body.id, saved.body.id, 'no duplicates');
  const list = await h.api('GET', `/words?code=${st.code}`);
  assert.equal(list.body.length, 1);
  assert.equal((await h.api('DELETE', `/words/${saved.body.id}?code=${st.code}`)).status, 200);
});

test('vocab: "I don\'t know" is logged as no attempt; verdict forced to none', async () => {
  const st = await studentAtReading(h, 'scaffold');
  h.reply(VOCAB_REPLY);
  const r = await h.api('POST', '/ai/vocab', { sessionId: st.sessionId, word: 'diffuse', sentence: DIFFUSE_SENT, guess: null });
  assert.equal(r.body.guessVerdict, 'none');
  assert.equal(r.body.guessFeedback, '');
  assert.match(h.lastPrompt().body.contents[0].parts[0].text, /did not guess/);
});

/* ---------------- 5. Socratic mode ---------------- */
const PLAN = {
  inPassage: true, notInPassageMessage: '', questionType: 'main_claim',
  guidingQuestion: 'Which paragraph says what the "more difficult question" is?',
  hints: ['Look at paragraph 4.', 'Notice "not accuracy but ...".', 'The writer contrasts two problems; which one is harder?'],
  answer: 'The real problem is accountability: someone must stay answerable for algorithmic decisions.',
  evidenceQuote: 'concerns not accuracy but accountability', evidenceChunkIds: ['C7'],
};

test('socratic: answer hidden until >=1 attempt AND >=1 hint; hints escalate', async () => {
  const st = await studentAtReading(h, 'scaffold');
  h.reply(PLAN);
  const start = await h.api('POST', '/ai/socratic/start', { sessionId: st.sessionId, question: "What is the writer's main claim?" });
  assert.equal(start.status, 200, JSON.stringify(start.body));
  assert.equal(start.body.deep, true);
  assert.equal(start.body.hints.length, 0);
  assert.ok(!JSON.stringify(start.body).includes('accountability: someone'), 'answer must not leak');
  assert.match(h.lastPrompt().body.contents[0].parts[0].text, /paragraph 5/, 'main-claim question gets the whole passage');

  const tid = start.body.threadId;
  // no attempt, no hint -> reveal refused
  assert.equal((await h.api('POST', `/ai/socratic/${tid}/reveal`, {})).status, 403);
  // hint before attempt is allowed but logged as offloading
  const h1 = await h.api('POST', `/ai/socratic/${tid}/hint`, {});
  assert.equal(h1.body.hints[0].name, 'nudge');
  // hint only -> still refused (needs an attempt)
  assert.equal((await h.api('POST', `/ai/socratic/${tid}/reveal`, {})).status, 403);

  h.reply({ verdict: 'partial', feedback: 'You are on the right paragraph.', followUpQuestion: 'What is contrasted with accuracy?' });
  const a1 = await h.api('POST', `/ai/socratic/${tid}/attempt`, { text: 'It is about accuracy of algorithms' });
  assert.equal(a1.body.attempts[0].verdict, 'partial');
  assert.equal(a1.body.canReveal, true);
  assert.match(h.lastPrompt().body.systemInstruction.parts[0].text, /NEVER reveal the answer/);

  const h2 = await h.api('POST', `/ai/socratic/${tid}/hint`, {});
  const h3 = await h.api('POST', `/ai/socratic/${tid}/hint`, {});
  assert.deepEqual(h3.body.hints.map((x) => x.name), ['nudge', 'clue', 'explanation']);
  assert.equal(h2.body.hintLevel, 2);
  assert.equal((await h.api('POST', `/ai/socratic/${tid}/hint`, {})).status, 400, 'max 3 hints');

  const rev = await h.api('POST', `/ai/socratic/${tid}/reveal`, {});
  assert.equal(rev.status, 200);
  assert.match(rev.body.revealed.answer, /accountability/);
  assert.deepEqual(rev.body.revealed.chunkIds, ['C7']);
});

test('socratic: a correct attempt unlocks the model answer without hints', async () => {
  const st = await studentAtReading(h, 'scaffold');
  h.reply({ ...PLAN, questionType: 'inference' });
  const s = await h.api('POST', '/ai/socratic/start', { sessionId: st.sessionId, question: 'Why does the writer mention a postcode?' });
  h.reply({ verdict: 'correct', feedback: 'Exactly.', followUpQuestion: 'ignored' });
  const a = await h.api('POST', `/ai/socratic/${s.body.threadId}/attempt`, { text: 'Because a postcode can stand in for ethnicity' });
  assert.equal(a.body.solved, true);
  assert.equal(a.body.attempts[0].followUpQuestion, '');
  assert.equal((await h.api('POST', `/ai/socratic/${s.body.threadId}/reveal`, {})).status, 200);
});

test('socratic: question not answered by the passage says so', async () => {
  const st = await studentAtReading(h, 'scaffold');
  h.reply({ inPassage: false, notInPassageMessage: 'The passage does not mention Jordan. It discusses algorithmic bias.', hints: [] });
  const r = await h.api('POST', '/ai/socratic/start', { sessionId: st.sessionId, question: 'What is the capital of Jordan?' });
  assert.equal(r.body.inPassage, false);
  assert.match(r.body.message, /does not mention/);
  assert.equal(r.body.threadId, undefined);
});

/* ---------------- 6. critical thinking ---------------- */
test('critical: response logged with evidence-in-text check; Check the AI returns chunks', async () => {
  const st = await studentAtReading(h, 'scaffold');
  assert.equal((await h.api('POST', '/ai/critical', { sessionId: st.sessionId, agreement: 'maybe', evidence: 'x' })).status, 400);
  const ok = await h.api('POST', '/ai/critical', { sessionId: st.sessionId, source: 'vocab', agreement: 'partly', evidence: 'the bank blames the vendor' });
  assert.equal(ok.status, 200);
  const src = await h.api('POST', '/ai/source', { sessionId: st.sessionId, chunkIds: ['C1', 'C2', 'NOPE'], source: 'split' });
  assert.deepEqual(src.body.chunks.map((c) => c.id), ['C1', 'C2']);
});

test('summary gate: scaffold must write own-words summary; copying is measured', async () => {
  const st = await studentAtReading(h, 'scaffold');
  assert.equal((await h.api('POST', `/sessions/${st.sessionId}/finish-reading`, { summary: 'Too short.' })).status, 400);
  const copied = 'Algorithms now make, or at least shape, decisions that were once reserved for human judgement.';
  const chk = await h.api('POST', `/sessions/${st.sessionId}/check-summary`, { summary: copied });
  assert.ok(chk.body.copiedRatio > 0.9);
  const own = 'The writer thinks computer decisions copy unfair patterns from old data, so a person or company must always be responsible for them.';
  const done = await h.api('POST', `/sessions/${st.sessionId}/finish-reading`, { summary: own });
  assert.equal(done.body.stage, 'posttest');
  assert.ok(done.body.summary.copiedRatio < 0.2);
  // post-test uses the PARALLEL set
  const t = await h.api('GET', `/sessions/${st.sessionId}/test`);
  assert.equal(t.body.phase, 'post');
  assert.equal(t.body.items[0].id, 'post-1');
});

test('standard group: plain summary + translation; no summary gate', async () => {
  const st = await studentAtReading(h, 'standard');
  h.reply({ summary: 'The passage says algorithms can be biased...', chunkIds: ['C1'] });
  const s = await h.api('POST', '/ai/standard/summary', { sessionId: st.sessionId });
  assert.equal(s.status, 200);
  assert.match(s.body.summary, /biased/);
  h.reply({ translation: 'جاذبيتها سهلة الفهم.' });
  const tr = await h.api('POST', '/ai/standard/translate', { sessionId: st.sessionId, text: 'Their appeal is easy to understand.' });
  assert.equal(tr.body.translation, 'جاذبيتها سهلة الفهم.');
  assert.equal((await h.api('POST', '/ai/standard/translate', { sessionId: st.sessionId, text: 'Not in passage.' })).status, 400);
  // scaffold tools blocked for standard group
  assert.equal((await h.api('POST', '/ai/socratic/start', { sessionId: st.sessionId, question: 'What is the main claim?' })).status, 403);
  const fin = await h.api('POST', `/sessions/${st.sessionId}/finish-reading`, {});
  assert.equal(fin.body.stage, 'posttest');
});

/* ---------------- 8 + 9. logging indices, dashboard, CSV ---------------- */
test('offloading vs scaffold index from logged help requests', async () => {
  const st = await studentAtReading(h, 'scaffold');
  // 1 lookup with guess (scaffold), 1 without (offloading), Arabic after guess (scaffold)
  h.reply(VOCAB_REPLY);
  const v = await h.api('POST', '/ai/vocab', { sessionId: st.sessionId, word: 'diffuse', sentence: DIFFUSE_SENT, guess: 'spread' });
  await h.api('POST', `/ai/vocab/${v.body.lookupId}/arabic`, {});
  h.reply(VOCAB_REPLY);
  await h.api('POST', '/ai/vocab', { sessionId: st.sessionId, word: 'proprietary', sentence: DIFFUSE_SENT, guess: '' });
  await h.api('POST', `/sessions/${st.sessionId}/finish-reading`, { summary: 'Computer systems learn unfair patterns from old data, so people must stay responsible for every decision.' });
  const t = await h.api('GET', `/sessions/${st.sessionId}/test`);
  await h.api('POST', `/sessions/${st.sessionId}/test`, { answers: Object.fromEntries(t.body.items.map((q) => [q.id, 0])) });
  const done = await h.api('POST', `/sessions/${st.sessionId}/survey`, { effort: 2, helpfulness: 5, confidence: 4, mostHelpful: 'Socratic hints' });
  assert.equal(done.body.stage, 'done');

  const d = await h.api('GET', '/teacher/dashboard?passageId=sample-algorithmic-bias', undefined, h.teacher);
  const row = d.body.rows.find((r) => r.sessionId === st.sessionId);
  assert.equal(row.helpRequests, 3);
  assert.equal(row.offloadingIndex, 0.333);
  assert.equal(row.scaffoldIndex, 0.667);
  assert.equal(row.wordsLookedUp, 2);
  assert.equal(row.arabicHints, 1);
  assert.equal(row.confidenceChange, 1);
  assert.equal(row.effortChange, -1);
});

test('teacher: PIN required; dashboard stats with n >= 5 per group; item difficulty; CSV', async () => {
  assert.equal((await h.api('GET', '/teacher/dashboard')).status, 401);
  assert.equal((await h.api('POST', '/teacher/login', { pin: 'nope' })).status, 401);
  assert.equal((await h.api('POST', '/teacher/login', { pin: 'test-pin' })).status, 200);

  // complete 6 students per group with varied answers
  for (const group of ['scaffold', 'standard']) {
    for (let i = 0; i < 6; i++) {
      const st = await studentAtReading(h, group); // pre: all option 0
      await h.api('POST', `/sessions/${st.sessionId}/finish-reading`, { summary: 'The writer argues that algorithms repeat old unfairness, so humans must stay answerable for their decisions.' });
      const t = await h.api('GET', `/sessions/${st.sessionId}/test`);
      await h.api('POST', `/sessions/${st.sessionId}/test`, { answers: Object.fromEntries(t.body.items.map((q, k) => [q.id, (k + i) % 4])) });
      await h.api('POST', `/sessions/${st.sessionId}/survey`, { effort: 1 + (i % 5), helpfulness: 4, confidence: 2 + (i % 3), mostHelpful: 'x' });
    }
  }
  const d = await h.api('GET', '/teacher/dashboard?passageId=sample-algorithmic-bias', undefined, h.teacher);
  assert.equal(d.status, 200);
  const sc = d.body.groups.scaffold.score;
  assert.ok(sc.n >= 6);
  assert.ok(sc.tTest && sc.wilcoxon, 'tests computed for n >= 5');
  assert.ok(typeof sc.pre.mean === 'number' && typeof sc.pre.sd === 'number');
  assert.equal(d.body.items.pre.length, 10);
  assert.ok(d.body.items.pre.some((r) => r.hardest));
  assert.equal(d.body.items.byType.length, 7);
  assert.ok(d.body.groups.standard.strategies.translating.yes >= 6);
  assert.match(d.body.note, /Small samples/);

  const csv = await h.api('GET', '/teacher/export/sessions.csv?passageId=sample-algorithmic-bias', undefined, h.teacher);
  assert.match(csv.body, /item_pre-1/);
  assert.match(csv.body, /offloadingIndex/);
  const ev = await h.api('GET', '/teacher/export/events.csv', undefined, h.teacher);
  assert.match(ev.body, /vocab_lookup/);
});

test('teacher: add passage, AI drafts tests, edit, publish', async () => {
  const text = Array.from({ length: 4 }, (_, i) => `Paragraph ${i + 1} discusses climate adaptation policy in coastal cities and why funding decisions are contested by different groups of residents.`).join('\n\n');
  assert.equal((await h.api('POST', '/teacher/passages', { title: 'Short', text: 'too short' }, h.teacher)).status, 400);
  const p = await h.api('POST', '/teacher/passages', { title: 'Climate', level: 'C2', text }, h.teacher);
  assert.equal(p.status, 201);
  assert.equal((await h.api('PUT', `/teacher/passages/${p.body.id}`, { status: 'ready' }, h.teacher)).status, 400, 'needs tests');

  const types = ['vocab', 'vocab', 'main_claim', 'noun_phrase', 'pronoun', 'pronoun', 'detail', 'detail', 'inference', 'gist'];
  const mk = (ph) => types.map((type, i) => ({ type, stem: `${ph} q${i + 1}?`, options: ['a', 'b', 'c', 'd'], answer: i % 4 }));
  h.reply({ pre: mk('pre'), post: mk('post') });
  const g = await h.api('POST', `/teacher/passages/${p.body.id}/generate-tests`, {}, h.teacher);
  assert.equal(g.status, 200, JSON.stringify(g.body));
  assert.equal(g.body.tests.pre.length, 10);
  assert.equal(g.body.tests.post[2].id, 'post-3');
  assert.equal(g.body.status, 'draft');

  const edited = structuredClone(g.body.tests);
  edited.pre[0].options = ['a', 'b'];
  assert.equal((await h.api('PUT', `/teacher/passages/${p.body.id}`, { tests: edited }, h.teacher)).status, 400);
  edited.pre[0].options = ['w', 'x', 'y', 'z'];
  const ok = await h.api('PUT', `/teacher/passages/${p.body.id}`, { tests: edited, status: 'ready' }, h.teacher);
  assert.equal(ok.body.status, 'ready');
  assert.ok((await h.api('GET', '/passages')).body.some((x) => x.id === p.body.id));
  assert.equal((await h.api('DELETE', `/teacher/passages/${p.body.id}`, undefined, h.teacher)).status, 200);
});

test('gemini: student calls send thinkingLevel low; unsupported thinking falls back', async () => {
  const st = await studentAtReading(h, 'scaffold');
  h.reply({ status: 400, body: '{"error":{"message":"thinking_level is not supported by this model"}}' });
  h.reply({ mainClause: 'x', subject: 'x', mainVerb: 'x', parts: [], connections: '', references: [], simpleVersion: [], chunkIds: [] });
  const r = await h.api('POST', '/ai/split', { sessionId: st.sessionId, sentence: LONG, attempt: null });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const [first, second] = h.requests.slice(-2);
  assert.equal(first.body.generationConfig.thinkingConfig.thinkingLevel, 'low');
  assert.equal(second.body.generationConfig.thinkingConfig, undefined);
});

test('gemini: unknown model name gives a clear .env hint', async () => {
  const st = await studentAtReading(h, 'scaffold');
  h.reply({ status: 404, body: '{"error":{"message":"models/ggemini is not found"}}' });
  const r = await h.api('POST', '/ai/split', { sessionId: st.sessionId, sentence: LONG, attempt: null });
  assert.equal(r.status, 502);
  assert.match(r.body.error, /GEMINI_MODEL/);
});

test('gemini: daily quota exhausted is reported clearly without retrying', async () => {
  const st = await studentAtReading(h, 'scaffold');
  const before = h.requests.length;
  h.reply({ status: 429, body: '{"error":{"message":"Quota exceeded","details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}}' });
  const r = await h.api('POST', '/ai/split', { sessionId: st.sessionId, sentence: LONG, attempt: null });
  assert.equal(r.status, 429);
  assert.match(r.body.error, /daily limit/);
  assert.equal(h.requests.length - before, 1, 'no retries for a daily quota');
});

/* ---------------- practice with own text ---------------- */
const OWN_TEXT = 'Universities increasingly rely on plagiarism-detection software to protect academic integrity. Such systems compare student essays with vast databases and flag passages that resemble existing sources.\n\nCritics, however, point out that similarity is not the same as dishonesty. A student who quotes correctly may still receive a high similarity score.';

test('practice: practice-only code can add own text, use tools, and stays out of study data', async () => {
  const s = await h.api('POST', '/students', { consent: true, practiceOnly: true });
  assert.equal(s.body.group, 'practice');
  // practice-only codes cannot join the study
  assert.equal((await h.api('POST', '/sessions', { code: s.body.code, passageId: 'sample-algorithmic-bias' })).status, 403);

  const list0 = await h.api('GET', `/practice?code=${s.body.code}`);
  assert.equal(list0.body.allowed, true);
  assert.equal((await h.api('POST', '/practice', { code: s.body.code, text: 'Too short text.' })).status, 400);
  const add = await h.api('POST', '/practice', { code: s.body.code, title: 'My text', text: OWN_TEXT });
  assert.equal(add.status, 201, JSON.stringify(add.body));
  const open = await h.api('GET', `/practice/${add.body.id}?code=${s.body.code}`);
  assert.equal(open.body.passage.paragraphs.length, 2);
  assert.equal(open.body.session.stage, 'reading');
  // other students cannot open it
  const other = await h.api('POST', '/students', { consent: true, practiceOnly: true });
  assert.equal((await h.api('GET', `/practice/${add.body.id}?code=${other.body.code}`)).status, 404);
  // not visible in the study library
  assert.ok(!(await h.api('GET', '/passages')).body.some((p) => p.id === add.body.id));

  // scaffold tools work on the own text (RAG over the student's text)
  h.reply(VOCAB_REPLY);
  const sentence = 'Critics, however, point out that similarity is not the same as dishonesty.';
  const v = await h.api('POST', '/ai/vocab', { sessionId: open.body.session.id, word: 'similarity', sentence, guess: 'same' });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  assert.match(h.lastPrompt().body.contents[0].parts[0].text, /plagiarism-detection/);
  // summary keeps the text open (no tests)
  const fin = await h.api('POST', `/sessions/${open.body.session.id}/finish-reading`, { summary: 'The writer says plagiarism software is useful but a high similarity score does not prove cheating.' });
  assert.equal(fin.body.stage, 'reading');

  // never in the teacher dashboard or event export
  const d = await h.api('GET', '/teacher/dashboard', undefined, h.teacher);
  assert.ok(!d.body.rows.some((r) => r.sessionId === open.body.session.id));
  assert.ok(!d.body.passages.some((p) => p.id === add.body.id));
  const ev = await h.api('GET', '/teacher/export/events.csv', undefined, h.teacher);
  assert.ok(!ev.body.includes(open.body.session.id));

  assert.equal((await h.api('DELETE', `/practice/${add.body.id}?code=${s.body.code}`)).status, 200);
  assert.equal((await h.api('GET', `/practice?code=${s.body.code}`)).body.items.length, 0);
});

test('practice: study participants unlock practice only after finishing a study passage', async () => {
  const st = await studentAtReading(h, 'standard');
  const before = await h.api('GET', `/practice?code=${st.code}`);
  assert.equal(before.body.allowed, false);
  assert.equal((await h.api('POST', '/practice', { code: st.code, text: OWN_TEXT })).status, 403);
  await h.api('POST', `/sessions/${st.sessionId}/finish-reading`, {});
  const t = await h.api('GET', `/sessions/${st.sessionId}/test`);
  await h.api('POST', `/sessions/${st.sessionId}/test`, { answers: Object.fromEntries(t.body.items.map((q) => [q.id, 0])) });
  await h.api('POST', `/sessions/${st.sessionId}/survey`, { effort: 3, helpfulness: 3, confidence: 3, mostHelpful: 'summary' });
  assert.equal((await h.api('GET', `/practice?code=${st.code}`)).body.allowed, true);
});

test('dashboard: leave out zero pre-test scores; subgroups; group comparison', async () => {
  // a student scoring 0 on the pre-test (answer every pre item wrong)
  const st = await studentAtReading(h, 'scaffold'); // studentAtReading answers option 0 everywhere
  const all = await h.api('GET', '/teacher/dashboard?passageId=sample-algorithmic-bias', undefined, h.teacher);
  const zero = all.body.rows.filter((r) => r.preScore === 0);
  const ex = await h.api('GET', '/teacher/dashboard?passageId=sample-algorithmic-bias&excludeZeroPre=1', undefined, h.teacher);
  assert.equal(ex.body.excludeZeroPre, true);
  assert.equal(ex.body.excludedCodes.length, zero.length);
  assert.ok(ex.body.rows.filter((r) => r.excluded).every((r) => r.preScore === 0));
  const g = ex.body.groups.scaffold;
  assert.ok('high' in g.startBands && 'low' in g.startBands);
  assert.ok('groupComparison' in ex.body);
  void st;
});

/* ---------------- research-consistent study guide, hard words, pronunciation, upload ---------------- */
test('vocab: pronunciation, IPA and simpler word are returned after the guess', async () => {
  const st = await studentAtReading(h, 'scaffold');
  h.reply({ ...VOCAB_REPLY, pronunciation: 'dih-FYOOS', ipa: '/dɪˈfjuːs/', simplerWord: 'spread out' });
  const r = await h.api('POST', '/ai/vocab', { sessionId: st.sessionId, word: 'diffuse', sentence: DIFFUSE_SENT, guess: 'unclear' });
  assert.equal(r.body.pronunciation, 'dih-FYOOS');
  assert.equal(r.body.ipa, '/dɪˈfjuːs/');
  assert.equal(r.body.simplerWord, 'spread out');
});

test('hard words: only words found in the text, no meanings, cached per passage', async () => {
  const st = await studentAtReading(h, 'scaffold');
  h.reply({ words: [{ word: 'proprietary', reason: 'both' }, { word: 'diffuse', reason: 'academic' }, { word: 'xylophone', reason: 'academic' }, { word: 'two words', reason: 'academic' }, { word: 'Diffuse', reason: 'academic' }] });
  const r = await h.api('POST', '/ai/hard-words', { sessionId: st.sessionId });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.words.map((w) => w.word), ['proprietary', 'diffuse']);
  assert.ok(!JSON.stringify(r.body).match(/definition|meaning/i));
  const calls = h.requests.length;
  const again = await h.api('POST', '/ai/hard-words', { sessionId: (await studentAtReading(h, 'scaffold')).sessionId });
  assert.equal(again.body.words.length, 2);
  assert.equal(h.requests.length, calls, 'second student uses the cached list');
});

test('study guide: AI version only after the student writes their own; saved with vocabulary for export', async () => {
  const st = await studentAtReading(h, 'scaffold');
  const mine = { generalIdea: 'Algorithms can be unfair because of old data, so people must stay responsible.', mainIdeas: [{ idea: 'Data from the past is biased', subIdeas: ['hiring example'] }] };
  // too little own work -> refused, no AI call
  const before = h.requests.length;
  assert.equal((await h.api('POST', '/ai/guide', { sessionId: st.sessionId, generalIdea: 'bias', mainIdeas: [] })).status, 400);
  assert.equal((await h.api('POST', '/ai/guide', { sessionId: st.sessionId, generalIdea: mine.generalIdea, mainIdeas: [] })).status, 400);
  assert.equal(h.requests.length, before);
  // Arabic own work counts too
  const ar = { generalIdea: 'يرى الكاتب أن الخوارزميات قد تكون غير عادلة لذلك يجب أن يبقى الإنسان مسؤولا', mainIdeas: [{ idea: 'البيانات القديمة فيها تحيز', subIdeas: [] }] };
  // draft save (no AI)
  const draft = await h.api('POST', `/sessions/${st.sessionId}/guide`, ar);
  assert.equal(draft.body.student.mainIdeas.length, 1);
  assert.equal(h.requests.length, before);

  h.reply(VOCAB_REPLY);
  await h.api('POST', '/ai/vocab', { sessionId: st.sessionId, word: 'diffuse', sentence: DIFFUSE_SENT, guess: 'spread' });
  h.reply({
    generalIdea: 'Algorithms copy social bias, and the real problem is accountability.',
    mainIdeas: [{ idea: 'Data reflects old inequality', subIdeas: ['hiring model example'], chunkIds: ['C2', 'C99'] }, { idea: 'Accountability is the harder question', subIdeas: [], chunkIds: ['C7'] }],
    feedback: { generalIdea: 'You captured the bias idea.', covered: ['biased data'], missing: ['accountability'], notSupported: [] },
  });
  const cmp = await h.api('POST', '/ai/guide', { sessionId: st.sessionId, ...mine });
  assert.equal(cmp.status, 200, JSON.stringify(cmp.body));
  assert.deepEqual(cmp.body.ai.mainIdeas[0].chunkIds, ['C2']);
  assert.deepEqual(cmp.body.feedback.missing, ['accountability']);
  assert.match(h.lastPrompt().body.contents[0].parts[0].text, /MAIN IDEA 1: Data from the past is biased/);

  const g = await h.api('GET', `/sessions/${st.sessionId}/guide`);
  assert.equal(g.body.guide.student.generalIdea, mine.generalIdea);
  assert.equal(g.body.vocab[0].word, 'diffuse');
  assert.equal(g.body.vocab[0].arabic, '', 'Arabic only if the student revealed it');

  const d = await h.api('GET', '/teacher/dashboard?passageId=sample-algorithmic-bias', undefined, h.teacher);
  const row = d.body.rows.find((r) => r.sessionId === st.sessionId);
  assert.equal(row.guideCompares, 1);
  assert.equal(row.scaffoldIndex, 1, 'study guide compare counts as help after an attempt');
});

test('easy English: paragraph simplified at the chosen level, cached, logged as help', async () => {
  const st = await studentAtReading(h, 'scaffold');
  h.reply({
    simplified: 'Computers now help make big choices. For example, they choose who gets a job (C1).',
    replacements: [{ original: 'shortlisted', simple: 'chosen' }, { original: 'reserved', simple: 'kept' }, { original: 'same', simple: 'same' }],
    chunkIds: ['C1'],
  });
  const r = await h.api('POST', '/ai/simplify', { sessionId: st.sessionId, section: 0, level: 'A2' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.level, 'A2');
  assert.equal(r.body.simplified, 'Computers now help make big choices. For example, they choose who gets a job.', 'chunk IDs removed');
  assert.deepEqual(r.body.replacements.map((x) => x.simple), ['chosen', 'kept'], 'no-op replacements dropped');
  const prompt = h.lastPrompt().body;
  assert.match(prompt.systemInstruction.parts[0].text, /A2 \(basic\)/);
  assert.match(prompt.systemInstruction.parts[0].text, /Never mention paragraphs/);
  assert.match(prompt.contents[0].parts[0].text, /TEXT TO SIMPLIFY:\n"""\nAlgorithms now make/);

  // same paragraph + level for another student: served from cache, no AI call
  const calls = h.requests.length;
  const again = await h.api('POST', '/ai/simplify', { sessionId: (await studentAtReading(h, 'scaffold')).sessionId, section: 0, level: 'A2' });
  assert.equal(again.body.simplified, r.body.simplified);
  assert.equal(h.requests.length, calls);
  assert.equal((await h.api('POST', '/ai/simplify', { sessionId: st.sessionId, section: 99 })).status, 400);

  const d = await h.api('GET', '/teacher/dashboard?passageId=sample-algorithmic-bias', undefined, h.teacher);
  const row = d.body.rows.find((x) => x.sessionId === st.sessionId);
  assert.equal(row.paragraphsSimplified, 1);
  assert.equal(row.offloadingIndex, 1, 'simplifying without an own attempt counts as offloading');
});

test('easy summary: only for practice texts (study keeps student-first summary), cached per level', async () => {
  const study = await studentAtReading(h, 'scaffold');
  const refused = await h.api('POST', '/ai/easy-summary', { sessionId: study.sessionId, level: 'B1' });
  assert.equal(refused.status, 403);
  assert.match(refused.body.error, /Study guide/);

  const s = await h.api('POST', '/students', { consent: true, practiceOnly: true });
  const add = await h.api('POST', '/practice', { code: s.body.code, title: 'Own', text: OWN_TEXT });
  const sid = (await h.api('GET', `/practice/${add.body.id}?code=${s.body.code}`)).body.session.id;
  h.reply({ generalIdea: 'Plagiarism software helps, but a high score is not proof (C1).', mainIdeas: [{ idea: 'Software checks essays', subIdeas: ['compares with databases'], chunkIds: ['C1', 'C9'] }] });
  const r = await h.api('POST', '/ai/easy-summary', { sessionId: sid, level: 'A2' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.generalIdea, 'Plagiarism software helps, but a high score is not proof.');
  assert.deepEqual(r.body.mainIdeas[0].chunkIds, ['C1']);
  assert.match(h.lastPrompt().body.systemInstruction.parts[0].text, /A2 \(basic\)/);
  const calls = h.requests.length;
  await h.api('POST', '/ai/easy-summary', { sessionId: sid, level: 'A2' });
  assert.equal(h.requests.length, calls, 'second request served from cache');
});

test('passage view includes reading sections; sections cover all paragraphs in order', async () => {
  const p = await h.api('GET', '/passages/sample-algorithmic-bias');
  const secs = p.body.sections;
  assert.ok(secs.length >= 2 && secs.length <= 5);
  assert.equal(secs[0].paraStart, 0);
  assert.equal(secs.at(-1).paraEnd, p.body.paragraphs.length - 1);
  secs.slice(1).forEach((s, i) => assert.ok(s.paraStart >= secs[i].paraEnd));
});

test('study guide AI version can be written at A2 level', async () => {
  const st = await studentAtReading(h, 'scaffold');
  h.reply({ generalIdea: 'x', mainIdeas: [], feedback: {} });
  await h.api('POST', '/ai/guide', { sessionId: st.sessionId, level: 'A2', generalIdea: 'Algorithms can be unfair because of old data, so people must stay responsible.', mainIdeas: [{ idea: 'Old data is biased', subIdeas: [] }] });
  assert.match(h.lastPrompt().body.contents[0].parts[0].text, /easy English at CEFR A2/);
});

test('upload: /extract reads a .docx and rejects unsupported types', async () => {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  zip.file('word/document.xml', '<w:document><w:body><w:p><w:r><w:t>Hello from Word.</w:t></w:r></w:p></w:body></w:document>');
  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  const base = h.base;
  const ok = await fetch(`${base}/extract?name=My_Notes.docx`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: buf });
  const j = await ok.json();
  assert.equal(ok.status, 200, JSON.stringify(j));
  assert.equal(j.text, 'Hello from Word.');
  assert.equal(j.title, 'My Notes');
  const bad = await fetch(`${base}/extract?name=x.exe`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: Buffer.from('x') });
  assert.equal(bad.status, 400);
});

test('gemini 429 twice then success is retried; persistent 429 gives a friendly error', async () => {
  const st = await studentAtReading(h, 'scaffold');
  h.reply({ status: 429 }); h.reply({ status: 429 });
  h.reply({ mainClause: 'x', subject: 'x', mainVerb: 'x', parts: [], connections: '', references: [], simpleVersion: [], chunkIds: [] });
  const ok = await h.api('POST', '/ai/split', { sessionId: st.sessionId, sentence: LONG, attempt: null });
  assert.equal(ok.status, 200);
  h.reply({ status: 429 }); h.reply({ status: 429 }); h.reply({ status: 429 });
  const busy = await h.api('POST', '/ai/split', { sessionId: st.sessionId, sentence: LONG, attempt: null });
  assert.equal(busy.status, 429);
  assert.match(busy.body.error, /wait/i);
});
