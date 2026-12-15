/**
 * "Standard AI" comparison condition: plain summary + plain translation.
 * Deliberately NO scaffolding: no guessing first, no hints, no critical prompts,
 * no summary requirement. Only the general "AI can be wrong" notice (ethics).
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { AiNotice, Arabic, ErrorBox, Spinner } from '../../components/common.jsx';
import PassageText from './PassageText.jsx';

export default function StandardReader({ session, passage, onFinish }) {
  const [summary, setSummary] = useState(null);
  const [selected, setSelected] = useState(null);       // {id, text, label}
  const [translations, setTranslations] = useState({}); // id -> Arabic
  const [panelOpen, setPanelOpen] = useState(false);    // bottom sheet on phones
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState(null);
  const [finishing, setFinishing] = useState(false);

  const run = async (label, fn) => {
    setPanelOpen(true); setBusy(label); setErr(null);
    try { await fn(); } catch (x) { setErr(x); } finally { setBusy(null); }
  };
  const summarize = () => run('Summarizing…', async () => {
    setSummary((await api('POST', '/ai/standard/summary', { sessionId: session.id })).summary);
  });
  const translate = (item) => {
    setSelected(item);
    if (translations[item.id]) { setPanelOpen(true); return; }
    run('Translating…', async () => {
      const r = await api('POST', '/ai/standard/translate', { sessionId: session.id, text: item.text });
      setTranslations((t) => ({ ...t, [item.id]: r.translation }));
    });
  };

  const finish = async () => { setFinishing(true); try { await onFinish(); } catch (x) { setErr(x); setFinishing(false); } };

  return (
    <>
      <div className="card soft" style={{ padding: 14 }}><AiNotice /></div>
      <div className="reader">
        <section className="card" aria-label="Passage">
          <h1 style={{ fontSize: '1.35rem' }}>{passage.title}</h1>
          <div className="toolbar">
            <button className="primary small" disabled={!!busy} onClick={summarize}>Summarize the passage</button>
          </div>
          <p className="hint-text">Tap a sentence to translate it into Arabic, or translate a whole paragraph.</p>
          <PassageText
            paragraphs={passage.paragraphs}
            mode="sentences"
            activeSentenceId={selected?.id}
            onSentence={(s) => translate({ id: s.id, text: s.text, label: 'Sentence' })}
            paragraphExtra={(p) => (
              <div style={{ margin: '-8px 0 14px' }}>
                <button className="small ghost" onClick={() => translate({ id: `para-${p.index}`, text: p.sentences.map((s) => s.text).join(' '), label: `Paragraph ${p.index + 1}` })}>
                  Translate paragraph {p.index + 1}
                </button>
              </div>
            )}
          />
          <div className="sticky-foot row">
            <span className="grow muted">When you are ready, continue to the questions.</span>
            <button className="primary" disabled={finishing} onClick={finish}>Finish reading</button>
          </div>
        </section>
        <aside className={`card tool-panel ${panelOpen ? 'open' : ''}`} aria-label="AI output">
          <div className="row sheet-close" style={{ justifyContent: 'flex-end', marginTop: -8 }}>
            <button className="small ghost" onClick={() => setPanelOpen(false)} aria-label="Close">Close ✕</button>
          </div>
          <div className="stack">
            <ErrorBox error={err} />
            {busy && <Spinner>{busy}</Spinner>}
            {!busy && !summary && !(selected && translations[selected.id]) && (
              <p className="muted" style={{ margin: 0 }}>The summary and translations will appear here.</p>
            )}
            {selected && translations[selected.id] && (
              <div>
                <h3>Translation · {selected.label}</h3>
                <Arabic>{translations[selected.id]}</Arabic>
              </div>
            )}
            {summary && (
              <div className="panel-section">
                <h3>Summary</h3>
                <p>{summary}</p>
              </div>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
