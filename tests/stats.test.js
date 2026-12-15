/**
 * Statistics checked against closed-form results and textbook values.
 * (Student t with df=1 and df=2 has closed-form CDFs; exact Wilcoxon p-values
 * are verifiable by counting subsets.)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mean, sd, median, pairedTTest, wilcoxon, tTwoSidedP, normCdf, pairedSummary, welchTTest } from '../server/stats.js';

const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`);

test('mean and sample SD', () => {
  close(mean([2, 4, 4, 4, 5, 5, 7, 9]), 5);
  close(sd([2, 4, 4, 4, 5, 5, 7, 9]), 2.138089935299395);
  assert.equal(sd([1]), null);
});

test('t distribution p-values match closed forms', () => {
  for (const t of [0.5, 1, 2.5, 6]) {
    close(tTwoSidedP(t, 1), 1 - (2 / Math.PI) * Math.atan(t));
    close(tTwoSidedP(t, 2), 1 - t / Math.sqrt(t * t + 2));
  }
  close(tTwoSidedP(2.776445, 4), 0.05, 1e-5);   // t crit, df 4, alpha .05
  close(tTwoSidedP(2.262157, 9), 0.05, 1e-5);   // t crit, df 9
  close(tTwoSidedP(1.959964, 1e7), 0.05, 1e-5); // ~normal
});

test('normal CDF', () => {
  close(normCdf(1.959964), 0.975, 1e-6);
  close(normCdf(0), 0.5, 1e-7);
  close(normCdf(-1), 0.158655, 1e-6);
});

test('paired t-test', () => {
  const r = pairedTTest([3, 4, 5], [4, 6, 8]); // d = 1,2,3 -> t = 2*sqrt(3), df 2
  close(r.t, 2 * Math.sqrt(3));
  close(r.p, 1 - (2 * Math.sqrt(3)) / Math.sqrt(14));
  assert.equal(r.df, 2);
  const same = pairedTTest([1, 2, 3], [2, 3, 4]);
  assert.equal(same.t, null);
});

test('Wilcoxon exact p-values', () => {
  close(wilcoxon([0, 0, 0, 0, 0], [1, 2, 3, 4, 5]).p, 2 / 32);       // all positive, n=5
  close(wilcoxon([0, 0, 0, 0, 0, 0], [1, 2, -3, 4, 5, 6]).p, 10 / 64); // W- = 3 -> 5 subsets
  const r = wilcoxon([5, 5, 5, 5, 5, 5], [6, 7, 2, 9, 10, 5]);         // one zero diff dropped
  assert.equal(r.n, 5);
  assert.equal(r.dropped, 1);
  assert.equal(r.method, 'exact');
});

test('Wilcoxon with ties uses the normal approximation', () => {
  const r = wilcoxon([5, 5, 5, 5, 5, 5, 5], [6, 6, 7, 7, 4, 8, 6]);
  assert.equal(r.method, 'normal');
  assert.ok(r.p > 0 && r.p < 1);
  assert.equal(r.Wplus + r.Wminus, (r.n * (r.n + 1)) / 2);
});

test('median, range and paired Cohen d', () => {
  const s = pairedSummary([3, 4, 5, 6, 7], [5, 5, 6, 8, 9]);
  assert.equal(s.pre.median, 5);
  assert.equal(s.post.median, 6);
  assert.equal(s.change.min, 1);
  assert.equal(s.change.max, 2);
  close(s.tTest.d, 1.6 / Math.sqrt(0.3), 1e-9); // mean diff / SD of diffs
  assert.equal(median([1, 2, 3, 4]), 2.5);
});

test('Welch t-test (unequal variances and sizes)', () => {
  const r = welchTTest([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]);
  close(r.t, -3 / Math.sqrt(2.5));
  close(r.df, 6.25 / (0.0625 + 1));
  assert.ok(r.p > 0.1 && r.p < 0.12, String(r.p));
  assert.equal(welchTTest([1], [2, 3]), null);
});

test('tests only run when n >= 5', () => {
  assert.equal(pairedSummary([1, 2], [2, 3]).tTest, null);
  assert.match(pairedSummary([1, 2], [2, 3]).testsNote, /n ≥ 5/);
  assert.ok(pairedSummary([1, 2, 3, 4, 5], [2, 4, 3, 6, 9]).tTest.p > 0);
});
