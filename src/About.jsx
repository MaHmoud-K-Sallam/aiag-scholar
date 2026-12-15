/**
 * "About the research": how each feature of AIAG Scholar follows from the team's
 * study and the literature it reviews. Content mirrors the ELO-Uni-9 paper.
 */
import TopBar from './components/TopBar.jsx';

const DESIGN = [
  {
    feature: 'Sentence splitter',
    does: 'The student first marks the main clause; then the AI shows the parts of the sentence, how they connect, the subject and verb, and what each pronoun or noun phrase refers to.',
    basis: 'Understanding can improve when complicated information is broken into parts and the reader sees how the parts fit together (Council of Europe, 2020). Answers RQ1: long C1/C2 syntax.',
  },
  {
    feature: 'Word help: guess first',
    does: 'The student guesses a word’s meaning from context before seeing a simple English definition and a new example.',
    basis: 'Lowering extraneous load (hard vocabulary) can free attention for higher-order analysis (Anggraini, 2026). Guessing keeps the reasoning with the learner (UNESCO, 2023). Answers RQ1: academic vocabulary.',
  },
  {
    feature: 'Pronunciation and a simpler word',
    does: 'After guessing, the student also sees how to say the word (easy respelling + IPA, with a Listen button) and an easier word with the same meaning.',
    basis: 'Meaning can be made easier through synonyms, simplification or paraphrasing (Council of Europe, 2020). Answers RQ1: hard academic vocabulary.',
  },
  {
    feature: 'Easy English (B1 / A2)',
    does: 'The student taps “Simplify” under a paragraph and reads it rewritten at B1 or A2 level, with a table of hard words and their easy replacements. Then they reread the original paragraph, where the hard words are highlighted.',
    basis: 'Meaning can be made easier through synonyms, simplification or paraphrasing (Council of Europe, 2020). A lower-level bridge reduces extraneous load (Anggraini, 2026); returning to the original keeps the C1 text as the goal (RQ1).',
  },
  {
    feature: 'Highlight hard words',
    does: 'The AI finds academic or hard-to-pronounce words and only underlines them; it gives no meanings. The student still taps and guesses first.',
    basis: 'Points attention to the vocabulary barrier (RQ1) without handing over the answer, so the reasoning stays with the learner (UNESCO, 2023).',
  },
  {
    feature: 'Study guide: student first, then compare',
    does: 'The student writes the general idea and the main and sub-ideas; only then can they compare with the AI’s summary (in B1 or A2 English), see what they covered or missed, and check each AI point in the text. Copy, download (.txt) or save as PDF.',
    basis: 'A ready AI summary would be passive offloading (Gerlich, 2025); writing first keeps ownership of comprehension (Alghamdi & Alghizzi, 2026), and comparing builds critical AI literacy (Anggraini, 2026).',
  },
  {
    feature: 'Arabic hint on request',
    does: 'An Arabic equivalent appears only after the student tries, or asks for it.',
    basis: 'In mediation a learner builds meaning, at times across two languages (Council of Europe, 2020). In the pilot, 19 of 20 students translated words into Arabic mentally.',
  },
  {
    feature: 'Socratic tutor',
    does: 'The AI asks a guiding question, then gives three hint levels (nudge, clue, explanation). The answer unlocks only after at least one attempt and one hint.',
    basis: 'Posing questions helps people activate what they already know (Council of Europe, 2020); GenAI has some potential to act as an opponent in a Socratic dialogue (UNESCO, 2023). Answers RQ2.',
  },
  {
    feature: 'Extra focus on inference and the overall argument',
    does: 'Suggested questions and guidance target the main claim, the overall argument and inference.',
    basis: 'Argument evaluation and inference-making are the weakest skills of EFL university students (Anggraini, 2026). In the pilot, the inference question was the hardest item (8 of 20 correct).',
  },
  {
    feature: '“Do you agree? Where is the evidence?” + Check the AI',
    does: 'After every AI explanation, the student judges it and points to the evidence; “Check the AI” shows the exact source text.',
    basis: 'GenAI output can look accurate even when it holds errors (UNESCO, 2023). Critical AI literacy must be taught explicitly; it does not grow from exposure alone (Feng et al., 2026, as cited in Anggraini, 2026).',
  },
  {
    feature: 'Answers only from the text (RAG)',
    does: 'Before every answer the app retrieves the relevant parts of the passage; the AI must answer only from them and say when the text does not answer the question.',
    basis: 'Keeps humans able to check the accuracy of AI content (UNESCO, 2023) and reduces the risk of convincing but wrong output.',
  },
  {
    feature: 'Own-words summary before moving on',
    does: 'The student writes a 1–2 sentence summary; copying from the text is detected.',
    basis: 'Teaching should include critical-thinking tasks so students do not lean passively on AI (Gerlich, 2025); learners should see comprehension as their own achievement (Alghamdi & Alghizzi, 2026).',
  },
  {
    feature: 'Offloading index vs scaffold index',
    does: 'Every AI help request is logged with whether the student tried first. The teacher sees how much help came before vs after an own attempt.',
    basis: 'Cognitive offloading reduces deep and reflective thinking (Gerlich, 2025). Measuring it is how the app tells a scaffold from an answer machine (RQ2).',
  },
  {
    feature: 'Practise with your own text',
    does: 'Any student can paste a course text or upload a study file (.pdf, .docx, .pptx, .txt) and use all the tools on it.',
    basis: 'Learners’ control over their own ways of learning should be strengthened (UNESCO, 2023).',
  },
];

