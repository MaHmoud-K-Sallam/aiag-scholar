/**
 * Critical-thinking prompt shown after every AI explanation (feature 6):
 *   "Do you agree? Where in the text is the evidence?"  + "Check the AI" (shows source chunks).
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { ErrorBox } from '../../components/common.jsx';

export function SourceCheck({ sessionId, chunkIds, source, label = 'Check the AI: show the source text' }) {
  const [chunks, setChunks] = useState(null);
  const [err, setErr] = useState(null);
  const [open, setOpen] = useState(false);
  const toggle = async () => {
    if (open) return setOpen(false);
    setOpen(true);
    if (!chunks) {
      try { setChunks((await api('POST', '/ai/source', { sessionId, chunkIds, source })).chunks); } catch (x) { setErr(x); }
    }
  };
  if (!chunkIds?.length) return null;
  return (
    <div className="stack">
      <button className="small" onClick={toggle} aria-expanded={open}>🔎 {open ? 'Hide source text' : label}</button>
      {open && (
        <div className="stack">
          <ErrorBox error={err} />
          {chunks?.map((c) => (
            <blockquote key={c.id} className="source" style={{ margin: 0 }}>
              <span className="src-label">Paragraph {c.paragraph} · source {c.id}</span>
              {c.text}
            </blockquote>
          ))}
          {chunks && <small>Does the text really say what the AI said? If not, trust the text.</small>}
        </div>
      )}
    </div>
  );
}

export default function CriticalPrompt({ sessionId, source, refId, chunkIds }) {
  const [agreement, setAgreement] = useState(null);
  const [evidence, setEvidence] = useState('');
  const [done, setDone] = useState(false);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      await api('POST', '/ai/critical', { sessionId, source, refId, agreement, evidence });
      setDone(true);
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };

  return (
    <div className="card warn stack" style={{ marginBottom: 0 }}>
      <div style={{ fontWeight: 700 }}>Think critically</div>
      <SourceCheck sessionId={sessionId} chunkIds={chunkIds} source={source} />
      {done ? (
        <div className="alert good">Saved. Good readers always check the AI against the text.</div>
      ) : (
        <>
          <div>Do you agree with the AI?</div>
          <div className="seg" role="radiogroup" aria-label="Do you agree?">
            {[['agree', 'Agree'], ['partly', 'Partly'], ['disagree', 'Disagree']].map(([v, l]) => (
              <button key={v} type="button" role="radio" aria-checked={agreement === v} aria-pressed={agreement === v} onClick={() => setAgreement(v)}>{l}</button>
            ))}
          </div>
          <label className="field" htmlFor={`ev-${refId}`} style={{ marginBottom: 0 }}>Where in the text is the evidence?</label>
          <textarea id={`ev-${refId}`} dir="auto" style={{ minHeight: 64 }} value={evidence} onChange={(e) => setEvidence(e.target.value)}
            placeholder={'Copy a few words from the passage, e.g. paragraph 4: "responsibility becomes diffuse"'} maxLength={1000} />
          <ErrorBox error={err} />
          <button className="primary small" disabled={!agreement || evidence.trim().length < 3 || busy} onClick={submit}>Save my answer</button>
        </>
      )}
    </div>
  );
}
