/**
 * Fixes found while testing against the real Gemini:
 * chunk IDs / hint labels in student text, kinder main-clause feedback,
 * balanced answer keys for AI-drafted tests.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { studentText, scoreMainClause } from '../server/routes/ai.js';
import { balanceAnswers } from '../server/routes/teacher.js';

test('studentText removes chunk IDs and hint labels', () => {
  assert.equal(studentText('Look closely at the first two sentences in chunk [C8 | paragraph 5].'), 'Look closely at the first two sentences in paragraph 5.');
  assert.equal(studentText('Read [C8 | paragraph 5] again.'), 'Read paragraph 5 again.');
  assert.equal(studentText('The writer contrasts two ideas (C7).'), 'The writer contrasts two ideas.');
  assert.equal(studentText('NUDGE: Look at paragraph 5.'), 'Look at paragraph 5.');
  assert.equal(studentText('Explanation: First, notice...'), 'First, notice...');
  assert.equal(studentText('Hint 2: Notice "rather".'), 'Notice "rather".');
  assert.equal(studentText('As stated in chunk C3, data is skewed.'), 'As stated in the text, data is skewed.');
  // ordinary text is untouched
  assert.equal(studentText('A C1-level text about CVs.'), 'A C1-level text about CVs.');
});

test('main clause: subject + verb found counts as a good start', () => {
  const r = scoreMainClause('A hiring model will tend to treat'.split(' '),
    'A hiring model will tend to treat the characteristics of those employees as signs of merit',
    { subject: 'A hiring model', mainVerb: 'will tend to treat' });
  assert.equal(r.foundCore, true);
  assert.match(r.feedback, /subject and the main verb/);
  const wrong = scoreMainClause('that seldom promoted women'.split(' '), 'A hiring model will tend to treat the characteristics', { subject: 'A hiring model', mainVerb: 'will tend to treat' });
  assert.match(wrong.feedback, /Not quite/);
});

test('balanceAnswers spreads correct answers over A-D and keeps the right option', () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ id: `pre-${i + 1}`, type: 'detail', stem: `q${i}`, options: ['right', 'w1', 'w2', 'w3'], answer: 0 }));
  const out = balanceAnswers(items);
  const counts = [0, 0, 0, 0];
  out.forEach((q) => { counts[q.answer]++; assert.equal(q.options[q.answer], 'right'); assert.equal(q.options.length, 4); });
  assert.deepEqual([...counts].sort(), [2, 2, 3, 3]);
});
