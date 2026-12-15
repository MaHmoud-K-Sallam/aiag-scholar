/**
 * Descriptive and inferential statistics for the teacher dashboard.
 * No dependencies; verified against SciPy in tests/stats.test.js.
 *
 *  - mean, sd (sample SD, n-1)
 *  - pairedTTest(pre, post): two-sided p from Student's t distribution
 *  - wilcoxon(pre, post): signed-rank test, zero differences dropped (Wilcoxon's method);
 *    exact p when n <= 25 with no tied ranks, otherwise normal approximation
 *    with tie correction and continuity correction.
 */

export const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function sd(xs) {
  if (xs.length < 2) return null;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

export function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/* ---- special functions ---- */
function logGamma(x) {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let ser = 1.000000000190015;
  for (const ci of c) ser += ci / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/** Continued fraction for the incomplete beta function (Numerical Recipes). */
function betacf(a, b, x) {
  const MAXIT = 300, EPS = 3e-14, FPMIN = 1e-300;
  let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Regularized incomplete beta I_x(a, b). */
export function incBeta(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/** Two-sided p-value for a t statistic. */
export const tTwoSidedP = (t, df) => incBeta(df / (df + t * t), df / 2, 0.5);

/** Standard normal CDF (erf via Abramowitz & Stegun 7.1.26, |error| < 1.5e-7). */
export function normCdf(z) {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

/* ---- tests ---- */

/** Paired t-test of post vs pre. */
export function pairedTTest(pre, post) {
  const d = post.map((v, i) => v - pre[i]);
  const n = d.length;
  if (n < 2) return null;
  const md = mean(d), sdd = sd(d);
  if (sdd === 0) {
    return { n, meanDiff: md, sdDiff: 0, t: null, df: n - 1, p: md === 0 ? 1 : 0, note: 'All differences are identical; t is undefined.' };
  }
  const t = md / (sdd / Math.sqrt(n));
  // Cohen's d for paired data (d_z = mean difference / SD of differences), as reported in the study.
  return { n, meanDiff: md, sdDiff: sdd, t, df: n - 1, p: tTwoSidedP(t, n - 1), d: md / sdd };
}

/**
 * Welch's t-test comparing two independent groups (e.g. score change in the
 * scaffold group vs the standard group). Does not assume equal variances or sizes.
 */
export function welchTTest(a, b) {
  if (a.length < 2 || b.length < 2) return null;
  const ma = mean(a), mb = mean(b), va = sd(a) ** 2, vb = sd(b) ** 2;
  const se2 = va / a.length + vb / b.length;
  if (se2 === 0) return { nA: a.length, nB: b.length, diff: ma - mb, t: null, df: null, p: ma === mb ? 1 : 0, note: 'No variation in either group.' };
  const t = (ma - mb) / Math.sqrt(se2);
  const df = se2 ** 2 / ((va / a.length) ** 2 / (a.length - 1) + (vb / b.length) ** 2 / (b.length - 1));
  const pooledSd = Math.sqrt(((a.length - 1) * va + (b.length - 1) * vb) / (a.length + b.length - 2));
  return { nA: a.length, nB: b.length, diff: ma - mb, t, df, p: tTwoSidedP(t, df), d: pooledSd ? (ma - mb) / pooledSd : null };
}

/** Average ranks (1-based) with ties sharing the mean rank. */
function rank(values) {
  const idx = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const ranks = new Array(values.length);
  const tieSizes = [];
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const r = (i + j + 2) / 2;
    for (let k = i; k <= j; k++) ranks[idx[k][1]] = r;
    if (j > i) tieSizes.push(j - i + 1);
    i = j + 1;
  }
  return { ranks, tieSizes };
}

/** Wilcoxon signed-rank test of post vs pre (two-sided). */
export function wilcoxon(pre, post) {
  const d = post.map((v, i) => v - pre[i]).filter((x) => x !== 0);
  const n = d.length;
  const dropped = pre.length - n;
  if (n === 0) return { n: 0, dropped, Wplus: 0, Wminus: 0, W: 0, p: 1, method: 'none', note: 'All differences are zero.' };
  const { ranks, tieSizes } = rank(d.map(Math.abs));
  let Wplus = 0;
  d.forEach((x, i) => { if (x > 0) Wplus += ranks[i]; });
  const total = (n * (n + 1)) / 2;
  const Wminus = total - Wplus;
  const W = Math.min(Wplus, Wminus);

  if (n <= 25 && tieSizes.length === 0) {
    // Exact null distribution: number of subsets of {1..n} with each rank sum.
    const counts = new Array(total + 1).fill(0);
    counts[0] = 1;
    for (let r = 1; r <= n; r++) for (let s = total; s >= r; s--) counts[s] += counts[s - r];
    const all = 2 ** n;
    let cum = 0;
    for (let s = 0; s <= W; s++) cum += counts[s];
    return { n, dropped, Wplus, Wminus, W, p: Math.min(1, (2 * cum) / all), method: 'exact' };
  }
  const mu = total / 2;
  const varW = (n * (n + 1) * (2 * n + 1)) / 24 - tieSizes.reduce((a, t) => a + (t ** 3 - t), 0) / 48;
  if (varW <= 0) return { n, dropped, Wplus, Wminus, W, p: 1, method: 'normal' };
  const diff = Wplus - mu;
  const z = (diff - 0.5 * Math.sign(diff)) / Math.sqrt(varW);
  return { n, dropped, Wplus, Wminus, W, z, p: Math.min(1, 2 * (1 - normCdf(Math.abs(z)))), method: 'normal' };
}

/** Descriptives for pre/post and the paired tests (only when n >= minN). */
export function pairedSummary(pre, post, minN = 5) {
  const n = pre.length;
  const diff = post.map((v, i) => v - pre[i]);
  const out = {
    n,
    pre: { mean: mean(pre), sd: sd(pre), median: median(pre) },
    post: { mean: mean(post), sd: sd(post), median: median(post) },
    change: { mean: mean(diff), sd: sd(diff), min: n ? Math.min(...diff) : null, max: n ? Math.max(...diff) : null },
    tTest: null,
    wilcoxon: null,
    testsNote: null,
  };
  if (n >= minN) {
    out.tTest = pairedTTest(pre, post);
    out.wilcoxon = wilcoxon(pre, post);
  } else {
    out.testsNote = `Tests need n ≥ ${minN} (n = ${n}).`;
  }
  return out;
}
