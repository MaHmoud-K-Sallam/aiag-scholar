import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitParagraphs, splitSentences, structurePassage, tokenizeForDisplay, sectionize } from '../shared/text.js';
import { buildIndex, retrieve, chunkContaining, stem } from '../server/rag.js';
import { samplePassage } from '../server/data/samplePassage.js';
import { TEST_BLUEPRINT } from '../shared/instruments.js';

test('paragraphs: blank lines separate, hard-wrapped lines are joined', () => {
  assert.equal(splitParagraphs('a b\nc d\n\ne f').length, 2);
  assert.deepEqual(splitParagraphs('one\ntwo'), ['one', 'two']);
});

test('sentences: abbreviations and decimals do not split', () => {
  const s = splitSentences('Costs rose by 3.5 per cent, e.g. in rent. Dr. Smith disagreed. Why?');
  assert.deepEqual(s, ['Costs rose by 3.5 per cent, e.g. in rent.', 'Dr. Smith disagreed.', 'Why?']);
});

test('sample passage structure: 5 paragraphs, long first sentence kept whole', () => {
  const st = structurePassage(samplePassage.text);
  assert.equal(st.length, 5);
  assert.match(st[0].sentences[0].text, /police patrols\.$/);
  assert.equal(st[0].sentences[0].id, 'p1s1');
});

test('display tokens rebuild the sentence exactly', () => {
  const s = "The model hasn't been instructed; it's efficient.";
  assert.equal(tokenizeForDisplay(s).map((t) => t.text).join(''), s);
  assert.ok(tokenizeForDisplay(s).some((t) => t.isWord && t.text === "hasn't"));
});

test('sectionize: one-line paragraphs (PDF slides) are grouped; long paragraphs split; nothing lost', () => {
  const lines = Array.from({ length: 60 }, (_, i) => `Slide line number ${i} explains binary numbers and data.`); // 8 words each
  const secs = sectionize(lines);
  assert.ok(secs.length >= 2 && secs.length <= 4, String(secs.length));
  assert.equal(secs.reduce((a, s) => a + s.words, 0), 60 * 8);
  assert.equal(secs[0].paraStart, 0);
  assert.equal(secs.at(-1).paraEnd, 59);
  const long = Array.from({ length: 80 }, () => 'This sentence has exactly six words.').join(' '); // 480 words
  const s2 = sectionize([long]);
  assert.ok(s2.length >= 2);
  assert.ok(s2.every((s) => s.words <= 300 && s.paraStart === 0 && s.paraEnd === 0));
});

test('stemmer conflates simple inflections', () => {
  assert.equal(stem('decisions'), stem('decision'));
  assert.equal(stem('rejected'), stem('rejects'));
});

test('chunks cover the whole passage and stay small', () => {
  const idx = buildIndex(samplePassage.text);
  assert.ok(idx.chunks.length >= 5);
  for (const c of idx.chunks) assert.ok(c.text.split(' ').length <= 120, c.id);
  const joined = idx.chunks.map((c) => c.text).join(' ');
  assert.ok(joined.includes('postcode') && joined.includes('vulnerable well.'));
});

test('retrieval finds the right chunk for a detail question', () => {
  const idx = buildIndex(samplePassage.text);
  const { chunks, mode } = retrieve(idx, 'Why can a postcode cause problems when ethnicity is deleted?');
  assert.equal(mode, 'bm25');
  assert.ok(chunks.some((c) => c.text.includes('postcode')));
});

test('whole-passage questions get every chunk', () => {
  const idx = buildIndex(samplePassage.text);
  const r = retrieve(idx, "What is the writer's main claim?");
  assert.equal(r.mode, 'whole');
  assert.equal(r.chunks.length, idx.chunks.length);
});

test('off-topic question falls back without crashing', () => {
  const idx = buildIndex(samplePassage.text);
  const r = retrieve(idx, 'zebra quantum football');
  assert.equal(r.mode, 'fallback');
  assert.ok(r.chunks.length >= 1);
});

test('chunkContaining locates a sentence', () => {
  const idx = buildIndex(samplePassage.text);
  const c = chunkContaining(idx, 'Their appeal is easy to understand.');
  assert.equal(c.paragraph, 1);
});

test('post-test answer key is irregular and still points at the right option', () => {
  const post = samplePassage.tests.post;
  assert.deepEqual(post.map((q) => q.answer), [2, 0, 3, 1, 1, 3, 0, 2, 3, 0]);
  assert.match(post[0].options[post[0].answer], /unevenly balanced/);
  assert.match(post[9].options[post[9].answer], /accountability, not only accuracy/);
  assert.match(post[3].options[post[3].answer], /^algorithms$/);
  assert.deepEqual(samplePassage.tests.pre.map((q) => q.answer), [1, 0, 2, 2, 3, 1, 0, 0, 1, 3]);
  assert.match(samplePassage.tests.pre[7].options[samplePassage.tests.pre[7].answer], /^rarely$/);
});

test('sample tests follow the study blueprint (4 word-meaning + 6 others, Q1..Q10 order)', () => {
  for (const phase of ['pre', 'post']) {
    assert.deepEqual(samplePassage.tests[phase].map((q) => q.type), TEST_BLUEPRINT);
    assert.deepEqual(samplePassage.tests[phase].map((q) => q.id), TEST_BLUEPRINT.map((_, i) => `${phase}-${i + 1}`));
  }
});

test('sample tests are parallel: same type at each position, valid answers', () => {
  const { pre, post } = samplePassage.tests;
  assert.equal(pre.length, 10);
  assert.equal(post.length, 10);
  pre.forEach((q, i) => {
    assert.equal(q.type, post[i].type);
    for (const item of [q, post[i]]) {
      assert.equal(item.options.length, 4);
      assert.ok(item.answer >= 0 && item.answer < 4);
    }
  });
});
