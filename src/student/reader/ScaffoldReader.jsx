/**
 * Scaffold reader (treatment group): passage + three tools.
 *   Words     -> tap a word  -> VocabPanel
 *   Sentences -> tap a sentence -> SentencePanel
 *   Ask       -> SocraticPanel
 * "Finish reading" requires a 1-2 sentence summary in the student's own words.
 */
import { useCallback, useEffect, useState } from 'react';
import { api, logClient } from '../../api.js';
import { AiNotice, ErrorBox, Modal } from '../../components/common.jsx';
import { countWords } from '../../../shared/text.js';
import PassageText from './PassageText.jsx';
import SentencePanel from './SentencePanel.jsx';
import VocabPanel from './VocabPanel.jsx';
import SocraticPanel from './SocraticPanel.jsx';
import StudyGuide from './StudyGuide.jsx';
import EasyEnglish from './EasyEnglish.jsx';

const MODES = [
  ['words', 'Words', 'Tap any word you do not know. You will guess first.'],
  ['easy', 'Easy English', 'Read the text in easy English (B1 or A2): simplify one section or the whole text, then read the original again.'],
  ['sentences', 'Long sentences', 'Tap a long sentence to break it into parts.'],
  ['ask', 'Ask the tutor', 'Ask about the main idea, the argument, or what you can infer.'],
  ['guide', 'Study guide', 'Write the general idea and the main ideas yourself, then compare with the AI.'],
];

export default function ScaffoldReader({ session, passage, student, onFinish, practice = false }) {
  const [mode, setMode] = useState('words');
  const [word, setWord] = useState(null);         // {word, sentence, key}
  const [sentence, setSentence] = useState(null); // {id, text}
  const [panelOpen, setPanelOpen] = useState(false);
  const [saved, setSaved] = useState(new Set());
  const [finishing, setFinishing] = useState(false);
  const [easySection, setEasySection] = useState(null); // section index shown in Easy English
  const sections = passage.sections?.length ? passage.sections
    : passage.paragraphs.map((p) => ({ index: p.index, paraStart: p.index, paraEnd: p.index }));
  const [level, setLevelState] = useState(() => localStorage.getItem('aiag.level') || 'B1');
  const setLevel = (l) => { setLevelState(l); localStorage.setItem('aiag.level', l); };
  const [hard, setHard] = useState(null);        // Set of hard words (lowercase) once requested
  const [hardBusy, setHardBusy] = useState(false);
  const [hardErr, setHardErr] = useState(null);

  const showHardWords = async () => {
    if (hard) { setHard(null); return; }
    setHardBusy(true); setHardErr(null);
    try {
      const r = await api('POST', '/ai/hard-words', { sessionId: session.id });
      setHard(new Set(r.words.map((w) => w.word.toLowerCase())));
    } catch (x) { setHardErr(x); } finally { setHardBusy(false); }
  };

  useEffect(() => {
    api('GET', `/words?code=${encodeURIComponent(student.code)}`)
      .then((list) => setSaved(new Set(list.map((w) => w.word.toLowerCase()))))
      .catch(() => {});
  }, [student.code]);

  const changeMode = (m) => {
    setMode(m);
    setPanelOpen(m === 'ask' || m === 'guide');
    logClient(session.id, 'mode_change', { mode: m });
  };
  const onWord = useCallback((w) => { setWord(w); setPanelOpen(true); }, []);
  const onSentence = useCallback((s) => { setSentence(s); setPanelOpen(true); }, []);

  const panel = mode === 'ask'
    ? <SocraticPanel sessionId={session.id} />
    : mode === 'guide'
      ? <StudyGuide sessionId={session.id} level={level} onLevel={setLevel} />
      : mode === 'easy'
        ? <EasyEnglish sessionId={session.id} sections={sections} section={easySection} level={level} onLevel={setLevel} practice={practice} />
      : mode === 'words'
      ? (word ? <VocabPanel key={word.key} sessionId={session.id} word={word.word} sentence={word.sentence}
          onSaved={(w) => setSaved((s) => new Set(s).add(w.toLowerCase()))} /> : <Empty text="Tap a word in the passage." />)
      : (sentence ? <SentencePanel key={sentence.id} sessionId={session.id} sentence={sentence} /> : <Empty text="Tap a long sentence in the passage." />);

  return (
    <>
      <div className="card soft" style={{ padding: 14 }}><AiNotice /></div>
      <div className="reader">
        <section className="card" aria-label="Passage">
          <h1 style={{ fontSize: '1.35rem' }} dir="auto">{passage.title}</h1>
          <div className="toolbar">
            <div className="seg" role="group" aria-label="Reading tool">
              {MODES.map(([m, label]) => <button key={m} aria-pressed={mode === m} onClick={() => changeMode(m)}>{label}</button>)}
            </div>
          </div>
          <p className="hint-text">{MODES.find(([m]) => m === mode)[2]}</p>
          {mode === 'words' && (
            <div className="row" style={{ marginBottom: 10 }}>
              <button className="small" disabled={hardBusy} onClick={showHardWords} aria-pressed={Boolean(hard)}>
                {hardBusy ? 'Finding hard words…' : hard ? 'Hide hard words' : '✨ Highlight hard words'}
              </button>
              {hard && <small className="muted">{hard.size} words underlined. Tap one and guess its meaning first.</small>}
            </div>
          )}
          <ErrorBox error={hardErr} />
          <PassageText
            paragraphs={passage.paragraphs}
            hardWords={mode === 'words' ? hard : null}
            mode={mode === 'ask' || mode === 'guide' || mode === 'easy' ? 'plain' : mode}
            paragraphExtra={mode === 'easy' ? (p) => {
              const ending = sections.filter((s) => s.paraEnd === p.index);
              if (!ending.length) return null;
              return (
                <div className="easy-btn row">
                  {ending.map((s) => (
                    <button key={s.index} className={`small ${easySection === s.index ? 'primary' : ''}`}
                      onClick={() => { setEasySection(s.index); setPanelOpen(true); }}>
                      ✨ Simplify section {s.index + 1}
                      {s.paraStart !== s.paraEnd && <small className="muted" style={{ marginInlineStart: 4 }}>(¶{s.paraStart + 1}–{s.paraEnd + 1})</small>}
                    </button>
                  ))}
                </div>
              );
            } : undefined}
            activeSentenceId={mode === 'sentences' ? sentence?.id : undefined}
            activeWordKey={mode === 'words' ? word?.key : undefined}
            savedWords={saved}
            onWord={onWord}
            onSentence={onSentence}
          />
          <div className="sticky-foot row">
            <span className="grow muted">
              {practice ? 'When you understand the text, check yourself: write a short summary.' : 'When you understand the passage, write a short summary and continue.'}
            </span>
            <button className="primary" onClick={() => setFinishing(true)}>{practice ? 'Write my summary' : 'Finish reading'}</button>
          </div>
        </section>
        <aside className={`card tool-panel ${panelOpen ? 'open' : ''}`} aria-label="Reading tools">
          <div className="row sheet-close" style={{ justifyContent: 'flex-end', marginTop: -8 }}>
            <button className="small ghost" onClick={() => setPanelOpen(false)} aria-label="Close tools">Close ✕</button>
          </div>
          {panel}
        </aside>
      </div>
      {(mode === 'ask' || mode === 'guide') && !panelOpen && (
        <button className="primary" style={{ position: 'fixed', insetInlineEnd: 16, bottom: 16, zIndex: 25 }} onClick={() => setPanelOpen(true)}>
          {mode === 'ask' ? 'Open tutor' : 'Open study guide'}
        </button>
      )}
      {finishing && <SummaryGate session={session} practice={practice} onCancel={() => setFinishing(false)} onSubmit={onFinish} />}
    </>
  );
}

