/**
 * Student side.
 *  - Study:    welcome -> consent -> anonymous code -> passage library -> study flow
 *  - Practice: welcome -> short notice -> anonymous code -> "My texts" (own texts, all tools)
 * Only the anonymous code and group are kept in localStorage (no personal data).
 */
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import TopBar from '../components/TopBar.jsx';
import { ErrorBox, Spinner } from '../components/common.jsx';
import Consent from './Consent.jsx';
import StudyFlow from './StudyFlow.jsx';
import WordList from './WordList.jsx';
import Practice from './Practice.jsx';

const KEY = 'aiag.student';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
const homeFor = (s) => (s?.group === 'practice' ? 'practice' : 'library');

export default function StudentApp() {
  const [student, setStudent] = useState(load);
  const [view, setView] = useState(student ? homeFor(student) : 'welcome');
  const [session, setSession] = useState(null);
  const [consentKind, setConsentKind] = useState('study');

  const remember = (s) => { localStorage.setItem(KEY, JSON.stringify(s)); setStudent(s); };
  const signOut = () => { localStorage.removeItem(KEY); setStudent(null); setSession(null); setView('welcome'); };
  const practiceOnly = student?.group === 'practice';

  return (
    <>
      <TopBar>
        {student && (
          <>
            {!practiceOnly && <button className="small ghost" onClick={() => { setSession(null); setView('library'); }}>Passages</button>}
            <button className="small ghost" onClick={() => { setSession(null); setView('practice'); }}>My texts</button>
            <button className="small ghost" onClick={() => setView('words')}>My words</button>
            <span className="code-chip" title="Your anonymous code">{student.code}</span>
            <button className="small ghost" onClick={signOut} title="Leave on this device">Exit</button>
          </>
        )}
        {!student && <a href="#/about" className="small" style={{ fontSize: '.9rem' }}>About the research</a>}
      </TopBar>
      {view === 'welcome' && (
        <Welcome
          onStudy={() => { setConsentKind('study'); setView('consent'); }}
          onPractice={() => { setConsentKind('practice'); setView('consent'); }}
          onResume={(s) => { remember(s); setView(homeFor(s)); }}
        />
      )}
      {view === 'consent' && (
        <Consent practice={consentKind === 'practice'} onAccept={(s) => { remember(s); setView('newcode'); }} onDecline={() => setView('welcome')} />
      )}
      {view === 'newcode' && <NewCode code={student?.code} onNext={() => setView(homeFor(student))} />}
      {view === 'library' && student && <Library student={student} onOpen={(s) => { setSession(s); setView('study'); }} onPractice={() => setView('practice')} />}
      {view === 'study' && session && (
        <StudyFlow session={session} setSession={setSession} student={student} onExit={() => { setSession(null); setView('library'); }} />
      )}
      {view === 'practice' && student && <Practice student={student} />}
      {view === 'words' && student && <WordList code={student.code} />}
    </>
  );
}

function Welcome({ onStudy, onPractice, onResume }) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const resume = async (e) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { onResume(await api('POST', '/students', { code })); } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  return (
    <main className="page">
      <h1>Read difficult academic English, and do the thinking yourself.</h1>
      <p className="muted">
        AIAG Scholar is a reading coach for C1/C2 academic texts. It asks before it tells, gives hints before answers,
        and shows you where in the text every explanation comes from, so the AI supports your thinking instead of replacing it.
      </p>
      <div className="card stack">
        <h2>Practise with your own text</h2>
        <p style={{ margin: 0 }}>Paste a text from your course and read it with word help, the sentence splitter and the Socratic tutor. Not part of the study.</p>
        <button className="primary" onClick={onPractice}>Practise with my own text</button>
      </div>
      <div className="card stack">
        <h2>Take part in the study</h2>
        <p style={{ margin: 0 }}>Read a passage, answer short questions before and after, and tell us what helped. You get an anonymous code; we never ask for your name.</p>
        <button onClick={onStudy}>Read the information sheet</button>
      </div>
      <form className="card stack" onSubmit={resume}>
        <h2>I already have a code</h2>
        <label className="field" htmlFor="code">Your code</label>
        <input id="code" type="text" placeholder="SCH-XXXX" value={code} autoCapitalize="characters" autoComplete="off"
          onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <ErrorBox error={err} />
        <button className="primary" disabled={busy || code.trim().length < 5}>Continue</button>
      </form>
      <p className="muted" style={{ textAlign: 'center' }}>
        <a href="#/about">About the research</a> · <a href="#/teacher">Teacher area</a>
      </p>
    </main>
  );
}

function NewCode({ code, onNext }) {
  return (
    <main className="page">
      <div className="card stack" style={{ textAlign: 'center' }}>
        <h1>Your anonymous code</h1>
        <div style={{ font: '700 2rem/1.2 ui-monospace, Consolas, monospace', letterSpacing: '.08em' }}>{code}</div>
        <p>Write this code down. You need it to continue later or on another device. It is not linked to your name.</p>
        <button className="primary" onClick={onNext}>I have saved my code</button>
      </div>
    </main>
  );
}

function Library({ student, onOpen, onPractice }) {
  const [list, setList] = useState(null);
  const [practice, setPractice] = useState(null);
  const [err, setErr] = useState(null);
  const [opening, setOpening] = useState(null);
  useEffect(() => {
    api('GET', '/passages').then(setList).catch(setErr);
    api('GET', `/practice?code=${encodeURIComponent(student.code)}`).then(setPractice).catch(() => {});
  }, [student.code]);
  const open = async (p) => {
    setOpening(p.id); setErr(null);
    try { onOpen(await api('POST', '/sessions', { code: student.code, passageId: p.id })); } catch (x) { setErr(x); setOpening(null); }
  };
  return (
    <main className="page">
      <h1>Choose a passage</h1>
      <p className="muted">Each passage has a short test before and after reading. Answer on your own; there are no marks.</p>
      <ErrorBox error={err} />
      {!list && !err && <Spinner>Loading passages…</Spinner>}
      {list && (
        <div className="card">
          {list.length === 0 && <p>No passages are available yet. Please ask your teacher.</p>}
          {list.map((p) => (
            <div className="list-item" key={p.id}>
              <div>
                <div style={{ fontWeight: 600 }}>{p.title}</div>
                <small><span className="badge accent">{p.level}</span> · {p.wordCount} words</small>
              </div>
              <button className="primary small" disabled={opening === p.id} onClick={() => open(p)}>
                {opening === p.id ? 'Opening…' : 'Open'}
              </button>
            </div>
          ))}
        </div>
      )}
      {practice && (
        <div className="card soft stack">
          <h2 style={{ margin: 0 }}>Practise with your own text</h2>
          {practice.allowed
            ? <><p style={{ margin: 0 }}>Read your own course texts with all the tools.</p><button onClick={onPractice}>Open My texts</button></>
            : <p style={{ margin: 0 }}>🔒 {practice.reason}</p>}
        </div>
      )}
    </main>
  );
}