const LIMITS = [
  ['The same questions were used in both tests (3.7).', 'Teachers can add a parallel post-test (same question types, different parts of the text). The built-in passage has one.'],
  ['The two effort items were worded differently (3.7).', 'Mental effort is asked with identical wording before and after.'],
  ['The groups were unequal: 17 vs 3 (5.3).', 'Students are randomly assigned in balanced blocks of four.'],
  ['No test compared the two groups (5.3).', 'The dashboard compares score change between groups (Welch t-test) once each group has n ≥ 5.'],
  ['One passage only (5.3).', 'Teachers can add passages and draft tests with AI; students can practise on their own texts.'],
  ['No measure of how students used the tool beyond self-report (3.7).', 'Every interaction is logged: hints, attempts before reveal, words looked up, Arabic hints, sentences split.'],
];

export default function About() {
  return (
    <>
      <TopBar><a href="#/" className="small" style={{ fontSize: '.9rem' }}>Open the app</a></TopBar>
      <main className="page" style={{ maxWidth: 900 }}>
        <span className="badge accent">ELO-Uni 2026 · The AI Avant-Garde (AIAG) · ELO-Uni-9 · Irbid National University</span>
        <h1 style={{ marginTop: 12 }}>Differentiating AI Reading Scaffolds from Cognitive Offloading in EFL Tertiary Education</h1>
        <p className="muted">A case study on a small sample at Irbid National University, Jordan. AIAG Scholar is the reading platform the team built for this study.</p>

        <section className="card">
          <h2>Research questions</h2>
          <p><b>RQ1.</b> How can the barrier of the C1/C2-level syntactic structures and academic vocabulary items in textbooks that present the most severe reading comprehension difficulties for Jordanian undergraduates at Irbid National University be reduced?</p>
          <p style={{ margin: 0 }}><b>RQ2.</b> What structural and interactive design parameters differentiate a custom AI reading interface that functions as an active cognitive scaffold from one that leads to passive cognitive offloading?</p>
        </section>

        <section className="card">
          <h2>Design: each feature and why</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Feature</th><th className="wrap">What the student does</th><th className="wrap">Research basis</th></tr></thead>
              <tbody>
                {DESIGN.map((d) => (
                  <tr key={d.feature}><td className="wrap" style={{ minWidth: 160 }}><b>{d.feature}</b></td><td className="wrap">{d.does}</td><td className="wrap">{d.basis}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card">
          <h2>The pilot study (14–22 November 2026)</h2>
          <p>20 undergraduates read one C1 passage on algorithmic bias and accountability and took a 10-question test before and after using a tool (AIAG Scholar n = 17; standard AI tools for summaries and translation n = 3).</p>
          <div className="stat-grid" style={{ marginBottom: 12 }}>
            <div className="stat"><div className="k">AIAG Scholar, mean score</div><div className="v">6.24 → 7.65</div><div className="k">out of 10 (n = 17)</div></div>
            <div className="stat"><div className="k">Mental effort, all students</div><div className="v">4.25 → 3.53</div><div className="k">out of 5</div></div>
            <div className="stat"><div className="k">Tool helpfulness</div><div className="v">4.35</div><div className="k">out of 5 (platform users)</div></div>
            <div className="stat"><div className="k">Hardest item</div><div className="v">Inference</div><div className="k">8 of 20 correct on the pre-test</div></div>
          </div>
          <p style={{ margin: 0 }}>
            Leaving out two zero pre-test scores, the mean change for 15 platform students was 0.40 points (t(14) = 0.56, p = .585, d = 0.14).
            The sample was small and the groups were unequal, so these results are exploratory.
          </p>
        </section>

        <section className="card">
          <h2>How the app addresses the study’s limits</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th className="wrap">Limit in the pilot</th><th className="wrap">In AIAG Scholar</th></tr></thead>
              <tbody>{LIMITS.map(([a, b]) => <tr key={a}><td className="wrap">{a}</td><td className="wrap">{b}</td></tr>)}</tbody>
            </table>
          </div>
        </section>

        <section className="card">
          <h2>Ethics</h2>
          <ul style={{ margin: 0 }}>
            <li>Consent screen; anonymous random codes, no names or student numbers.</li>
            <li>A standing reminder that AI can be wrong, and a source view for every AI explanation.</li>
            <li>Study data is kept only by the research team (on its own computer or its private database); only the text needed for each request is sent to the AI service.</li>
            <li>Protection for public use: limits per device, a daily AI cap, and a locked teacher area.</li>
          </ul>
        </section>

        <section className="card">
          <h2>References</h2>
          <ul style={{ margin: 0, paddingInlineStart: 20 }} className="stack">
            <li>Alghamdi, L. H., &amp; Alghizzi, T. M. (2026). Personalization and the homogenization debate in AI-adaptive EFL reading: Cognitive load, learner agency, and reading development. <i>Behavioral Sciences, 16</i>(9), 1478.</li>
            <li>Anggraini, Y. (2026). Metacognitive scaffolding through AI-assisted digital annotation: Developing argument evaluation and inference-making in EFL academic reading. <i>Reforma: Jurnal Pendidikan dan Pembelajaran, 16</i>(1), 30–47.</li>
            <li>Council of Europe. (2020). <i>Common European Framework of Reference for Languages: Learning, teaching, assessment. Companion volume.</i></li>
            <li>Gerlich, M. (2025). AI tools in society: Impacts on cognitive offloading and the future of critical thinking. <i>Societies, 15</i>(1), 6.</li>
            <li>UNESCO. (2023). <i>Guidance for generative AI in education and research.</i></li>
            <li>Zawacki-Richter, O., Marín, V. I., Bond, M., &amp; Gouverneur, F. (2019). Systematic review of research on artificial intelligence applications in higher education: Where are the educators? <i>International Journal of Educational Technology in Higher Education, 16</i>, 39.</li>
          </ul>
        </section>
        <p style={{ textAlign: 'center' }}><a href="#/" className="btn" style={{ display: 'inline-block', textDecoration: 'none' }}>Open AIAG Scholar</a></p>
      </main>
    </>
  );
}
