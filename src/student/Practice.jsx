/**
 * "My texts": practise with your own text (paste or upload .txt).
 * Uses the full scaffold toolset. Practice texts are private and never part of the study data.
 */
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { ErrorBox, Spinner } from '../components/common.jsx';
import { countWords } from '../../shared/text.js';
import ScaffoldReader from './reader/ScaffoldReader.jsx';
import FileImport from '../components/FileImport.jsx';

export default function Practice({ student, onLeave }) {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null); // { passage, session }
  const [err, setErr] = useState(null);

  const load = () => api('GET', `/practice?code=${encodeURIComponent(student.code)}`).then(setData).catch(setErr);
  useEffect(() => { load(); }, [student.code]); // eslint-disable-line react-hooks/exhaustive-deps

  const openText = async (id) => {
    setErr(null);
    try { setOpen(await api('GET', `/practice/${id}?code=${encodeURIComponent(student.code)}`)); window.scrollTo({ top: 0 }); } catch (x) { setErr(x); }
  };
  const remove = async (item) => {
    if (!window.confirm(`Delete "${item.title}"? This removes the text and your work on it.`)) return;
    try { await api('DELETE', `/practice/${item.id}?code=${encodeURIComponent(student.code)}`); load(); } catch (x) { setErr(x); }
  };

  if (open) {
    return (
      <main className="page wide">
        <div className="row" style={{ marginBottom: 12 }}>
          <button className="small ghost" onClick={() => { setOpen(null); load(); }}>← My texts</button>
          <span className="badge">Practice · not part of the study</span>
        </div>
        <ScaffoldReader
          practice
          session={open.session}
          passage={open.passage}
          student={student}
          onFinish={async (summary) => {
            await api('POST', `/sessions/${open.session.id}/finish-reading`, { summary });
            setOpen(null);
            load();
          }}
        />
      </main>
    );
  }

  return (
    <main className="page">
      <h1>Practise with your own text</h1>
      <p className="muted">
        Paste any English text you need to read, for example from a textbook or an article. You will use the same tools:
        word help (guess first), the sentence splitter, the Socratic tutor and "Check the AI". Your texts are private and are not part of the study.
      </p>
      <ErrorBox error={err} />
      {!data && !err && <Spinner>Loading…</Spinner>}
      {data && !data.allowed && <div className="alert info">{data.reason}</div>}
      {data && data.allowed && (
        <>
          <AddText code={student.code} limits={data.limits} onAdded={(id) => { load(); openText(id); }} />
          <div className="card">
            <h2>My texts</h2>
            {data.items.length === 0 && <p className="muted" style={{ margin: 0 }}>No texts yet. Add one above.</p>}
            {data.items.map((it) => (
              <div key={it.id} className="list-item">
                <div>
                  <div style={{ fontWeight: 600 }} dir="auto">{it.title}</div>
                  <small>{it.wordCount} words · {new Date(it.createdAt).toLocaleDateString()}</small>
                </div>
                <div className="row">
                  <button className="small ghost danger" onClick={() => remove(it)}>Delete</button>
                  <button className="primary small" onClick={() => openText(it.id)}>Read</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {onLeave && <p><button className="ghost" onClick={onLeave}>← Back</button></p>}
    </main>
  );
}

function AddText({ code, limits, onAdded }) {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const n = countWords(text);
  const tooLong = limits && n > limits.maxWords;

  /** Keep the first N words, cutting at a paragraph or sentence end where possible. */
  const keepFirst = () => {
    const max = limits.maxWords;
    let out = '';
    for (const para of text.split(/\n\s*\n/)) {
      const next = out ? `${out}\n\n${para}` : para;
      if (countWords(next) <= max) { out = next; continue; }
      const sentences = para.split(/(?<=[.!?])\s+/);
      let partial = '';
      for (const s of sentences) {
        const t = partial ? `${partial} ${s}` : s;
        if (countWords(out ? `${out}\n\n${t}` : t) > max) break;
        partial = t;
      }
      if (partial) out = out ? `${out}\n\n${partial}` : partial;
      break;
    }
    setText(out);
  };

  const add = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api('POST', '/practice', { code, title, text });
      setTitle(''); setText('');
      onAdded(r.id);
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };

  return (
    <div className="card stack">
      <h2>Add a text</h2>
      <label className="field" htmlFor="ptitle">Title (optional)</label>
      <input id="ptitle" type="text" dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Chapter 3: Research methods" />
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <label className="field" htmlFor="ptext" style={{ margin: 0 }}>Paste your text, or upload a study file</label>
        <FileImport onError={setErr} onText={(d) => { setText(d.text); setTitle((t) => t || d.title); }} />
      </div>
      <textarea id="ptext" dir="auto" value={text} onChange={(e) => setText(e.target.value)} style={{ minHeight: 200, fontFamily: 'var(--font-read)' }}
        placeholder="Paste your English text here…" />
      <small>
        {n} words {limits && (n < limits.minWords ? `· at least ${limits.minWords} needed` : n > limits.maxWords ? `· maximum ${limits.maxWords}` : '')}
      </small>
      {tooLong && (
        <div className="alert info">
          This text is long. Read it in parts: keep the first {limits.maxWords} words now, and add the next part as a new text later.
          <div style={{ marginTop: 8 }}><button className="small" onClick={keepFirst}>Keep the first {limits.maxWords} words</button></div>
        </div>
      )}
      <div className="alert warn" style={{ fontSize: '.88rem' }}>Do not paste personal information. The text is sent to Google's Gemini AI to create the explanations.</div>
      <ErrorBox error={err} />
      <button className="primary" disabled={busy || (limits && (n < limits.minWords || n > limits.maxWords))} onClick={add}>
        {busy ? 'Preparing your text…' : 'Start reading with the tools'}
      </button>
    </div>
  );
}
