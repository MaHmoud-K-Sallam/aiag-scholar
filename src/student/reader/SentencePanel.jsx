/**
 * Sentence splitter (feature 3).
 * Step 1: the student tries to mark the main clause (tap words).
 * Step 2: the AI shows the parts, how they connect, subject/verb and references.
 * Step 3: critical prompt.
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { ErrorBox, Spinner, highlight } from '../../components/common.jsx';
import { tokenizeForDisplay } from '../../../shared/text.js';
import CriticalPrompt from './CriticalPrompt.jsx';

export default function SentencePanel({ sessionId, sentence }) {
  const tokens = tokenizeForDisplay(sentence.text).map((t, i) => ({ ...t, i })).filter((t) => t.isWord);
  const [picked, setPicked] = useState(new Set());
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const toggle = (i) => setPicked((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; });

  const analyse = async (withAttempt) => {
    setBusy(true); setErr(null);
    const attempt = withAttempt ? tokens.filter((t) => picked.has(t.i)).map((t) => t.text) : null;
    try { setResult(await api('POST', '/ai/split', { sessionId, sentence: sentence.text, attempt })); } catch (x) { setErr(x); } finally { setBusy(false); }
  };

  if (result) return <SplitResult sessionId={sessionId} result={result} />;

  return (
    <div className="stack">
      <span className="badge accent">Step 1 · Try first</span>
      <p style={{ margin: 0 }}><b>Find the main clause.</b> Tap the words that say <i>who or what</i> does <i>what</i>. Leave out extra parts (which…, that…, because…, lists, examples).</p>
      <div className="chips" aria-label="Words of the sentence">
        {tokens.map((t) => (
          <button key={t.i} type="button" aria-pressed={picked.has(t.i)} onClick={() => toggle(t.i)}>{t.text}</button>
        ))}
      </div>
      <ErrorBox error={err} />
      {busy ? <Spinner>Breaking the sentence into parts…</Spinner> : (
        <div className="row">
          <button className="primary" disabled={picked.size < 2} onClick={() => analyse(true)}>Check my main clause</button>
          <button className="ghost" onClick={() => analyse(false)}>I'm not sure, show me</button>
        </div>
      )}
    </div>
  );
}

function SplitResult({ sessionId, result }) {
  const mainMarks = [{ phrase: result.subject, cls: 's' }, { phrase: result.mainVerb, cls: 'v' }];
  return (
    <div className="stack">
      {result.attemptScore && (
        <div className={`alert ${result.attemptScore.recall >= 0.8 && result.attemptScore.precision >= 0.8 ? 'good' : result.attemptScore.recall >= 0.5 ? 'info' : 'warn'}`}>
          {result.attemptScore.feedback}
          <small style={{ display: 'block' }}>You found {Math.round(result.attemptScore.recall * 100)}% of the main clause; {Math.round(result.attemptScore.precision * 100)}% of your words were in it.</small>
        </div>
      )}
      <section>
        <h3>Main clause</h3>
        <div className="source" style={{ background: '#fffbea', borderColor: '#e6b800' }}>{highlight(result.mainClause, mainMarks)}</div>
        <dl className="kv" style={{ marginTop: 8 }}>
          <dt><mark className="s">Subject</mark></dt><dd>{result.subject}</dd>
          <dt><mark className="v">Verb</mark></dt><dd>{result.mainVerb}</dd>
        </dl>
      </section>
      {result.parts.length > 0 && (
        <section>
          <h3>The sentence in parts</h3>
          <ol className="parts">
            {result.parts.map((p, i) => (
              <li key={i} className={/main/i.test(p.role) ? 'main' : ''}>
                <div className="row" style={{ gap: 6 }}><span className="badge">{p.role || 'part'}</span>{p.connector && <span className="connector">{p.connector}</span>}</div>
                <div className="ptext">{p.text}</div>
                {p.explanation && <small>{p.explanation}</small>}
              </li>
            ))}
          </ol>
        </section>
      )}
      {result.connections && <section><h3>How the parts connect</h3><p>{result.connections}</p></section>}
      {result.references.length > 0 && (
        <section>
          <h3>What do these words refer to?</h3>
          <dl className="kv">
            {result.references.map((r, i) => (
              <div key={i} style={{ display: 'contents' }}>
                <dt>“{r.phrase}”</dt>
                <dd>→ {r.refersTo} <small>({r.kind})</small></dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {result.simpleVersion.length > 0 && (
        <section>
          <h3>In short sentences</h3>
          <ul style={{ margin: 0, paddingInlineStart: 20 }}>{result.simpleVersion.map((s, i) => <li key={i}>{s}</li>)}</ul>
        </section>
      )}
      <CriticalPrompt sessionId={sessionId} source="split" refId={result.id} chunkIds={result.chunkIds} />
    </div>
  );
}
