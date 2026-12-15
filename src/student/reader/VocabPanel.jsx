/**
 * Vocabulary support (feature 4).
 * 1. Guess the meaning from context (or say "I don't know": logged as no attempt).
 * 2. Simple English definition + meaning here + new example.
 * 3. Arabic hint only after step 1, and only if the student asks for it.
 * 4. Save to "My words".
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { Arabic, ErrorBox, ListenButton, Spinner, highlight } from '../../components/common.jsx';
import CriticalPrompt from './CriticalPrompt.jsx';

const VERDICT = {
  correct: ['good', 'Your guess is right'],
  close: ['accent', 'Your guess is close'],
  incorrect: ['warn', 'Not quite'],
};

export default function VocabPanel({ sessionId, word, sentence, onSaved }) {
  const [guess, setGuess] = useState('');
  const [result, setResult] = useState(null);
  const [arabic, setArabic] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const lookUp = async (withGuess) => {
    setBusy(true); setErr(null);
    try { setResult(await api('POST', '/ai/vocab', { sessionId, word, sentence, guess: withGuess ? guess : null })); } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  const showArabic = async () => {
    setErr(null);
    try { setArabic((await api('POST', `/ai/vocab/${result.lookupId}/arabic`, {})).arabic); } catch (x) { setErr(x); }
  };
  const save = async () => {
    setErr(null);
    try {
      await api('POST', '/words', {
        sessionId, word: result.baseForm || word, definition: result.simpleDefinition, meaningHere: result.meaningHere,
        example: result.example, sentence, arabic: arabic || '',
        pronunciation: result.pronunciation, simplerWord: result.simplerWord,
      });
      setSaved(true);
      onSaved?.(word);
    } catch (x) { setErr(x); }
  };

  return (
    <div className="stack">
      <h2 style={{ marginBottom: 0 }}>“{word}”</h2>
      <div className="source">{highlight(sentence, [{ phrase: word, cls: 'v' }])}</div>

      {!result && (
        <>
          <span className="badge accent">Step 1 · Guess from context</span>
          <label className="field" htmlFor="guess">What do you think “{word}” means here? Look at the words around it.</label>
          <input id="guess" type="text" dir="auto" value={guess} onChange={(e) => setGuess(e.target.value)} maxLength={300}
            placeholder="Your guess, in English or Arabic" onKeyDown={(e) => e.key === 'Enter' && guess.trim() && lookUp(true)} />
          <ErrorBox error={err} />
          {busy ? <Spinner>Checking…</Spinner> : (
            <div className="row">
              <button className="primary" disabled={!guess.trim()} onClick={() => lookUp(true)}>Check my guess</button>
              <button className="ghost" onClick={() => lookUp(false)}>I don't know</button>
            </div>
          )}
        </>
      )}

      {result && (
        <>
          {result.guessVerdict !== 'none' && VERDICT[result.guessVerdict] && (
            <div className={`alert ${VERDICT[result.guessVerdict][0] === 'warn' ? 'warn' : VERDICT[result.guessVerdict][0] === 'good' ? 'good' : 'info'}`}>
              <b>{VERDICT[result.guessVerdict][1]}.</b> {result.guessFeedback}
            </div>
          )}
          {(result.pronunciation || result.ipa) && (
            <div className="pron">
              <div>
                <div className="pron-say">{result.pronunciation}</div>
                {result.ipa && <small className="muted">{result.ipa}</small>}
              </div>
              <ListenButton text={result.baseForm || word} />
            </div>
          )}
          <dl className="kv">
            {result.partOfSpeech && <><dt>Type</dt><dd>{result.partOfSpeech}{result.baseForm && result.baseForm.toLowerCase() !== word.toLowerCase() ? ` · base form: ${result.baseForm}` : ''}</dd></>}
            {result.simplerWord && <><dt>Simpler</dt><dd><b>{result.simplerWord}</b> <small className="muted">(same meaning here)</small></dd></>}
            <dt>Meaning</dt><dd>{result.simpleDefinition}</dd>
            <dt>Here</dt><dd>{result.meaningHere}</dd>
            <dt>Example</dt><dd><i>{result.example}</i></dd>
            {result.contextClue && <><dt>Clue</dt><dd>{result.contextClue}</dd></>}
          </dl>
          <div className="row">
            {result.hasArabic && !arabic && <button className="small" onClick={showArabic}>Show Arabic hint · تلميح بالعربية</button>}
            <button className="small" disabled={saved} onClick={save}>{saved ? '✓ Saved to My words' : '+ Save to My words'}</button>
          </div>
          {arabic && <div className="card soft" style={{ marginBottom: 0, padding: 12 }}><Arabic>{arabic}</Arabic></div>}
          <ErrorBox error={err} />
          <CriticalPrompt sessionId={sessionId} source="vocab" refId={result.lookupId} chunkIds={result.chunkIds} />
        </>
      )}
    </div>
  );
}
