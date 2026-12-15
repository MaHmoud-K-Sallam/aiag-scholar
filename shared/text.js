/**
 * Text utilities shared by the server (RAG, scoring) and the browser (reader).
 * Keeping one implementation guarantees that "sentence 3 of paragraph 2" means
 * the same thing on both sides.
 */

const ABBREVIATIONS = ['e.g', 'i.e', 'etc', 'vs', 'Dr', 'Mr', 'Mrs', 'Ms', 'Prof', 'St', 'cf', 'al', 'approx', 'No', 'Fig'];

/**
 * Split raw text into paragraphs. If the text has blank lines, those separate
 * paragraphs (so hard-wrapped .txt files stay intact); otherwise each line is
 * a paragraph.
 */
export function splitParagraphs(text) {
  const t = String(text || '').replace(/\r\n?/g, '\n').trim();
  const separator = /\n\s*\n/.test(t) ? /\n\s*\n/ : /\n/;
  return t
    .split(separator)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** Split one paragraph into sentences, protecting common abbreviations. */
export function splitSentences(paragraph) {
  const MARK = '\u0001';
  let p = paragraph;
  for (const a of ABBREVIATIONS) {
    const re = new RegExp(`\\b${a.replace(/\./g, '\\.')}\\.`, 'g');
    p = p.replace(re, (m) => m.replace(/\./g, MARK));
  }
  // Protect decimals like 3.5
  p = p.replace(/(\d)\.(\d)/g, `$1${MARK}$2`);
  const parts = p.split(/(?<=[.!?]["'”’)\]]*)\s+(?=["'“‘(\[]?[A-Z0-9؀-ۿ])/);
  return parts.map((s) => s.replaceAll(MARK, '.').trim()).filter(Boolean);
}

/** Paragraphs -> sentences structure used by the reader UI. */
export function structurePassage(text) {
  return splitParagraphs(text).map((para, pi) => ({
    index: pi,
    sentences: splitSentences(para).map((s, si) => ({ id: `p${pi + 1}s${si + 1}`, text: s })),
  }));
}

const WORD_RE = /[A-Za-zÀ-ɏ]+(?:['’-][A-Za-zÀ-ɏ]+)*/g;

/**
 * Split a sentence into display tokens: {text, isWord}.
 * Words become clickable; spaces and punctuation are kept as-is.
 */
export function tokenizeForDisplay(sentence) {
  const tokens = [];
  let last = 0;
  for (const m of sentence.matchAll(WORD_RE)) {
    if (m.index > last) tokens.push({ text: sentence.slice(last, m.index), isWord: false });
    tokens.push({ text: m[0], isWord: true });
    last = m.index + m[0].length;
  }
  if (last < sentence.length) tokens.push({ text: sentence.slice(last), isWord: false });
  return tokens;
}

/** Lowercased word list (for overlap / retrieval). */
export function words(text) {
  return (String(text || '').toLowerCase().match(WORD_RE) || []).map((w) => w.replace(/’/g, "'"));
}

export const countWords = (text) => words(text).length;

/**
 * Group paragraphs into reading sections of about `min`-`max` words, for Easy English.
 * Uploaded files (PDF slides, notes) often have many one-line paragraphs; very long
 * paragraphs are split at sentence ends. Each section remembers which paragraphs it covers.
 * @param {string[]} paragraphs
 * @returns {{index:number, paraStart:number, paraEnd:number, words:number, text:string}[]}
 */
export function sectionize(paragraphs, { min = 150, max = 300 } = {}) {
  const out = [];
  let cur = [];
  let wc = 0;
  let start = 0;
  const push = (text, s, e, n) => out.push({ index: out.length, paraStart: s, paraEnd: e, words: n, text });
  const flush = (end) => { if (cur.length) { push(cur.join('\n\n'), start, end, wc); cur = []; wc = 0; } };
  paragraphs.forEach((p, i) => {
    const n = countWords(p);
    if (cur.length && wc + n > max) flush(i - 1);
    if (n > max * 1.5) {
      // One very long paragraph: split it into sentence groups.
      flush(i - 1);
      let piece = [];
      let pw = 0;
      for (const s of splitSentences(p)) {
        const sw = countWords(s);
        if (piece.length && pw + sw > max) { push(piece.join(' '), i, i, pw); piece = []; pw = 0; }
        piece.push(s); pw += sw;
      }
      if (piece.length) push(piece.join(' '), i, i, pw);
      return;
    }
    if (!cur.length) start = i;
    cur.push(p); wc += n;
    if (wc >= min) flush(i);
  });
  flush(paragraphs.length - 1);
  // A very short last section joins the one before it (if they come from different paragraphs).
  const last = out.at(-1), prev = out.at(-2);
  if (last && prev && last.words < min / 2 && prev.paraEnd < last.paraStart && prev.words + last.words <= max * 1.3) {
    prev.text += `\n\n${last.text}`; prev.words += last.words; prev.paraEnd = last.paraEnd; out.pop();
  }
  return out;
}
