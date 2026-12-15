/** Small shared UI pieces. */
import React from 'react';

export function Likert({ value, onChange, labels, name }) {
  return (
    <div className="likert" role="radiogroup" aria-label={name}>
      {labels.map((label, i) => (
        <button key={i} type="button" role="radio" aria-checked={value === i + 1} aria-pressed={value === i + 1} onClick={() => onChange(i + 1)}>
          <span className="n">{i + 1}</span>
          <span className="l">{label}</span>
        </button>
      ))}
    </div>
  );
}

export function YesNo({ value, onChange, label }) {
  return (
    <div className="yesno" role="radiogroup" aria-label={label}>
      <button type="button" className="small" aria-pressed={value === true} onClick={() => onChange(true)}>Yes</button>
      <button type="button" className="small" aria-pressed={value === false} onClick={() => onChange(false)}>No</button>
    </div>
  );
}

export const ErrorBox = ({ error }) => (error ? <div className="alert error" role="alert">{String(error.message || error)}</div> : null);

export const Spinner = ({ children = 'Thinking…' }) => <div className="spinner" role="status">{children}</div>;

/** The standing reminder that AI output can be wrong. */
export const AiNotice = () => (
  <div className="ai-notice">
    <span aria-hidden>⚠️</span>
    <span><b>AI can be wrong.</b> It may misread the text or oversimplify. Always check its answer against the passage.</span>
  </div>
);

/** Arabic text: always RTL-isolated so it never breaks the English layout. */
export const Arabic = ({ children, as: Tag = 'div' }) => <Tag lang="ar" dir="rtl" className="ar">{children}</Tag>;

export function Modal({ children, onClose, label }) {
  React.useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  );
}

/** Say an English word aloud with the browser's built-in voice (no API call). */
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;
export function speak(text, rate = 0.85) {
  if (!canSpeak()) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-GB';
  u.rate = rate;
  const voice = window.speechSynthesis.getVoices().find((v) => /^en[-_](GB|US)/i.test(v.lang));
  if (voice) u.voice = voice;
  window.speechSynthesis.speak(u);
}

export function ListenButton({ text, label = 'Listen' }) {
  if (!canSpeak()) return null;
  return <button type="button" className="small" onClick={() => speak(text)} aria-label={`${label}: ${text}`}>🔊 {label}</button>;
}

/** Highlight given phrases inside a text (first occurrence of each). */
export function highlight(text, marks) {
  const ranges = [];
  for (const { phrase, cls } of marks) {
    if (!phrase) continue;
    const i = text.toLowerCase().indexOf(phrase.toLowerCase());
    if (i >= 0 && !ranges.some((r) => i < r.end && i + phrase.length > r.start)) ranges.push({ start: i, end: i + phrase.length, cls });
  }
  ranges.sort((a, b) => a.start - b.start);
  const out = [];
  let pos = 0;
  ranges.forEach((r, k) => {
    if (r.start > pos) out.push(text.slice(pos, r.start));
    out.push(<mark key={k} className={r.cls}>{text.slice(r.start, r.end)}</mark>);
    pos = r.end;
  });
  out.push(text.slice(pos));
  return out;
}
