/**
 * Teacher dashboard (feature 9).
 * Per group: pre/post scores, change, effort and confidence (mean, SD, paired t-test,
 * Wilcoxon for n >= 5), gain/drop/no change counts, indices, strategies.
 * Per question: % correct (hardest highlighted) and accuracy by question type.
 * Per student: all measures. CSV export.
 */
import { useEffect, useState } from 'react';
import { api, downloadCsv } from '../api.js';
import { ErrorBox, Spinner } from '../components/common.jsx';
import { STRATEGIES } from '../../shared/instruments.js';

const GROUPS = [['scaffold', 'Scaffold (AIAG)'], ['standard', 'Standard AI'], ['all', 'All students']];

const fixed = (x, d = 2) => (x == null || Number.isNaN(x) ? '–' : Number(x).toFixed(d));
const pFmt = (p) => (p == null ? '–' : p < 0.001 ? '< .001' : Number(p).toFixed(3).replace(/^0/, ''));
const msd = (o) => (o?.mean == null ? '–' : `${fixed(o.mean)} (${o.sd == null ? '–' : fixed(o.sd)})`);
const signed = (x) => (x == null ? '–' : x > 0 ? `+${x}` : `${x}`);

export default function Dashboard({ onAuthError }) {
  const [passageId, setPassageId] = useState('sample-algorithmic-bias');
  const [excludeZero, setExcludeZero] = useState(false);
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true); setErr(null);
    const params = new URLSearchParams();
    if (passageId) params.set('passageId', passageId);
    if (excludeZero) params.set('excludeZeroPre', '1');
    try {
      setData(await api('GET', `/teacher/dashboard?${params}`, undefined, { teacher: true }));
    } catch (x) { if (x.status === 401) onAuthError(); else setErr(x); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [passageId, excludeZero]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = passageId ? `?passageId=${encodeURIComponent(passageId)}` : '';
  const exportCsv = (kind) => downloadCsv(`/teacher/export/${kind}.csv${q}`, `aiag-${kind}${passageId ? `-${passageId}` : ''}.csv`).catch(setErr);

  return (
    <div className="stack">
      <div className="row">
        <label className="field" htmlFor="pf" style={{ margin: 0 }}>Passage</label>
        <select id="pf" value={passageId} onChange={(e) => setPassageId(e.target.value)} style={{ width: 'auto', maxWidth: '100%' }}>
          <option value="">All passages</option>
          {data?.passages.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
        <label className="row" style={{ gap: 6, fontSize: '.92rem' }} title="Supplementary analysis, as in the study (section 3.6)">
          <input type="checkbox" checked={excludeZero} onChange={(e) => setExcludeZero(e.target.checked)} />
          Leave out zero pre-test scores
        </label>
        <span className="grow" />
        <button className="small" onClick={load} disabled={loading}>Refresh</button>
        <button className="small" onClick={() => exportCsv('sessions')}>Export results CSV</button>
        <button className="small" onClick={() => exportCsv('events')}>Export event log CSV</button>
      </div>
      <ErrorBox error={err} />
      {!data ? <Spinner>Loading…</Spinner> : <Body data={data} />}
    </div>
  );
}

function Body({ data }) {
  const g = data.groups;
  return (
    <>
      <div className="alert warn"><b>Note:</b> {data.note}</div>
      {data.excludeZeroPre && (
        <div className="alert info">
          Supplementary analysis: {data.excludedCodes.length} student(s) with a pre-test score of 0 are left out of the statistics
          {data.excludedCodes.length ? ` (${data.excludedCodes.join(', ')})` : ''}. They are still listed, marked “left out”, in the student table.
        </div>
      )}

      <div className="stat-grid">
        {GROUPS.map(([k, label]) => (
          <div key={k} className="stat">
            <div className="k">{label}</div>
            <div className="v">{g[k].completed} <small style={{ fontSize: '.9rem' }}>/ {g[k].sessions}</small></div>
            <div className="k">completed / started</div>
          </div>
        ))}
      </div>

      <section className="card">
        <h2>Group results: pre vs post</h2>
        <p className="muted">Mean (SD) and median; change shows mean (SD) and range. Paired tests compare each student's post with their own pre (d = Cohen's d for paired data), shown only when n ≥ 5 in that group.</p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Group</th><th>Measure</th><th className="num">n</th><th className="num">Pre M (SD), Mdn</th><th className="num">Post M (SD), Mdn</th><th className="num">Change M (SD), range</th>
                <th className="num">Paired t</th><th className="num">p (t)</th><th className="num">d</th><th className="num">Wilcoxon W</th><th className="num">p (W)</th>
              </tr>
            </thead>
            <tbody>
              {GROUPS.flatMap(([k, label]) => [['score', 'Test score (0–10)'], ['effort', 'Mental effort (1–5)'], ['confidence', 'Confidence (1–5)']].map(([m, ml], i) => {
                const s = g[k][m];
                return (
                  <tr key={`${k}-${m}`}>
                    <td>{i === 0 ? <b>{label}</b> : ''}</td>
                    <td>{ml}</td>
                    <td className="num">{s.n}</td>
                    <td className="num">{msd(s.pre)}{s.pre.median != null && <small>, {fixed(s.pre.median)}</small>}</td>
                    <td className="num">{msd(s.post)}{s.post.median != null && <small>, {fixed(s.post.median)}</small>}</td>
                    <td className="num">{msd(s.change)}{s.change.min != null && <small>, {signed(s.change.min)} to {signed(s.change.max)}</small>}</td>
                    {s.tTest ? (
                      <>
                        <td className="num">{s.tTest.t == null ? '–' : `t(${s.tTest.df}) = ${fixed(s.tTest.t)}`}</td>
                        <td className="num">{pFmt(s.tTest.p)}</td>
                        <td className="num">{s.tTest.d == null ? '–' : fixed(s.tTest.d)}</td>
                        <td className="num">{fixed(s.wilcoxon.W, 1)}{s.wilcoxon.method === 'normal' ? ` (z = ${fixed(s.wilcoxon.z)})` : ''}</td>
                        <td className="num">{pFmt(s.wilcoxon.p)} <small>{s.wilcoxon.method}</small></td>
                      </>
                    ) : <td colSpan={5} className="muted">{s.testsNote}</td>}
                  </tr>
                );
              }))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>Comparing the two groups</h2>
        {data.groupComparison.t !== undefined ? (
          <p style={{ margin: 0 }}>
            Score change, Scaffold vs Standard AI (Welch t-test): difference {signed(Number(fixed(data.groupComparison.diff)))} points,{' '}
            {data.groupComparison.t == null ? 't not defined' : `t(${fixed(data.groupComparison.df, 1)}) = ${fixed(data.groupComparison.t)}`},
            p = {pFmt(data.groupComparison.p)}{data.groupComparison.d != null ? `, d = ${fixed(data.groupComparison.d)}` : ''}
            {' '}<small>(n = {data.groupComparison.nA} vs {data.groupComparison.nB})</small>
          </p>
        ) : <p className="muted" style={{ margin: 0 }}>{data.groupComparison.note}</p>}
      </section>

      <section className="card">
        <h2>Starting level and largest changes</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Group</th><th className="num">Began with 8 or more: n, pre → post</th><th className="num">Began with 7 or less: n, pre → post</th>
                <th className="num">Largest gain</th><th className="num">Largest drop</th>
              </tr>
            </thead>
            <tbody>
              {GROUPS.map(([k, label]) => {
                const b = g[k].startBands;
                const mv = (m) => (m ? `${m.pre} to ${m.post} (${m.code})` : '–');
                return (
                  <tr key={k}>
                    <td><b>{label}</b></td>
                    <td className="num">{b.high.n ? `${b.high.n}: ${fixed(b.high.pre)} → ${fixed(b.high.post)}` : '–'}</td>
                    <td className="num">{b.low.n ? `${b.low.n}: ${fixed(b.low.pre)} → ${fixed(b.low.post)}` : '–'}</td>
                    <td className="num">{mv(g[k].largestGain)}</td>
                    <td className="num">{mv(g[k].largestDrop)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>Change, indices and tool use</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Group</th><th className="num">Gain</th><th className="num">Drop</th><th className="num">No change</th>
                <th className="num">Offloading index</th><th className="num">Scaffold index</th><th className="num">Helpfulness</th>
                <th className="num">Hints</th><th className="num">Attempts before reveal</th><th className="num">Words looked up</th>
                <th className="num">Arabic hints</th><th className="num">Sentences split</th>
              </tr>
            </thead>
            <tbody>
              {GROUPS.map(([k, label]) => (
                <tr key={k}>
                  <td><b>{label}</b></td>
                  <td className="num">{g[k].changeCounts.gain}</td>
                  <td className="num">{g[k].changeCounts.drop}</td>
                  <td className="num">{g[k].changeCounts.noChange}</td>
                  <td className="num">{msd(g[k].offloadingIndex)}</td>
                  <td className="num">{msd(g[k].scaffoldIndex)}</td>
                  <td className="num">{msd(g[k].helpfulness)}</td>
                  <td className="num">{msd(g[k].hintsUsed)}</td>
                  <td className="num">{msd(g[k].attemptsBeforeReveal)}</td>
                  <td className="num">{msd(g[k].wordsLookedUp)}</td>
                  <td className="num">{msd(g[k].arabicHints)}</td>
                  <td className="num">{msd(g[k].sentencesSplit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ marginTop: 8, marginBottom: 0 }}>
          Offloading index = share of AI help requests made <i>before</i> the student's own attempt (e.g. "I don't know", hints before answering, plain summaries/translations).
          Scaffold index = share made <i>after</i> an attempt. Mean (SD) across students who made at least one request.
        </p>
      </section>

      <section className="card">
        <h2>Reading strategies (after the pre-test)</h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Strategy</th>{GROUPS.map(([k, l]) => <th key={k} className="num">{l}: yes / answered</th>)}</tr></thead>
            <tbody>
              {STRATEGIES.map(({ key, label }) => (
                <tr key={key}>
                  <td className="wrap">{label}</td>
                  {GROUPS.map(([k]) => {
                    const s = g[k].strategies[key];
                    return <td key={k} className="num">{s.yes} / {s.answered}{s.answered ? ` (${Math.round((100 * s.yes) / s.answered)}%)` : ''}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {data.items ? <Items items={data.items} /> : (
        <div className="alert info">Choose one passage above to see correct answers per question.</div>
      )}

      <Students rows={data.rows} />
    </>
  );
}

function Pct({ v, bar = false }) {
  if (v == null) return <span className="muted">–</span>;
  const b = <span className="pct-bar" style={{ width: `${Math.max(2, v * 0.5)}px` }} aria-hidden />;
  return bar ? b : <>{fixed(v, 0)}%{b}</>;
}

function Items({ items }) {
  return (
    <>
      {['pre', 'post'].map((phase) => (
        <section className="card" key={phase}>
          <h2>{phase === 'pre' ? 'Pre-test' : 'Post-test'}: correct answers per question</h2>
          <p className="muted">The <span className="badge bad">Hardest</span> row has the lowest % correct across all students.</p>
          {items[phase].length === 0 ? <p className="muted">No items.</p> : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>#</th><th>Type</th><th className="wrap">Question</th>{GROUPS.map(([k, l]) => <th key={k} className="num">{l} (n)</th>)}</tr>
                </thead>
                <tbody>
                  {items[phase].map((r, i) => (
                    <tr key={r.id} className={r.hardest ? 'hardest' : ''}>
                      <td>{i + 1}</td>
                      <td>{r.typeLabel}{r.hardest && <> <span className="badge bad">Hardest</span></>}</td>
                      <td className="wrap">{r.stem}</td>
                      {GROUPS.map(([k]) => (
                        <td key={k} className="num">
                          {r[k].n ? <><b>{r[k].correct}/{r[k].n}</b> <small>({fixed(r[k].pct, 0)}%)</small><Pct v={r[k].pct} bar /></> : '–'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
      <section className="card">
        <h2>Accuracy by question type</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Type</th>{GROUPS.map(([k, l]) => <th key={k} className="num" colSpan={2}>{l}: pre → post</th>)}</tr>
            </thead>
            <tbody>
              {items.byType.map((r) => (
                <tr key={r.type}>
                  <td>{r.label}</td>
                  {GROUPS.map(([k]) => (
                    <td key={k} className="num" colSpan={2}>
                      {r[`${k}_pre`] == null ? '–' : `${fixed(r[`${k}_pre`], 0)}%`} → {r[`${k}_post`] == null ? '–' : `${fixed(r[`${k}_post`], 0)}%`}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Students({ rows }) {
  return (
    <section className="card">
      <h2>Students ({rows.length})</h2>
      {rows.length === 0 ? <p className="muted" style={{ margin: 0 }}>No student data yet.</p> : (
        <div className="table-wrap" style={{ maxHeight: 520 }}>
          <table>
            <thead>
              <tr>
                <th>Code</th><th>Group</th><th>Stage</th><th className="num">Pre</th><th className="num">Post</th><th>Change</th>
                <th className="num">Effort pre→post</th><th className="num">Confidence pre→post</th><th className="num">Helpful</th>
                <th className="num">Hints</th><th className="num">Att. before reveal</th><th className="num">Words</th><th className="num">Arabic</th>
                <th className="num">Splits</th><th className="num">Critical</th><th className="num">Offload</th><th className="num">Scaffold</th>
                <th className="num">Reading min</th><th className="wrap">Summary</th><th className="wrap">Most helpful</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.sessionId}>
                  <td><code>{r.code}</code>{r.excluded && <> <span className="badge warn">left out</span></>}</td>
                  <td>{r.group}</td>
                  <td>{r.stage}</td>
                  <td className="num">{r.preScore ?? '–'}</td>
                  <td className="num">{r.postScore ?? '–'}</td>
                  <td>{r.changeLabel ? <span className={`badge ${r.changeLabel === 'gain' ? 'good' : r.changeLabel === 'drop' ? 'bad' : ''}`}>{r.changeLabel} {signed(r.scoreChange)}</span> : '–'}</td>
                  <td className="num">{r.effortPre ?? '–'} → {r.effortPost ?? '–'}</td>
                  <td className="num">{r.confidencePre ?? '–'} → {r.confidencePost ?? '–'}</td>
                  <td className="num">{r.helpfulness ?? '–'}</td>
                  <td className="num">{r.hintsUsed}</td>
                  <td className="num">{r.attemptsBeforeReveal == null ? '–' : fixed(r.attemptsBeforeReveal, 1)}</td>
                  <td className="num">{r.wordsLookedUp}</td>
                  <td className="num">{r.arabicHints}</td>
                  <td className="num">{r.sentencesSplit}</td>
                  <td className="num">{r.criticalResponses}</td>
                  <td className="num">{r.offloadingIndex == null ? '–' : fixed(r.offloadingIndex)}</td>
                  <td className="num">{r.scaffoldIndex == null ? '–' : fixed(r.scaffoldIndex)}</td>
                  <td className="num">{r.readingMinutes ?? '–'}</td>
                  <td className="wrap" dir="auto">{r.summary}{r.summaryCopiedRatio >= 0.5 && <> <span className="badge warn">copied {Math.round(r.summaryCopiedRatio * 100)}%</span></>}</td>
                  <td className="wrap" dir="auto">{r.mostHelpful}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
