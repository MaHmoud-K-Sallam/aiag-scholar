/**
 * Study guide: the student builds it FIRST, then compares with the AI.
 *   1. General Idea (الفكرة العامة): own words
 *   2. Main & Sub-Ideas (الأفكار الرئيسية والفرعية): own outline
 *   3. "Compare with AI": AI version + feedback (covered / missing / not supported), with sources
 *   4. Vocabulary & pronunciation (تبسيط الكلمات): words the student looked up (after guessing)
 *   5. Copy / download .txt / save as PDF
 * The AI version is only available after the student's own work (enforced on the server).
 */
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
import { ErrorBox, ListenButton, Spinner } from '../../components/common.jsx';
import CriticalPrompt, { SourceCheck } from './CriticalPrompt.jsx';
import { LevelPicker } from './EasyEnglish.jsx';

const countAny = (t) => (String(t || '').match(/[\p{L}\p{N}]+/gu) || []).length;
const emptyIdea = () => ({ idea: '', subText: '' });
const toServer = (general, ideas) => ({
  generalIdea: general,
  mainIdeas: ideas.map((m) => ({ idea: m.idea, subIdeas: m.subText.split('\n').map((s) => s.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean) })),
});

export default function StudyGuide({ sessionId, level = 'B1', onLevel }) {
  const [loaded, setLoaded] = useState(false);
  const [title, setTitle] = useState('');
  const [general, setGeneral] = useState('');
  const [ideas, setIdeas] = useState([emptyIdea(), emptyIdea()]);
  const [compare, setCompare] = useState(null); // { ai, feedback }
  const [vocab, setVocab] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [copied, setCopied] = useState(false);
  const saveTimer = useRef(null);

  useEffect(() => {
    api('GET', `/sessions/${sessionId}/guide`).then((r) => {
      setTitle(r.title);
      setVocab(r.vocab);
      const st = r.guide?.student;
      if (st) {
        setGeneral(st.generalIdea || '');
        if (st.mainIdeas?.length) setIdeas(st.mainIdeas.map((m) => ({ idea: m.idea, subText: m.subIdeas.join('\n') })));
      }
      if (r.guide?.ai) setCompare({ ai: r.guide.ai, feedback: r.guide.feedback });
      setLoaded(true);
    }).catch((x) => { setErr(x); setLoaded(true); });
  }, [sessionId]);

  // Autosave the student's own draft (no AI involved).
  useEffect(() => {
    if (!loaded) return undefined;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      api('POST', `/sessions/${sessionId}/guide`, toServer(general, ideas)).catch(() => {});
    }, 1200);
    return () => clearTimeout(saveTimer.current);
  }, [general, ideas, loaded, sessionId]);

  const setIdea = (i, patch) => setIdeas((arr) => arr.map((m, k) => (k === i ? { ...m, ...patch } : m)));
  const ready = countAny(general) >= 8 && ideas.some((m) => countAny(m.idea) >= 3);

  const doCompare = async () => {
    setBusy(true); setErr(null);
    try { const g = await api('POST', '/ai/guide', { sessionId, level, ...toServer(general, ideas) }); setCompare({ ai: g.ai, feedback: g.feedback }); } catch (x) { setErr(x); } finally { setBusy(false); }
  };

  /* ---------- export ---------- */
  const mine = toServer(general, ideas);
  const plainText = () => {
    const lines = [`AIAG Scholar · Study guide`, title, ''];
    lines.push('GENERAL IDEA (الفكرة العامة) · my version', mine.generalIdea || '-', '');
    lines.push('MAIN & SUB-IDEAS (الأفكار الرئيسية والفرعية) · my version');
    mine.mainIdeas.filter((m) => m.idea).forEach((m, i) => { lines.push(`${i + 1}. ${m.idea}`); m.subIdeas.forEach((s) => lines.push(`   - ${s}`)); });
    if (compare) {
      lines.push('', 'AI VERSION (check it against the text; AI can be wrong)', compare.ai.generalIdea);
      compare.ai.mainIdeas.forEach((m, i) => { lines.push(`${i + 1}. ${m.idea}`); m.subIdeas.forEach((s) => lines.push(`   - ${s}`)); });
      if (compare.feedback.missing.length) lines.push('', 'Ideas I missed:', ...compare.feedback.missing.map((s) => `- ${s}`));
    }
    if (vocab.length) {
      lines.push('', 'VOCABULARY & PRONUNCIATION (تبسيط الكلمات)');
      vocab.forEach((v) => lines.push(`- ${v.baseForm || v.word} [${v.pronunciation || ''}${v.ipa ? ` ${v.ipa}` : ''}] -> simpler: ${v.simplerWord || '-'}; meaning: ${v.meaningHere || v.simpleDefinition || '-'}${v.arabic ? `; Arabic: ${v.arabic}` : ''}`));
    }
    return lines.join('\n');
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(plainText()); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setErr(new Error('Copy failed. Select the text and copy it manually.')); }
  };
  const fileName = `study-guide-${(title || 'text').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`;
  const downloadTxt = () => {
    const blob = new Blob(['﻿' + plainText()], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `${fileName}.txt`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const savePdf = () => {
    const w = window.open('', '_blank');
    if (!w) { setErr(new Error('Please allow pop-ups for this page to save the PDF.')); return; }
    w.document.write(printHtml({ title, mine, compare, vocab, fileName }));
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  };

  if (!loaded) return <Spinner>Loading your study guide…</Spinner>;

  return (
    <div className="stack">
      <h2 style={{ marginBottom: 0 }}>Study guide</h2>
      <p className="hint-text" style={{ margin: 0 }}>Write it yourself first, using the text. Then compare with the AI to see what you covered and what you missed.</p>

      <section className="stack">
        <label className="field" htmlFor="gi" style={{ marginBottom: 0 }}>1. General Idea <span className="ar" lang="ar">(الفكرة العامة)</span></label>
        <textarea id="gi" dir="auto" value={general} onChange={(e) => setGeneral(e.target.value)} maxLength={1200} style={{ minHeight: 70 }}
          placeholder="In 1–2 sentences: what is the whole text about, and what does the writer want to say?" />
      </section>

      <section className="stack">
        <div className="field" style={{ marginBottom: 0 }}>2. Main &amp; Sub-Ideas <span className="ar" lang="ar">(الأفكار الرئيسية والفرعية)</span></div>
        {ideas.map((m, i) => (
          <div key={i} className="idea-row stack">
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <b>{i + 1}.</b>
              <input type="text" dir="auto" value={m.idea} onChange={(e) => setIdea(i, { idea: e.target.value })} placeholder="Main idea" maxLength={500} />
              {ideas.length > 1 && <button className="small ghost danger" onClick={() => setIdeas((a) => a.filter((_, k) => k !== i))} aria-label={`Remove main idea ${i + 1}`}>✕</button>}
            </div>
            <textarea dir="auto" value={m.subText} onChange={(e) => setIdea(i, { subText: e.target.value })} style={{ minHeight: 56 }}
              placeholder="Sub-ideas or supporting details, one per line" />
          </div>
        ))}
        {ideas.length < 10 && <button className="small" onClick={() => setIdeas((a) => [...a, emptyIdea()])}>+ Add a main idea</button>}
      </section>

      <ErrorBox error={err} />
      {onLevel && <LevelPicker level={level} onChange={onLevel} label="AI summary in easy English" />}
      {busy ? <Spinner>Comparing your guide with the text…</Spinner> : (
        <div className="row">
          <button className="primary" disabled={!ready} onClick={doCompare}>{compare ? 'Compare again' : 'Compare with AI'}</button>
          {!ready && <small>🔒 Write the general idea (one full sentence) and at least one main idea first.</small>}
        </div>
      )}

      {compare && (
        <section className="stack">
          <div className="card soft" style={{ marginBottom: 0, padding: 14 }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>Feedback on your guide</div>
            {compare.feedback.generalIdea && <p style={{ margin: '0 0 6px' }}>{compare.feedback.generalIdea}</p>}
            {compare.feedback.covered.length > 0 && <FeedbackList icon="✓" label="You covered" items={compare.feedback.covered} />}
            {compare.feedback.missing.length > 0 && <FeedbackList icon="+" label="Look again for" items={compare.feedback.missing} />}
            {compare.feedback.notSupported.length > 0 && <FeedbackList icon="!" label="Not supported by the text" items={compare.feedback.notSupported} />}
          </div>
          <div className="guide-box ai">
            <h4>AI summary · check it against the text</h4>
            <p style={{ margin: '0 0 8px' }}><b>General idea:</b> {compare.ai.generalIdea}</p>
            {compare.ai.generalIdea && <div style={{ marginBottom: 8 }}><ListenButton text={`${compare.ai.generalIdea} ${compare.ai.mainIdeas.map((m) => m.idea).join('. ')}`} label="Listen to the summary" /></div>}
            <ol style={{ margin: 0, paddingInlineStart: 20 }}>
              {compare.ai.mainIdeas.map((m, i) => (
                <li key={i} style={{ marginBottom: 8 }}>
                  {m.idea}
                  {m.subIdeas.length > 0 && <ul>{m.subIdeas.map((s, k) => <li key={k}>{s}</li>)}</ul>}
                  <div style={{ marginTop: 4 }}><SourceCheck sessionId={sessionId} chunkIds={m.chunkIds} source="guide" label="Where is this in the text?" /></div>
                </li>
              ))}
            </ol>
          </div>
          <CriticalPrompt sessionId={sessionId} source="guide" refId={`guide-${sessionId}`} chunkIds={compare.ai.mainIdeas.flatMap((m) => m.chunkIds)} />
        </section>
      )}

      <section className="stack">
        <div className="field" style={{ marginBottom: 0 }}>3. Vocabulary &amp; pronunciation <span className="ar" lang="ar">(تبسيط الكلمات)</span></div>
        {vocab.length === 0 ? (
          <small className="muted">Words you look up in “Words” mode (after guessing) appear here with their pronunciation and a simpler word.</small>
        ) : (
          <div className="table-wrap">
            <table className="vocab-table">
              <thead><tr><th>Word</th><th>Say it</th><th>Simpler word</th><th>Meaning here</th></tr></thead>
              <tbody>
                {vocab.map((v) => (
                  <tr key={v.word}>
                    <td><b>{v.baseForm || v.word}</b></td>
                    <td>{v.pronunciation}{v.ipa && <div><small className="muted">{v.ipa}</small></div>}<div><ListenButton text={v.baseForm || v.word} /></div></td>
                    <td>{v.simplerWord || '–'}</td>
                    <td>{v.meaningHere || v.simpleDefinition}{v.arabic && <div className="ar" lang="ar">{v.arabic}</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="row">
        <button className="small" onClick={copy}>{copied ? '✓ Copied' : '📋 Copy study guide'}</button>
        <button className="small" onClick={downloadTxt}>⬇ Download .txt</button>
        <button className="small" onClick={savePdf}>⬇ Save as PDF</button>
      </section>
    </div>
  );
}

function FeedbackList({ icon, label, items }) {
  return (
    <div style={{ marginTop: 6 }}>
      <b>{icon} {label}:</b>
      <ul style={{ margin: '2px 0 0', paddingInlineStart: 20 }}>{items.map((s, i) => <li key={i}>{s}</li>)}</ul>
    </div>
  );
}

/** Printable page (browser "Save as PDF" keeps Arabic text correct). */
function printHtml({ title, mine, compare, vocab, fileName }) {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const outline = (ideas) => `<ol>${ideas.filter((m) => m.idea).map((m) => `<li dir="auto">${esc(m.idea)}${m.subIdeas.length ? `<ul>${m.subIdeas.map((s) => `<li dir="auto">${esc(s)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ol>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(fileName)}</title>
<style>
 body{font:12pt/1.55 Georgia,"Times New Roman",serif;color:#111;margin:28px 36px}
 h1{font:700 18pt/1.2 system-ui,Segoe UI,Arial,sans-serif;margin:0 0 4px} h2{font:700 12.5pt system-ui,Segoe UI,Arial,sans-serif;margin:18px 0 6px;color:#0f6b62}
 .muted{color:#666;font:10pt system-ui,Segoe UI,Arial,sans-serif} .ar{font-family:"Noto Naskh Arabic","Segoe UI",Tahoma,sans-serif;direction:rtl;unicode-bidi:isolate}
 .box{border:1px solid #ccd;border-radius:8px;padding:8px 12px;margin:6px 0} table{border-collapse:collapse;width:100%;font:10.5pt system-ui,Segoe UI,Arial,sans-serif}
 th,td{border:1px solid #ccc;padding:5px 7px;text-align:start;vertical-align:top} th{background:#f2f2f2}
 @page{margin:16mm}
</style></head><body>
<h1>Study guide</h1><div class="muted">${esc(title)} · AIAG Scholar</div>
<h2>General Idea <span class="ar">(الفكرة العامة)</span> · my version</h2><div class="box" dir="auto">${esc(mine.generalIdea) || '–'}</div>
<h2>Main &amp; Sub-Ideas <span class="ar">(الأفكار الرئيسية والفرعية)</span> · my version</h2>${outline(mine.mainIdeas)}
${compare ? `<h2>AI version <span class="muted">(check it against the text; AI can be wrong)</span></h2><div class="box">${esc(compare.ai.generalIdea)}</div>${outline(compare.ai.mainIdeas)}
${compare.feedback.missing.length ? `<p><b>Ideas I missed:</b></p><ul>${compare.feedback.missing.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}` : ''}
${vocab.length ? `<h2>Vocabulary &amp; pronunciation <span class="ar">(تبسيط الكلمات)</span></h2><table><tr><th>Word</th><th>Say it</th><th>Simpler word</th><th>Meaning here</th></tr>
${vocab.map((v) => `<tr><td><b>${esc(v.baseForm || v.word)}</b></td><td>${esc(v.pronunciation)} <span class="muted">${esc(v.ipa)}</span></td><td>${esc(v.simplerWord) || '–'}</td><td>${esc(v.meaningHere || v.simpleDefinition)}${v.arabic ? `<div class="ar">${esc(v.arabic)}</div>` : ''}</td></tr>`).join('')}</table>` : ''}
<p class="muted" style="margin-top:18px">To save as PDF: choose “Save as PDF” as the printer.</p>
</body></html>`;
}
