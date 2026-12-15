/**
 * Retrieval-augmented generation (RAG) over a single passage.
 *
 * 1. Chunking: each paragraph becomes one or more chunks of up to ~3 sentences
 *    (~90 words), so a chunk is small enough to show as "the source" when a
 *    student clicks "Check the AI".
 * 2. Indexing: BM25 keyword index with light stemming and stop-word removal.
 *    It runs locally (no API calls, no cost) and is deterministic.
 * 3. Retrieval: top-k chunks for a query. Whole-passage questions (main claim,
 *    overall argument, gist, purpose) get every chunk, because their evidence
 *    is spread across the text.
 */
import { splitParagraphs, splitSentences, words } from '../shared/text.js';

const STOP = new Set(('a an the and or but if of to in on at by for with from as is are was were be been being it its this that these those '
  + 'there their they them he she his her we our you your i me my do does did not no so than then such can could would should may might '
  + 'will shall what which who whom whose when where why how about into over under also just only very more most other some any each '
  + 'all both many much own same too here s t').split(' '));

/** Very light English stemmer: enough to match "biased"/"bias", "decisions"/"decision". */
export function stem(w) {
  if (w.length <= 3) return w;
  for (const suf of ['ational', 'ization', 'iveness', 'fulness', 'ations', 'ation', 'ments', 'ment', 'ness', 'ities', 'ity',
    'ingly', 'edly', 'ing', 'ies', 'ied', 'ers', 'er', 'ed', 'es', 'ly', 's']) {
    if (w.endsWith(suf) && w.length - suf.length >= 3) return w.slice(0, -suf.length);
  }
  return w;
}

export const terms = (text) => words(text).filter((w) => !STOP.has(w)).map(stem);

/** Split a passage into chunks: [{id, paragraph, text}] */
export function chunkPassage(text, { maxSentences = 3, maxWords = 90 } = {}) {
  const chunks = [];
  splitParagraphs(text).forEach((para, pi) => {
    let current = [];
    let wc = 0;
    const flush = () => {
      if (current.length) {
        chunks.push({ id: `C${chunks.length + 1}`, paragraph: pi + 1, text: current.join(' ') });
        current = []; wc = 0;
      }
    };
    for (const s of splitSentences(para)) {
      const n = words(s).length;
      if (current.length && (current.length >= maxSentences || wc + n > maxWords)) flush();
      current.push(s); wc += n;
    }
    flush();
  });
  return chunks;
}

/** Build a BM25 index for a passage. */
export function buildIndex(text) {
  const chunks = chunkPassage(text);
  const docs = chunks.map((c) => terms(c.text));
  const df = new Map();
  docs.forEach((d) => new Set(d).forEach((t) => df.set(t, (df.get(t) || 0) + 1)));
  const avgdl = docs.reduce((a, d) => a + d.length, 0) / Math.max(docs.length, 1);
  return { chunks, docs, df, avgdl, N: docs.length };
}

const WHOLE_PASSAGE = /\b(main (idea|claim|point|argument)|overall|whole (text|passage)|gist|purpose|summar|author'?s? (view|position|opinion|stance|argument)|writer'?s? (view|position|opinion|stance|argument)|thesis|conclusion|argue)/i;

/** Is this question about the passage as a whole? */
export const isWholePassageQuery = (q) => WHOLE_PASSAGE.test(q);

/**
 * Retrieve the most relevant chunks.
 * @returns {{chunks: Array, mode: 'whole'|'bm25'|'fallback'}}
 */
export function retrieve(index, query, { k = 3, extraText = '' } = {}) {
  if (isWholePassageQuery(query)) return { chunks: index.chunks, mode: 'whole' };
  const q = terms(`${query} ${extraText}`);
  const k1 = 1.4, b = 0.75;
  const scored = index.docs.map((doc, i) => {
    let score = 0;
    for (const t of new Set(q)) {
      const f = doc.filter((x) => x === t).length;
      if (!f) continue;
      const n = index.df.get(t) || 0;
      const idf = Math.log(1 + (index.N - n + 0.5) / (n + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * doc.length) / index.avgdl)));
    }
    return { i, score };
  }).sort((a, b2) => b2.score - a.score || a.i - b2.i);

  const hits = scored.filter((s) => s.score > 0).slice(0, k);
  if (!hits.length) {
    // Nothing matched: give the model the opening and closing chunks so it can
    // still say "the passage does not answer this" with some context.
    const ids = [...new Set([0, index.chunks.length - 1])];
    return { chunks: ids.map((i) => index.chunks[i]), mode: 'fallback' };
  }
  // Keep passage order so the model reads chunks naturally.
  return { chunks: hits.map((h) => index.chunks[h.i]).sort((a, c) => idNum(a) - idNum(c)), mode: 'bm25' };
}

const idNum = (c) => Number(c.id.slice(1));

/** Find the chunk that contains a given sentence (for sentence/vocab context). */
export function chunkContaining(index, sentence) {
  const s = sentence.replace(/\s+/g, ' ').trim();
  return index.chunks.find((c) => c.text.includes(s)) || null;
}

/** Format chunks for a prompt: [C3 | paragraph 2] text */
export const formatChunks = (chunks) => chunks.map((c) => `[${c.id} | paragraph ${c.paragraph}] ${c.text}`).join('\n\n');

/** Cache indexes per passage (invalidated when the text changes). */
const cache = new Map();
export function indexFor(passage) {
  const hit = cache.get(passage.id);
  if (hit && hit.text === passage.text) return hit.index;
  const index = buildIndex(passage.text);
  cache.set(passage.id, { text: passage.text, index });
  return index;
}