const Empty = ({ text }) => <p className="muted" style={{ margin: 0 }}>{text}</p>;

/** Own-words summary before moving on (feature 6). Warns when much is copied from the text. */
function SummaryGate({ session, practice, onCancel, onSubmit }) {
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const n = countWords(text);

  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      if (copied === null) {
        // First click: check for copying; if high, warn and let the student revise.
        const r = await api('POST', `/sessions/${session.id}/check-summary`, { summary: text });
        if (r.copiedRatio >= 0.5) { setCopied(r.copiedRatio); setBusy(false); return; }
      }
      await onSubmit(text);
    } catch (x) { setErr(x); setBusy(false); }
  };

  return (
    <Modal onClose={onCancel} label="Write a summary">
      <h2>Before you move on</h2>
      <p>Write a <b>1–2 sentence summary</b> of the passage <b>in your own words</b>. What does the writer argue, and why?</p>
      <textarea dir="auto" value={text} onChange={(e) => { setText(e.target.value); setCopied(null); }} maxLength={800} autoFocus
        placeholder="The writer argues that…" />
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 4 }}>
        <small>{n} words {n > 0 && n < 8 ? '· a little more, please' : n > 80 ? '· too long, 1–2 sentences' : ''}</small>
      </div>
      {copied !== null && (
        <div className="alert warn" style={{ marginTop: 8 }}>
          About {Math.round(copied * 100)}% of your summary is copied from the text. Try to say it <b>in your own words</b>.
          You can change it, or submit anyway.
        </div>
      )}
      <ErrorBox error={err} />
      <div className="row" style={{ marginTop: 12 }}>
        <button className="primary" disabled={n < 8 || n > 80 || busy} onClick={submit}>
          {copied !== null ? 'Submit anyway' : practice ? 'Save summary' : 'Submit and continue'}
        </button>
        <button onClick={onCancel}>Keep reading</button>
      </div>
    </Modal>
  );
}
