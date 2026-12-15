/**
 * Renders a passage as paragraphs -> sentences -> word tokens.
 * mode 'words'     : each word is tappable (vocabulary support)
 * mode 'sentences' : each sentence is tappable (sentence splitter / translation)
 * mode 'plain'     : nothing is interactive
 */
import { memo } from 'react';
import { tokenizeForDisplay } from '../../../shared/text.js';

function PassageText({ paragraphs, mode = 'plain', activeSentenceId, activeWordKey, savedWords, hardWords, onWord, onSentence, paragraphExtra }) {
  const key = (e, fn) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };
  return (
    <div className={`passage mode-${mode}`}>
      {paragraphs.map((p) => (
        <div key={p.index}>
          <p>
            <span className="pnum" aria-label={`Paragraph ${p.index + 1}`}>{p.index + 1}</span>
            {p.sentences.map((s) => {
              const sentClick = mode === 'sentences' ? () => onSentence?.(s) : undefined;
              return (
                <span key={s.id}>
                  <span
                    className={`sent ${activeSentenceId === s.id ? 'active' : ''}`}
                    onClick={sentClick}
                    {...(mode === 'sentences' ? { role: 'button', tabIndex: 0, onKeyDown: (e) => key(e, sentClick), 'aria-label': `Sentence: ${s.text}` } : {})}
                  >
                    {mode === 'words'
                      ? tokenizeForDisplay(s.text).map((t, i) => {
                        if (!t.isWord) return t.text;
                        const k = `${s.id}:${i}`;
                        const click = () => onWord?.({ word: t.text, sentence: s.text, key: k });
                        return (
                          <span key={k} role="button" tabIndex={0} onClick={click} onKeyDown={(e) => key(e, click)}
                            title={hardWords?.has(t.text.toLowerCase()) ? 'Hard word: tap it and guess its meaning first' : undefined}
                            className={`w ${activeWordKey === k ? 'active' : ''} ${savedWords?.has(t.text.toLowerCase()) ? 'saved' : ''} ${hardWords?.has(t.text.toLowerCase()) ? 'hard' : ''}`}>
                            {t.text}
                          </span>
                        );
                      })
                      : s.text}
                  </span>{' '}
                </span>
              );
            })}
          </p>
          {paragraphExtra?.(p)}
        </div>
      ))}
    </div>
  );
}

export default memo(PassageText);
