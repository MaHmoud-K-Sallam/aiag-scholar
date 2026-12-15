/**
 * Easy English: one paragraph rewritten at B1 or A2 level, with the hard words
 * and their easy replacements. The student then rereads the ORIGINAL paragraph,
 * so the simple version is a bridge to the real text, not a replacement.
 */
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { ErrorBox, ListenButton, Spinner, highlight } from '../../components/common.jsx';
import CriticalPrompt from './CriticalPrompt.jsx';

export const LEVELS = [
  ['B1', 'B1 · intermediate'],
  ['A2', 'A2 · basic'],
];

export function LevelPicker({ level, onChange, label = 'Level' }) {
  return (
    <div className="row" style={{ gap: 6 }}>
      <small className="muted">{label}:</small>
      <div className="seg" role="radiogroup" aria-label={label}>
        {LEVELS.map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={level === v} aria-pressed={level === v} onClick={() => onChange(v)}>{l}</button>
        ))}
      </div>
    </div>
  );
}

export default function EasyEnglish({ sessionId, paragraph, original, level, onLevel }) {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  useEffect(() => {
    if (paragraph == null) return;
    let cancelled = false;
    setBusy(true); setErr(null); setResult(null);
    api('POST', '/ai/simplify', { sessionId, paragraph, level })
      .then((r) => { if (!cancelled) setResult(r); })
      .catch((x) => { if (!cancelled) setErr(x); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [sessionId, paragraph, level]);

  return (
    <div className="stack">
      <h2 style={{ marginBottom: 0 }}>Easy English</h2>
      <LevelPicker level={level} onChange={onLevel} />
      {paragraph == null ? (
        <p className="muted" style={{ margin: 0 }}>Tap <b>“Simplify”</b> under any paragraph to read it in easy English.</p>
      ) : (
        <>
          <span className="badge accent">Paragraph {paragraph + 1} · {level}</span>
          <ErrorBox error={err} />
          {busy && <Spinner>Writing it in easy English…</Spinner>}
          {result && (
            <>
              <div className="easy-text" dir="ltr">
                {highlight(result.simplified, result.replacements.map((r) => ({ phrase: r.simple, cls: 's' })))}
              </div>
              <div className="row"><ListenButton text={result.simplified} label="Listen" /></div>
              {result.replacements.length > 0 && (
                <div className="table-wrap">
                  <table className="vocab-table">
                    <thead><tr><th>Hard word (C1)</th><th>Easy word ({level})</th><th /></tr></thead>
                    <tbody>
                      {result.replacements.map((r, i) => (
                        <tr key={i}><td><b>{r.original}</b></td><td>{r.simple}</td><td><ListenButton text={r.original} label="Say" /></td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="alert info">
                <b>Now read the original paragraph again.</b> Can you find the hard words above in it? The real text has more detail
                and the writer’s exact meaning.
                <blockquote className="source" style={{ margin: '8px 0 0' }}>{highlight(original, result.replacements.map((r) => ({ phrase: r.original, cls: 'v' })))}</blockquote>
              </div>
              <CriticalPrompt sessionId={sessionId} source="simplify" refId={`p${paragraph}-${level}`} chunkIds={result.chunkIds} />
            </>
          )}
        </>
      )}
    </div>
  );
}
