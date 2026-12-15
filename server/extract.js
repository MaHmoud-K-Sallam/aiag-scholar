/**
 * Text extraction from uploaded study files: .txt, .pdf, .docx, .pptx.
 *
 * Output is plain text with a blank line between paragraphs, which is the
 * format the rest of the app (shared/text.js) expects.
 *  - PDF:  pdfjs-dist; lines are grouped by position and joined into paragraphs
 *          using the vertical gaps between lines (hard-wrapped lines are merged).
 *  - DOCX: word/document.xml paragraphs (<w:p>) via JSZip.
 *  - PPTX: one paragraph per slide, bullet points joined, slides in order.
 */
import JSZip from 'jszip';
import { AppError } from './errors.js';

export const SUPPORTED = ['txt', 'pdf', 'docx', 'pptx'];

const decodeXml = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&');

const tidy = (paras) => paras.map((p) => p.replace(/[ \t ]+/g, ' ').trim()).filter(Boolean).join('\n\n');

/* ---------------- DOCX ---------------- */
async function fromDocx(buf) {
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) throw new AppError(400, 'This Word file has no readable text.');
  const paras = [];
  for (const m of xml.matchAll(/<w:p[\s>][\s\S]*?<\/w:p>/g)) {
    const p = m[0]
      .replace(/<w:tab\/>/g, ' ')
      .replace(/<w:br\/>/g, ' ')
      .match(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>/g);
    if (p) paras.push(decodeXml(p.map((t) => t.replace(/<[^>]+>/g, '')).join('')));
  }
  return tidy(paras);
}

/* ---------------- PPTX ---------------- */
async function fromPptx(buf) {
  const zip = await JSZip.loadAsync(buf);
  const slides = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)[1]) - Number(b.match(/(\d+)\.xml$/)[1]));
  if (!slides.length) throw new AppError(400, 'This PowerPoint file has no slides with text.');
  const paras = [];
  for (const name of slides) {
    const xml = await zip.file(name).async('string');
    const lines = [];
    for (const m of xml.matchAll(/<a:p>[\s\S]*?<\/a:p>|<a:p\s[\s\S]*?<\/a:p>/g)) {
      const runs = m[0].match(/<a:t>[\s\S]*?<\/a:t>/g);
      if (runs) lines.push(decodeXml(runs.map((t) => t.replace(/<[^>]+>/g, '')).join('')).trim());
    }
    // Bullet points become sentences so the sentence splitter can work on them.
    const text = lines.filter(Boolean).map((l) => (/[.!?:;]$/.test(l) ? l : `${l}.`)).join(' ');
    if (text) paras.push(text);
  }
  return tidy(paras);
}

/* ---------------- PDF ---------------- */
async function fromPdf(buf) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: false, verbosity: 0 }).promise;
  } catch (e) {
    if (/password/i.test(e?.message || e?.name || '')) throw new AppError(400, 'This PDF is password-protected. Please remove the password and try again.');
    throw new AppError(400, 'This PDF could not be opened. It may be damaged.');
  }
  const paras = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    // Group text items into lines by their y position.
    const lines = [];
    for (const it of content.items) {
      if (typeof it.str !== 'string') continue;
      const y = Math.round(it.transform[5]);
      const last = lines.at(-1);
      if (last && Math.abs(last.y - y) <= 2) last.text += (last.text && it.str && !/\s$/.test(last.text) && !/^\s/.test(it.str) ? ' ' : '') + it.str;
      else lines.push({ y, text: it.str, h: Math.abs(it.transform[3]) || 10 });
    }
    const real = lines.map((l) => ({ ...l, text: l.text.trim() })).filter((l) => l.text);
    if (!real.length) continue;
    const gaps = real.slice(1).map((l, i) => Math.abs(real[i].y - l.y)).filter((g) => g > 0).sort((a, b) => a - b);
    const typical = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
    let current = real[0].text;
    for (let i = 1; i < real.length; i++) {
      const gap = Math.abs(real[i - 1].y - real[i].y);
      if (typical && gap > typical * 1.45) { paras.push(current); current = real[i].text; continue; }
      // join hyphenated line breaks: "algo-" + "rithm" -> "algorithm"
      current = /[A-Za-z]-$/.test(current) ? current.slice(0, -1) + real[i].text : `${current} ${real[i].text}`;
    }
    paras.push(current);
  }
  const text = tidy(paras);
  if (!text) throw new AppError(400, 'No text was found in this PDF. It may be a scanned image; please copy the text or use a text-based PDF.');
  return text;
}

/**
 * Extract text from a file buffer.
 * @returns {Promise<{text: string, kind: string}>}
 */
export async function extractText(buf, filename) {
  const ext = String(filename || '').toLowerCase().split('.').pop();
  if (!SUPPORTED.includes(ext)) {
    throw new AppError(400, `This file type is not supported. Please use ${SUPPORTED.map((e) => `.${e}`).join(', ')}.`);
  }
  let text;
  try {
    // .txt keeps its own line structure (shared/text.js handles blank-line or one-line-per-paragraph files).
    if (ext === 'txt') text = buf.toString('utf8').replace(/^﻿/, '').replace(/\r\n?/g, '\n').trim();
    else if (ext === 'docx') text = await fromDocx(buf);
    else if (ext === 'pptx') text = await fromPptx(buf);
    else text = await fromPdf(buf);
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError(400, `This .${ext} file could not be read. It may be damaged or in an older format (.doc/.ppt are not supported).`);
  }
  if (!text.trim()) throw new AppError(400, 'No text was found in this file.');
  return { text, kind: ext };
}
