/**
 * Passage library (feature 1, teacher side):
 *  - add a passage by pasting or uploading a file (.pdf, .docx, .pptx, .txt)
 *  - generate DRAFT tests with AI, then review/edit every item
 *  - make a passage available to students ("ready") or hide it ("draft")
 */
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { ErrorBox, Spinner } from '../components/common.jsx';
import { QUESTION_TYPES, TEST_BLUEPRINT } from '../../shared/instruments.js';
import FileImport from '../components/FileImport.jsx';

const t = (method, url, body) => api(method, url, body, { teacher: true });

export default function Passages({ onAuthError }) {
  const [list, setList] = useState(null);
  const [editing, setEditing] = useState(null); // passage id or 'new'
  const [err, setErr] = useState(null);

  const load = () => t('GET', '/teacher/passages').then(setList).catch((x) => (x.status === 401 ? onAuthError() : setErr(x)));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (editing) {
    return <Editor id={editing} list={list} onClose={() => { setEditing(null); load(); }} />;
  }
  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Passages</h2>
        <button className="primary" onClick={() => setEditing('new')}>+ Add passage</button>
      </div>
      <ErrorBox error={err} />
      {!list ? <Spinner>Loading…</Spinner> : (
        <div className="card">
          {list.length === 0 && <p style={{ margin: 0 }}>No passages yet.</p>}
          {list.map((p) => (
            <div key={p.id} className="list-item">
              <div>
                <div style={{ fontWeight: 600 }}>{p.title}</div>
                <small>
                  <span className={`badge ${p.status === 'ready' ? 'good' : 'warn'}`}>{p.status === 'ready' ? 'Available' : 'Draft'}</span>{' '}
                  {p.level} · {p.wordCount} words · pre-test {p.tests?.pre?.length || 0} / post-test {p.tests?.post?.length || 0} items · {p.sessions} student sessions
                </small>
              </div>
              <button className="small" onClick={() => setEditing(p.id)}>Edit</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const blankItem = (type = 'detail') => ({ type, stem: '', options: ['', '', '', ''], answer: 0 });
/** Next item follows the study blueprint (Q1 vocab, Q2 main claim, ...). */
const nextType = (n) => TEST_BLUEPRINT[n] || 'detail';

function Editor({ id, list, onClose }) {
  const [p, setP] = useState(() => (id === 'new' ? { title: '', level: 'C1', text: '', tests: { pre: [], post: [] }, status: 'draft' } : structuredClone(list.find((x) => x.id === id))));
  const isNew = !p.id; // becomes false once the passage has been created
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState(null);
  const [msg, setMsg] = useState(null);
  const [phase, setPhase] = useState('pre');

  const run = async (label, fn) => {
    setBusy(label); setErr(null); setMsg(null);
    try { await fn(); } catch (x) { setErr(x); } finally { setBusy(null); }
  };

  const save = (extra = {}) => run('Saving…', async () => {
    if (isNew) {
      const created = await t('POST', '/teacher/passages', { title: p.title, level: p.level, text: p.text });
      setP(created);
      setMsg('Passage created. Now generate or write the tests.');
      return created;
    }
    const updated = await t('PUT', `/teacher/passages/${p.id}`, { title: p.title, level: p.level, text: p.text, tests: p.tests, ...extra });
    setP(updated);
    setMsg(extra.status === 'ready' ? 'Saved. Students can now choose this passage.' : 'Saved.');
  });

  const generate = () => run('The AI is writing draft tests (this can take up to a minute)…', async () => {
    const updated = await t('POST', `/teacher/passages/${p.id}/generate-tests`, {});
    setP(updated);
    setMsg('Draft tests created. Please check every item, especially the correct answers, before making the passage available.');
  });

  const remove = () => {
    if (!window.confirm(`Delete "${p.title}"? Student results already collected stay in the data file.`)) return;
    run('Deleting…', async () => { await t('DELETE', `/teacher/passages/${p.id}`); onClose(); });
  };

  const items = p.tests?.[phase] || [];
  const setItems = (fn) => setP((x) => ({ ...x, tests: { ...x.tests, [phase]: fn(x.tests?.[phase] || []) } }));
  const setItem = (i, patch) => setItems((arr) => arr.map((q, k) => (k === i ? { ...q, ...patch } : q)));

  return (
    <div className="stack">
      <div className="row"><button className="small ghost" onClick={onClose}>← Back to library</button></div>
      <div className="card stack">
        <h2>{isNew ? 'Add a passage' : 'Edit passage'}</h2>
        {!isNew && p.sessions > 0 && <div className="alert warn">{p.sessions} students have already used this passage. Changing the text or tests now will make results harder to compare.</div>}
        <label className="field" htmlFor="title">Title</label>
        <input id="title" type="text" value={p.title} onChange={(e) => setP({ ...p, title: e.target.value })} />
        <div className="row">
          <label className="field" htmlFor="level" style={{ margin: 0 }}>Level</label>
          <select id="level" value={p.level} onChange={(e) => setP({ ...p, level: e.target.value })} style={{ width: 'auto' }}>
            <option>B2</option><option>C1</option><option>C2</option>
          </select>
          <span className="grow" />
          <FileImport onError={setErr} onText={(d) => setP((x) => ({ ...x, text: d.text, title: x.title || d.title }))} />
        </div>
        <label className="field" htmlFor="text">Text (leave a blank line between paragraphs)</label>
        <textarea id="text" dir="auto" value={p.text} onChange={(e) => setP({ ...p, text: e.target.value })} style={{ minHeight: 260, fontFamily: 'var(--font-read)' }} />
        <ErrorBox error={err} />
        {msg && <div className="alert good">{msg}</div>}
        {busy ? <Spinner>{busy}</Spinner> : (
          <div className="row">
            <button className="primary" disabled={!p.title.trim() || p.text.trim().length < 200} onClick={() => save()}>{isNew ? 'Create passage' : 'Save changes'}</button>
            {!isNew && <button className="danger ghost" onClick={remove}>Delete passage</button>}
          </div>
        )}
      </div>

      {!isNew && (
        <div className="card stack">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0 }}>Tests</h2>
            <span className={`badge ${p.status === 'ready' ? 'good' : 'warn'}`}>{p.status === 'ready' ? 'Available to students' : 'Draft: hidden from students'}</span>
          </div>
          <p className="muted" style={{ margin: 0 }}>
            10 multiple-choice items each, following the study blueprint: Q1 word meaning, Q2 main claim, Q3 word meaning, Q4 pronoun reference,
            Q5 word meaning, Q6 noun phrase, Q7 detail, Q8 word meaning, Q9 inference, Q10 overall argument.
            The post-test should ask the same <i>types</i> about different parts of the text (parallel form). If the post-test is empty,
            the same pre-test questions are reused, as in the original pilot study.
          </p>
          <div className="row">
            <button disabled={!!busy} onClick={generate}>✨ Generate draft tests with AI</button>
            <small>Replaces the current tests. Always review the result.</small>
          </div>
          <div className="seg" role="tablist">
            <button aria-pressed={phase === 'pre'} onClick={() => setPhase('pre')}>Pre-test ({p.tests?.pre?.length || 0})</button>
            <button aria-pressed={phase === 'post'} onClick={() => setPhase('post')}>Post-test ({p.tests?.post?.length || 0})</button>
          </div>
          {items.map((q, i) => (
            <div key={i} className="card" style={{ boxShadow: 'none', marginBottom: 0 }}>
              <div className="row">
                <b>{i + 1}.</b>
                <select value={q.type} onChange={(e) => setItem(i, { type: e.target.value })} style={{ width: 'auto' }} aria-label="Question type">
                  {Object.entries(QUESTION_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <span className="grow" />
                <button className="small ghost danger" onClick={() => setItems((arr) => arr.filter((_, k) => k !== i))}>Remove</button>
              </div>
              <textarea value={q.stem} onChange={(e) => setItem(i, { stem: e.target.value })} placeholder="Question" style={{ minHeight: 56, marginTop: 8 }} />
              {q.options.map((o, k) => (
                <div key={k} className="row" style={{ marginTop: 6, flexWrap: 'nowrap' }}>
                  <label title="Correct answer" style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                    <input type="radio" name={`ans-${phase}-${i}`} checked={q.answer === k} onChange={() => setItem(i, { answer: k })} />
                    <b>{'ABCD'[k]}</b>
                  </label>
                  <input type="text" value={o} onChange={(e) => setItem(i, { options: q.options.map((x, j) => (j === k ? e.target.value : x)) })} />
                </div>
              ))}
              <small>Select the radio button next to the correct option.</small>
            </div>
          ))}
          <div className="row">
            <button className="small" onClick={() => setItems((arr) => [...arr, blankItem(nextType(arr.length))])}>+ Add item</button>
          </div>
          {busy ? null : (
            <div className="row">
              <button onClick={() => save()}>Save tests</button>
              {p.status === 'ready'
                ? <button onClick={() => save({ status: 'draft' })}>Hide from students</button>
                : <button className="primary" disabled={!p.tests?.pre?.length} onClick={() => save({ status: 'ready' })}>Save and make available</button>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
