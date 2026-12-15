/**
 * Pre-/post-test: 10 multiple-choice questions, NO tools (the passage is shown as
 * plain text). Answers are kept in localStorage while working so a reload
 * does not lose them. Scoring happens on the server.
 */
import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { ErrorBox, Modal, Spinner } from '../components/common.jsx';

export default function TestView({ session, passage, onSubmitted }) {
  const [test, setTest] = useState(null);
  const [err, setErr] = useState(null);
  const draftKey = `aiag.draft.${session.id}.${session.stage}`;
  const [answers, setAnswers] = useState(() => { try { return JSON.parse(localStorage.getItem(draftKey)) || {}; } catch { return {}; } });
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showText, setShowText] = useState(true);

  useEffect(() => { api('GET', `/sessions/${session.id}/test`).then(setTest).catch(setErr); }, [session.id]);
  useEffect(() => { localStorage.setItem(draftKey, JSON.stringify(answers)); }, [answers, draftKey]);

  const answered = useMemo(() => (test ? test.items.filter((q) => Number.isInteger(answers[q.id])).length : 0), [test, answers]);

  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      const s = await api('POST', `/sessions/${session.id}/test`, { answers });
      localStorage.removeItem(draftKey);
      onSubmitted(s);
    } catch (x) { setErr(x); setConfirm(false); } finally { setBusy(false); }
  };

  if (!test) return err ? <ErrorBox error={err} /> : <Spinner>Loading questions…</Spinner>;
  const isPre = test.phase === 'pre';

  return (
    <>
      <div className="card soft">
        <h1 style={{ marginBottom: 4 }}>{isPre ? 'Questions before reading with AI' : 'Questions after reading with AI'}</h1>
        <p style={{ margin: 0 }}>
          Answer on your own. <b>No tools or AI</b> in this part. You can read the passage while you answer.
          {!isPre && ' These questions are similar to the first ones, but not the same.'}
        </p>
      </div>
      <div className="test-layout">
        <section className="card passage-col" aria-label="Passage">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0 }}>{passage.title}</h2>
            <button className="small ghost" onClick={() => setShowText((v) => !v)}>{showText ? 'Hide text' : 'Show text'}</button>
          </div>
          {showText && (
            <div className="passage" style={{ marginTop: 12 }}>
              {passage.paragraphs.map((p) => (
                <p key={p.index}><span className="pnum">{p.index + 1}</span>{p.sentences.map((s) => s.text).join(' ')}</p>
              ))}
            </div>
          )}
        </section>
        <section className="card" aria-label="Questions">
          {test.items.map((q, i) => (
            <fieldset key={q.id} className="q" style={{ border: 0, margin: 0, padding: '16px 0' }}>
              <legend className="stem">{i + 1}. {q.stem}</legend>
              {q.options.map((opt, k) => (
                <label key={k} className={`opt ${answers[q.id] === k ? 'checked' : ''}`}>
                  <input type="radio" name={q.id} checked={answers[q.id] === k} onChange={() => setAnswers((a) => ({ ...a, [q.id]: k }))} />
                  <span><b>{'ABCD'[k]}.</b> {opt}</span>
                </label>
              ))}
            </fieldset>
          ))}
          <div className="sticky-foot row">
            <span className="grow muted">{answered} of {test.items.length} answered</span>
            <button className="primary" disabled={answered < test.items.length} onClick={() => setConfirm(true)}>Submit answers</button>
          </div>
          <ErrorBox error={err} />
        </section>
      </div>
      {confirm && (
        <Modal onClose={() => setConfirm(false)} label="Confirm submit">
          <h2>Submit your answers?</h2>
          <p>You cannot change them after this.</p>
          <div className="row">
            <button className="primary" disabled={busy} onClick={submit}>{busy ? 'Saving…' : 'Yes, submit'}</button>
            <button onClick={() => setConfirm(false)}>Go back</button>
          </div>
        </Modal>
      )}
    </>
  );
}
