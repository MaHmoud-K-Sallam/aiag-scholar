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
