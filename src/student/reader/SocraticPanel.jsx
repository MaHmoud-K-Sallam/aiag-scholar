/**
 * Socratic mode (feature 5): the AI asks, hints, and only then reveals.
 *  - guiding question first
 *  - hint levels: 1 nudge, 2 clue, 3 explanation
 *  - "Show the answer" unlocks only after >= 1 attempt AND >= 1 hint
 *    (enforced on the server too)
 * Suggested questions push towards main claim, overall argument and inference.
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { ErrorBox, Spinner } from '../../components/common.jsx';
import CriticalPrompt from './CriticalPrompt.jsx';

const SUGGESTIONS = [
  "What is the writer's main claim?",
  'What is the overall argument of the passage?',
  'What can I infer from paragraph 2?',
  'How does paragraph 3 respond to paragraph 2?',
  "What is the writer's attitude in the last paragraph?",
];
const HINT_LABELS = { nudge: 'Nudge', clue: 'Clue', explanation: 'Explanation' };
const VERDICT = { correct: ['good', 'Correct'], partial: ['info', 'Partly right'], incorrect: ['warn', 'Not yet'] };

export default function SocraticPanel({ sessionId }) {
  const [question, setQuestion] = useState('');
  const [thread, setThread] = useState(null);
  const [notInPassage, setNotInPassage] = useState(null);
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState(null);

  const call = async (label, fn) => {
    setBusy(label); setErr(null);
    try { await fn(); } catch (x) { setErr(x); } finally { setBusy(null); }
  };

  const start = () => call('Thinking of a good question for you…', async () => {
    setNotInPassage(null);
    const r = await api('POST', '/ai/socratic/start', { sessionId, question });
    if (!r.inPassage) { setNotInPassage(r.message); return; }
    setThread(r);
  });

  if (!thread) {
    return (
      <div className="stack">
        <h2 style={{ marginBottom: 0 }}>Ask about the passage</h2>
        <p className="hint-text" style={{ margin: 0 }}>The tutor will not just give the answer. It will ask you questions and give hints, so you find the answer yourself.</p>
        <div className="suggestions">
          {SUGGESTIONS.map((s) => <button key={s} type="button" onClick={() => setQuestion(s)}>{s}</button>)}
        </div>
        <label className="field" htmlFor="q" style={{ marginBottom: 0 }}>Your question</label>
        <textarea id="q" dir="auto" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={500} style={{ minHeight: 64 }}
          placeholder="e.g. Why does the writer mention a postcode?" />
        {notInPassage && <div className="alert warn"><b>Not in the passage.</b> {notInPassage}</div>}
        <ErrorBox error={err} />
        {busy ? <Spinner>{busy}</Spinner> : <button className="primary" disabled={question.trim().length < 3} onClick={start}>Ask the tutor</button>}
      </div>
    );
  }

  return <Thread thread={thread} setThread={setThread} sessionId={sessionId} busy={busy} err={err} call={call}
    onNew={() => { setThread(null); setQuestion(''); setErr(null); }} />;
}

function Thread({ thread, setThread, sessionId, busy, err, call, onNew }) {
  const [answer, setAnswer] = useState('');
  const nextHint = ['nudge', 'clue', 'explanation'][thread.hintLevel];

  const attempt = () => call('Reading your answer…', async () => {
    setThread(await api('POST', `/ai/socratic/${thread.threadId}/attempt`, { text: answer }));
    setAnswer('');
  });
  const hint = () => call('Getting a hint…', async () => setThread(await api('POST', `/ai/socratic/${thread.threadId}/hint`, {})));
  const reveal = () => call('Getting the answer…', async () => setThread(await api('POST', `/ai/socratic/${thread.threadId}/reveal`, {})));

  // Hints are cumulative, so they are shown together; attempts follow with their feedback.
  const lastFollowUp = [...thread.attempts].reverse().find((a) => a.followUpQuestion)?.followUpQuestion;
  const lockedReason = thread.attempts.length === 0 && thread.hintLevel === 0
    ? 'Write an answer and use one hint first.'
    : thread.attempts.length === 0 ? 'Write an answer first.' : 'Use at least one hint first.';

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="badge accent">{thread.questionType.replace('_', ' ')}</span>
        <button className="small ghost" onClick={onNew}>New question</button>
      </div>
      <div className="bubble student"><div className="who">You asked</div>{thread.question}</div>
      {thread.deep && (
        <div className="alert info">This is a <b>big-picture</b> question. Separate the writer's <b>claim</b> from the <b>evidence</b>, and look for signal words like <i>yet, therefore, rather</i>.</div>
      )}
      <div className="bubble tutor"><div className="who">Tutor</div>{thread.guidingQuestion}</div>

      {thread.hints.map((h) => (
        <div key={h.level} className="bubble hint"><div className="who">Hint {h.level} · {HINT_LABELS[h.name]}</div>{h.text}</div>
      ))}

      {thread.attempts.map((a, i) => (
        <div key={i}>
          <div className="bubble student"><div className="who">Your answer {i + 1}</div>{a.text}</div>
          <div className={`alert ${VERDICT[a.verdict][0]}`}><b>{VERDICT[a.verdict][1]}.</b> {a.feedback}</div>
        </div>
      ))}
      {lastFollowUp && !thread.solved && !thread.revealed && <div className="bubble tutor"><div className="who">Tutor</div>{lastFollowUp}</div>}

      {!thread.revealed && !thread.solved && (
        <>
          <label className="field" htmlFor="ans" style={{ marginBottom: 0 }}>Your answer</label>
          <textarea id="ans" dir="auto" value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={1000}
            placeholder="Answer in your own words. Short is fine." />
        </>
      )}
      <ErrorBox error={err} />
      {busy ? <Spinner>{busy}</Spinner> : !thread.revealed && (
        <div className="stack">
          {!thread.solved && (
            <div className="row">
              <button className="primary" disabled={answer.trim().length < 2} onClick={attempt}>Check my answer</button>
              {nextHint && <button onClick={hint}>Hint {thread.hintLevel + 1}: {HINT_LABELS[nextHint]}</button>}
            </div>
          )}
          <div className="row">
            <button className="small" disabled={!thread.canReveal} onClick={reveal}>{thread.solved ? 'Compare with the model answer' : 'Show the answer'}</button>
            {!thread.canReveal && <small>🔒 {lockedReason}</small>}
          </div>
        </div>
      )}

      {thread.solved && !thread.revealed && <div className="alert good">Well done! You worked it out yourself.</div>}

      {thread.revealed && (
        <>
          <div className="bubble tutor">
            <div className="who">Answer</div>
            {thread.revealed.answer}
            {thread.revealed.evidenceQuote && <blockquote className="source" style={{ margin: '8px 0 0' }}>“{thread.revealed.evidenceQuote}”</blockquote>}
          </div>
          <CriticalPrompt sessionId={sessionId} source="socratic" refId={thread.threadId} chunkIds={thread.revealed.chunkIds} />
        </>
      )}
    </div>
  );
}
