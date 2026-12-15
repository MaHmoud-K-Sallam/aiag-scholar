/** Personal vocabulary list ("My words"): words saved while reading, with their sentence. */
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Arabic, ErrorBox, ListenButton, Spinner, highlight } from '../components/common.jsx';

export default function WordList({ code }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState(null);
  const [showAr, setShowAr] = useState({});

  useEffect(() => { api('GET', `/words?code=${encodeURIComponent(code)}`).then(setList).catch(setErr); }, [code]);

  const remove = async (id) => {
    try {
      await api('DELETE', `/words/${id}?code=${encodeURIComponent(code)}`);
      setList((l) => l.filter((w) => w.id !== id));
    } catch (x) { setErr(x); }
  };

  return (
    <main className="page">
      <h1>My words</h1>
      <p className="muted">Try to remember each meaning before you read it. Cover the definition and test yourself.</p>
      <ErrorBox error={err} />
      {!list && !err && <Spinner>Loading…</Spinner>}
      {list && (
        <div className="card">
          {list.length === 0 && <p style={{ margin: 0 }}>No saved words yet. While reading, tap a word and choose “Save to My words”.</p>}
          {list.map((w) => (
            <div key={w.id} className="word-entry">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div className="row" style={{ gap: 8 }}>
                  <h3 style={{ margin: 0 }}>{w.word}</h3>
                  {w.pronunciation && <small className="muted">{w.pronunciation}</small>}
                  <ListenButton text={w.word} />
                </div>
                <button className="small ghost danger" onClick={() => remove(w.id)} aria-label={`Remove ${w.word}`}>Remove</button>
              </div>
              {w.definition && <p style={{ margin: '4px 0' }}>{w.definition}</p>}
              {w.simplerWord && <small style={{ display: 'block' }}>Simpler word: <b>{w.simplerWord}</b></small>}
              {w.meaningHere && <small style={{ display: 'block' }}>In the text: {w.meaningHere}</small>}
              {w.sentence && <div className="source" style={{ margin: '6px 0' }}>{highlight(w.sentence, [{ phrase: w.word, cls: 'v' }])}</div>}
              {w.example && <small style={{ display: 'block' }}><i>Example: {w.example}</i></small>}
              {w.arabic && (showAr[w.id]
                ? <Arabic>{w.arabic}</Arabic>
                : <button className="small ghost" onClick={() => setShowAr((s) => ({ ...s, [w.id]: true }))}>Show Arabic</button>)}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
