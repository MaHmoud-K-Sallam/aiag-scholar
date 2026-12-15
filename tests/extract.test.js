/**
 * Text extraction from uploaded files. Fixtures are generated here:
 * minimal .docx / .pptx (zip + XML) and a small hand-written PDF.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { extractText } from '../server/extract.js';
import { splitParagraphs } from '../shared/text.js';

async function makeDocx(paragraphs) {
  const zip = new JSZip();
  const body = paragraphs.map((p) => `<w:p><w:pPr/><w:r><w:t xml:space="preserve">${p}</w:t></w:r></w:p>`).join('');
  zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${body}</w:body></w:document>`);
  return zip.generateAsync({ type: 'nodebuffer' });
}

async function makePptx(slides) {
  const zip = new JSZip();
  slides.forEach((lines, i) => {
    const ps = lines.map((l) => `<a:p><a:r><a:t>${l}</a:t></a:r></a:p>`).join('');
    zip.file(`ppt/slides/slide${i + 1}.xml`, `<?xml version="1.0"?><p:sld xmlns:a="a" xmlns:p="p"><p:txBody>${ps}</p:txBody></p:sld>`);
  });
  return zip.generateAsync({ type: 'nodebuffer' });
}

/** Tiny one-page PDF: lines at given y positions (bigger gap = new paragraph). */
function makePdf(lines) {
  const content = lines.map(([y, t]) => `BT /F1 12 Tf 72 ${y} Td (${t}) Tj ET`).join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

test('docx: paragraphs and XML entities', async () => {
  const buf = await makeDocx(['First paragraph about bias &amp; data.', 'Second paragraph.']);
  const { text, kind } = await extractText(buf, 'notes.docx');
  assert.equal(kind, 'docx');
  assert.deepEqual(splitParagraphs(text), ['First paragraph about bias & data.', 'Second paragraph.']);
});

test('pptx: one paragraph per slide, in slide order, bullets become sentences', async () => {
  const buf = await makePptx([['Lecture 1', 'Algorithms shape decisions'], ['Bias', 'Data reflects inequality']]);
  const { text } = await extractText(buf, 'lecture.PPTX');
  assert.deepEqual(splitParagraphs(text), ['Lecture 1. Algorithms shape decisions.', 'Bias. Data reflects inequality.']);
});

test('pdf: hard-wrapped lines are joined; larger gaps start a new paragraph; hyphens rejoined', async () => {
  const buf = makePdf([
    [700, 'Algorithms now make decisions that were once'],
    [686, 'reserved for human judge-'],
    [672, 'ment in many fields.'],
    [640, 'A second paragraph starts here.'],
  ]);
  const { text } = await extractText(buf, 'article.pdf');
  assert.deepEqual(splitParagraphs(text), [
    'Algorithms now make decisions that were once reserved for human judgement in many fields.',
    'A second paragraph starts here.',
  ]);
});

test('txt keeps one-line-per-paragraph structure; BOM removed', async () => {
  const { text } = await extractText(Buffer.from('﻿Line one.\r\nLine two.'), 'a.txt');
  assert.deepEqual(splitParagraphs(text), ['Line one.', 'Line two.']);
});

test('unsupported, damaged and empty files give friendly errors', async () => {
  await assert.rejects(extractText(Buffer.from('x'), 'old.doc'), /not supported/);
  await assert.rejects(extractText(Buffer.from('not a zip'), 'broken.docx'), /could not be read/);
  await assert.rejects(extractText(makePdf([]), 'scan.pdf'), /No text was found/);
});
