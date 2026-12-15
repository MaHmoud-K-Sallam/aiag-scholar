/**
 * Study flow (feature 7). The server owns the stage; this component renders
 * whatever stage the session is in, so reloading the page resumes correctly.
 *
 * confidence_pre -> pretest -> effort_pre -> reading -> posttest -> survey -> done
 */
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { ErrorBox, Likert, Spinner, YesNo } from '../components/common.jsx';
import {
  CONFIDENCE_QUESTION, CONFIDENCE_LABELS, EFFORT_QUESTION, EFFORT_LABELS, STRATEGIES,
  HELPFULNESS_QUESTION, HELPFULNESS_LABELS, MOST_HELPFUL_QUESTION, STAGES,
} from '../../shared/instruments.js';
import TestView from './TestView.jsx';
import ScaffoldReader from './reader/ScaffoldReader.jsx';
import StandardReader from './reader/StandardReader.jsx';

export default function StudyFlow({ session, setSession, student, onExit }) {
  const [passage, setPassage] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    api('GET', `/passages/${session.passageId}`).then(setPassage).catch(setErr);
    // Re-sync stage from the server (e.g. after a reload in another tab)
    api('GET', `/sessions/${session.id}`).then(setSession).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id]);

  /** POST to a session step; the server returns the updated session. */
  const step = async (path, body) => {
    const s = await api('POST', `/sessions/${session.id}/${path}`, body);
    setSession(s);
    window.scrollTo({ top: 0 });
    return s;
  };

  if (err) return <main className="page"><ErrorBox error={err} /></main>;
  if (!passage) return <main className="page"><Spinner>Loading the passage…</Spinner></main>;

  const stageIndex = STAGES.indexOf(session.stage);
  const progress = (
    <ol className="steps" aria-label={`Step ${stageIndex + 1} of ${STAGES.length}`}>
      {STAGES.map((s, i) => <li key={s} className={i < stageIndex ? 'done' : i === stageIndex ? 'now' : ''} />)}
    </ol>
  );

  switch (session.stage) {
    case 'confidence_pre':
      return <Page progress={progress}><ConfidenceStep title={passage.title} onSubmit={(value) => step('confidence', { value })} /></Page>;
    case 'pretest':
    case 'posttest':
      return (
        <main className="page wide">
          {progress}
          <TestView key={session.stage} session={session} passage={passage} onSubmitted={(s) => { setSession(s); window.scrollTo({ top: 0 }); }} />
        </main>
      );
    case 'effort_pre':
      return <Page progress={progress}><EffortStep onSubmit={(value, strategies) => step('effort', { value, strategies })} /></Page>;
    case 'reading':
      return (
        <main className="page wide">
          {progress}
          {session.group === 'scaffold'
            ? <ScaffoldReader session={session} passage={passage} student={student} onFinish={(summary) => step('finish-reading', { summary })} />
            : <StandardReader session={session} passage={passage} onFinish={() => step('finish-reading', {})} />}
        </main>
      );
    case 'survey':
      return <Page progress={progress}><SurveyStep group={session.group} onSubmit={(b) => step('survey', b)} /></Page>;
    default:
      return <Page progress={progress}><Done group={session.group} code={student.code} onExit={onExit} /></Page>;
  }
}

const Page = ({ progress, children }) => <main className="page">{progress}{children}</main>;

/** Shared submit helper: shows errors, disables while sending. */
function useSubmit(fn) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const run = async (...args) => {
    setBusy(true); setErr(null);
    try { await fn(...args); } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  return { busy, err, run };
}

function ConfidenceStep({ title, onSubmit }) {
  const [v, setV] = useState(null);
  const { busy, err, run } = useSubmit(onSubmit);
  return (
    <div className="card stack">
      <span className="badge accent">Before you start</span>
      <h1>{title}</h1>
      <label className="field">{CONFIDENCE_QUESTION}</label>
      <Likert value={v} onChange={setV} labels={CONFIDENCE_LABELS} name="confidence" />
      <ErrorBox error={err} />
      <button className="primary" disabled={!v || busy} onClick={() => run(v)}>Continue to the first questions</button>
    </div>
  );
}

function EffortStep({ onSubmit }) {
  const [v, setV] = useState(null);
  const [st, setSt] = useState({});
  const { busy, err, run } = useSubmit(onSubmit);
  const complete = v && STRATEGIES.every(({ key }) => typeof st[key] === 'boolean');
  return (
    <div className="card stack">
      <span className="badge accent">About the questions you just answered</span>
      <label className="field">{EFFORT_QUESTION}</label>
      <Likert value={v} onChange={setV} labels={EFFORT_LABELS} name="effort" />
      <h3 style={{ marginTop: 20 }}>While reading, what did you do?</h3>
      {STRATEGIES.map(({ key, label }) => (
        <div key={key} className="row" style={{ justifyContent: 'space-between' }}>
          <span className="grow">{label}</span>
          <YesNo value={st[key]} onChange={(val) => setSt((s) => ({ ...s, [key]: val }))} label={label} />
        </div>
      ))}
      <ErrorBox error={err} />
      <button className="primary" disabled={!complete || busy} onClick={() => run(v, st)}>Continue to reading with AI support</button>
    </div>
  );
}

function SurveyStep({ group, onSubmit }) {
  const [effort, setEffort] = useState(null);
  const [helpfulness, setHelp] = useState(null);
  const [confidence, setConf] = useState(null);
  const [mostHelpful, setMost] = useState('');
  const { busy, err, run } = useSubmit(onSubmit);
  const ok = effort && helpfulness && confidence && mostHelpful.trim().length > 1;
  return (
    <div className="card stack">
      <span className="badge accent">Last step</span>
      <label className="field">{EFFORT_QUESTION}</label>
      <Likert value={effort} onChange={setEffort} labels={EFFORT_LABELS} name="effort" />
      <label className="field" style={{ marginTop: 16 }}>{HELPFULNESS_QUESTION}</label>
      <Likert value={helpfulness} onChange={setHelp} labels={HELPFULNESS_LABELS} name="helpfulness" />
      <label className="field" htmlFor="most" style={{ marginTop: 16 }}>{MOST_HELPFUL_QUESTION}</label>
      <small>{group === 'scaffold'
        ? 'For example: sentence splitter, word help, Arabic hints, Socratic questions and hints, "Check the AI", writing a summary…'
        : 'For example: the summary, the translation…'} You can write in English or Arabic.</small>
      <textarea id="most" dir="auto" value={mostHelpful} onChange={(e) => setMost(e.target.value)} maxLength={1000} />
      <label className="field" style={{ marginTop: 16 }}>{CONFIDENCE_QUESTION}</label>
      <Likert value={confidence} onChange={setConf} labels={CONFIDENCE_LABELS} name="confidence" />
      <ErrorBox error={err} />
      <button className="primary" disabled={!ok || busy} onClick={() => run({ effort, helpfulness, confidence, mostHelpful })}>Finish</button>
    </div>
  );
}

function Done({ group, code, onExit }) {
  return (
    <div className="card stack" style={{ textAlign: 'center' }}>
      <h1>Thank you!</h1>
      <p>You have finished this passage. Your answers are saved under your anonymous code <b>{code}</b>.</p>
      {group === 'scaffold' && <p>You can review the words you saved under <b>My words</b>.</p>}
      <div className="row" style={{ justifyContent: 'center' }}>
        <button className="primary" onClick={onExit}>Back to passages</button>
      </div>
    </div>
  );
}
