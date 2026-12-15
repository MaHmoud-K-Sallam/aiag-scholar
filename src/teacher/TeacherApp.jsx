/** Teacher area: PIN login, then Dashboard and Passage library tabs. */
import { useState } from 'react';
import { api, teacherPin } from '../api.js';
import TopBar from '../components/TopBar.jsx';
import { ErrorBox } from '../components/common.jsx';
import Dashboard from './Dashboard.jsx';
import Passages from './Passages.jsx';

export default function TeacherApp() {
  const [authed, setAuthed] = useState(Boolean(teacherPin.get()));
  const [defaultPin, setDefaultPin] = useState(false);
  const [tab, setTab] = useState('dashboard');

  const logout = () => { teacherPin.clear(); setAuthed(false); };

  return (
    <>
      <TopBar>
        <span className="badge">Teacher</span>
        {authed && <button className="small ghost" onClick={logout}>Log out</button>}
        <a href="#/" className="small" style={{ fontSize: '.9rem' }}>Student view</a>
      </TopBar>
      {!authed ? <Login onOk={(d) => { setDefaultPin(d); setAuthed(true); }} /> : (
        <main className="page wide">
          {defaultPin && <div className="alert warn" style={{ marginBottom: 16 }}>You are using the default PIN. Set <code>TEACHER_PIN</code> in <code>.env</code> and restart the server.</div>}
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'dashboard'} onClick={() => setTab('dashboard')}>Dashboard</button>
            <button role="tab" aria-selected={tab === 'passages'} onClick={() => setTab('passages')}>Passage library</button>
          </div>
          {tab === 'dashboard' ? <Dashboard onAuthError={logout} /> : <Passages onAuthError={logout} />}
        </main>
      )}
    </>
  );
}

function Login({ onOk }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState(null);
  const submit = async (e) => {
    e.preventDefault(); setErr(null);
    try {
      const r = await api('POST', '/teacher/login', { pin });
      teacherPin.set(pin);
      onOk(r.defaultPin);
    } catch (x) { setErr(x); }
  };
  return (
    <main className="page">
      <form className="card stack" onSubmit={submit} style={{ maxWidth: 420, margin: '40px auto' }}>
        <h1>Teacher area</h1>
        <label className="field" htmlFor="pin">PIN (from the .env file)</label>
        <input id="pin" type="password" value={pin} onChange={(e) => setPin(e.target.value)} autoFocus />
        <ErrorBox error={err} />
        <button className="primary" disabled={!pin}>Enter</button>
      </form>
    </main>
  );
}
