/**
 * Easy English (B1 / A2).
 *  - Simplify one section (tap the button under it in the text), or the whole text
 *    section by section, with hard word -> easy word tables and Listen buttons.
 *  - Practice texts only: a summary of the whole text in easy English.
 *    (In the study, students write their own summary first in the Study guide.)
 * After reading the easy version, students are sent back to the original text.
 */
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
import { ErrorBox, ListenButton, Spinner, highlight } from '../../components/common.jsx';
import CriticalPrompt, { SourceCheck } from './CriticalPrompt.jsx';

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

const paraLabel = (s) => (s.paraStart === s.paraEnd ? `paragraph ${s.paraStart + 1}` : `paragraphs ${s.paraStart + 1}–${s.paraEnd + 1}`);

/** One simplified section: easy text, word table, and the original to reread. */
function SectionResult({ r, level, showOriginal = true }) {
  return (
    <div className="stack">
      <div className="easy-text" dir="ltr">{highlight(r.simplified, r.replacements.map((x) => ({ phrase: x.simple, cls: 's' })))}</div>
      <div className="row"><ListenButton text={r.simplified} label="Listen" /></div>
      {r.replacements.length > 0 && (
        <details>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Hard words → easy words ({r.replacements.length})</summary>
          <div className="table-wrap" style={{ marginTop: 6 }}>
            <table className="vocab-table">
              <thead><tr><th>Hard word (original)</th><th>Easy word ({level})</th><th /></tr></thead>
              <tbody>
                {r.replacements.map((x, i) => (
                  <tr key={i}><td><b>{x.original}</b></td><td>{x.simple}</td><td><ListenButton text={x.original} label="Say" /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {showOriginal && (
        <div className="alert info">
          <b>Now read the original again.</b> Can you find the hard words in it? The real text has more detail and the writer’s exact meaning.
          <blockquote className="source" style={{ margin: '8px 0 0', whiteSpace: 'pre-line' }}>
            {highlight(r.original, r.replacements.map((x) => ({ phrase: x.original, cls: 'v' })))}
          </blockquote>
        </div>
      )}
    </div>
  );
}

export default function EasyEnglish({ sessionId, sections, section, level, onLevel, practice = false }) {
  const [view, setView] = useState(section == null ? 'start' : 'section');
  const [one, setOne] = useState(null);
  const [all, setAll] = useState([]);            // results for "whole text"
  const [allState, setAllState] = useState('idle'); // idle | running | done | stopped
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState(null);
  const stopRef = useRef(false);

  // One section, chosen with the button under it in the text.
  useEffect(() => {
    if (section == null) return undefined;
    let cancelled = false;
    setView('section'); setBusy('Writing it in easy English…'); setErr(null); setOne(null);
    api('POST', '/ai/simplify', { sessionId, section, level })
      .then((r) => { if (!cancelled) setOne(r); })
      .catch((x) => { if (!cancelled) setErr(x); })
      .finally(() => { if (!cancelled) setBusy(null); });
    return () => { cancelled = true; };
  }, [sessionId, section, level]);

  // A level change makes earlier whole-text results / summary outdated.
  useEffect(() => { setAll([]); setAllState('idle'); setSummary(null); stopRef.current = true; }, [level]);

  const simplifyAll = async (from = 0) => {
    setView('all'); setErr(null); setAllState('running'); stopRef.current = false;
    if (from === 0) setAll([]);
    for (let i = from; i < sections.length; i++) {
      if (stopRef.current) { setAllState('stopped'); return; }
      try {
        const r = await api('POST', '/ai/simplify', { sessionId, section: i, level });
        setAll((a) => [...a.filter((x) => x.section !== i), r].sort((x, y) => x.section - y.section));
      } catch (x) { setErr(x); setAllState('stopped'); return; }
    }
    setAllState('done');
  };

  const summarize = async () => {
    setView('summary'); setBusy('Summarizing the whole text…'); setErr(null);
    try { setSummary(await api('POST', '/ai/easy-summary', { sessionId, level })); } catch (x) { setErr(x); } finally { setBusy(null); }
  };

  const tooLongForAll = sections.length > 12;

  return (
    <div className="stack">
      <h2 style={{ marginBottom: 0 }}>Easy English</h2>
      <LevelPicker level={level} onChange={onLevel} />
      <div className="row">
        {practice && <button className={view === 'summary' ? 'primary small' : 'small'} onClick={summarize} disabled={!!busy || allState === 'running'}>📝 Summarize in easy English</button>}
        <button className={view === 'all' ? 'primary small' : 'small'} onClick={() => simplifyAll(0)} disabled={!!busy || allState === 'running'}>
          ✨ Simplify the whole text
        </button>
      </div>
      <small className="muted">
        Or tap <b>“Simplify section”</b> under any part of the text. The text has {sections.length} section{sections.length === 1 ? '' : 's'}.
        {tooLongForAll && ' Long text: simplifying all of it takes a while and uses many AI requests.'}
      </small>
      <ErrorBox error={err} />
      {busy && <Spinner>{busy}</Spinner>}

      {view === 'start' && !busy && (
        <p className="muted" style={{ margin: 0 }}>Choose a level, then simplify one section, the whole text{practice ? ', or get a summary' : ''}.</p>
      )}

      {view === 'section' && one && (
        <>
          <span className="badge accent">Section {one.section + 1} · {paraLabel(one)} · {level}</span>
          <SectionResult r={one} level={level} />
          <CriticalPrompt sessionId={sessionId} source="simplify" refId={`s${one.section}-${level}`} chunkIds={one.chunkIds} />
        </>
      )}

      {view === 'all' && (
        <>
          {allState === 'running' && <Spinner>Simplifying section {Math.min(all.length + 1, sections.length)} of {sections.length}…</Spinner>}
          {all.map((r) => (
            <section key={r.section} className="stack">
              <span className="badge accent">Section {r.section + 1} of {sections.length} · {paraLabel(r)}</span>
              <SectionResult r={r} level={level} showOriginal={false} />
            </section>
          ))}
          {allState === 'running' && <button className="small ghost" onClick={() => { stopRef.current = true; }}>Stop</button>}
          {allState === 'stopped' && all.length < sections.length && (
            <button className="small" onClick={() => simplifyAll(all.length)}>Continue from section {all.length + 1}</button>
          )}
          {allState === 'done' && (
            <>
              <div className="alert info"><b>Now read the original text again.</b> The easy version helps you start; the real text has the exact meaning.</div>
              <ListenButton text={all.map((r) => r.simplified).join(' ')} label="Listen to the whole easy version" />
            </>
          )}
        </>
      )}

      {view === 'summary' && summary && (
        <>
          <div className="guide-box ai">
            <h4>Summary in easy English ({level}) · check it against the text</h4>
            <p style={{ margin: '0 0 8px' }}><b>General idea:</b> {summary.generalIdea}</p>
            <ol style={{ margin: 0, paddingInlineStart: 20 }}>
              {summary.mainIdeas.map((m, i) => (
                <li key={i} style={{ marginBottom: 8 }}>
                  {m.idea}
                  {m.subIdeas.length > 0 && <ul>{m.subIdeas.map((s, k) => <li key={k}>{s}</li>)}</ul>}
                  <div style={{ marginTop: 4 }}><SourceCheck sessionId={sessionId} chunkIds={m.chunkIds} source="easy-summary" label="Where is this in the text?" /></div>
                </li>
              ))}
            </ol>
            <div style={{ marginTop: 8 }}><ListenButton text={`${summary.generalIdea} ${summary.mainIdeas.map((m) => m.idea).join('. ')}`} label="Listen to the summary" /></div>
          </div>
          <CriticalPrompt sessionId={sessionId} source="easy-summary" refId={`sum-${level}`} chunkIds={summary.mainIdeas.flatMap((m) => m.chunkIds)} />
        </>
      )}
    </div>
  );
}
