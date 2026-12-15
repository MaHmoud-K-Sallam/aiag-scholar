# AIAG Scholar

A web app that helps Jordanian EFL undergraduates read C1/C2 academic texts **without passive cognitive offloading**. The AI acts as an active scaffold: it asks before it tells, gives hints before answers, and always points back to the text.

Built by **The AI Avant-Garde (AIAG), ELO-Uni-9, Irbid National University** for the ELO-Uni 2026 research project *Differentiating AI Reading Scaffolds from Cognitive Offloading in EFL Tertiary Education*.

It runs on your own computer (localhost), or online on a host such as Render (see **Publishing online**). Locally, student data stays in `data/db.json`; online, it is stored in the team's own private Postgres database. The only thing sent to an outside service is the text needed for each AI request, which goes to Google Gemini.

---

## Quick start

Requirements: **Node.js 22.13 or newer**.

```bash
npm install
cp .env.example .env      # Windows PowerShell: Copy-Item .env.example .env
# edit .env: set GEMINI_API_KEY and TEACHER_PIN
npm run dev
```

Open **http://localhost:5173**.

| Page | URL |
|---|---|
| Student app | http://localhost:5173 |
| Teacher area (PIN) | http://localhost:5173/#/teacher |

`npm run dev` starts two processes: the API server on `127.0.0.1:3001` (Express) and the Vite dev server on `localhost:5173`, which proxies `/api` to the API. The Gemini key is read only by the server and is never sent to the browser.

Other scripts:

| Command | What it does |
|---|---|
| `npm test` | Runs the automated tests (61 tests; they use a fake Gemini, so no key or internet is needed) |
| `npm run build` then `npm start` | Serves the built app from the API server at http://127.0.0.1:3001 |

### `.env` settings

| Variable | Meaning | Default |
|---|---|---|
| `GEMINI_API_KEY` | Your key from https://aistudio.google.com/apikey | (none; AI features show a friendly error) |
| `GEMINI_MODEL` | Gemini model name (tested: `gemini-3.5-flash`, `gemini-3.5-flash-lite`) | `gemini-3.5-flash` |
| `GEMINI_THINKING_LEVEL` | Thinking level for student-facing calls; `low` is about 5× faster. Empty = model default. Teacher test drafting always uses the model default. | `low` |
| `TEACHER_PIN` | PIN for the teacher area | `change-me` (please change it) |
| `PORT` | API port | `3001` |
| `AI_REQUESTS_PER_MINUTE` | Per-student AI limit, to protect your quota | `20` |

> **Gemini quota.** On Google's **free tier** each model allows only a few requests per **day** (20 for Flash when this was tested). One student session uses roughly 20–40 AI requests, so a free key runs out after about one student. For a class, enable billing for the key's project in Google AI Studio, and check your limits at https://aistudio.google.com/rate-limit. When the quota runs out, students see a friendly "too many requests, please wait" message.

---

## Publishing online (Render + free Postgres)

GitHub stores the code; **Render** runs it, because GitHub Pages can only host static pages and this app needs its server for the AI and the data. The repository contains `render.yaml`, which tells Render how to build and start the app.

1. **Free database (keeps data across restarts).** Render's free servers forget their files on every restart, so the app stores its data in Postgres when `DATABASE_URL` is set. Create a free database at https://neon.tech (sign in with GitHub, create a project) and copy its **connection string** (`postgresql://...sslmode=require`).
2. **Deploy.** At https://render.com, sign in with GitHub, choose **New → Blueprint**, pick this repository, and fill in the three secrets:
   - `GEMINI_API_KEY`: your Gemini key
   - `TEACHER_PIN`: at least 8 characters. On a public host the teacher area stays locked until it is strong.
   - `DATABASE_URL`: the Neon connection string
3. Wait for the build (about 3 minutes). Your site is at `https://aiag-scholar.onrender.com` (or similar). The About page is at `/#/about`.

**GitHub Pages copy (optional).** `.github/workflows/pages.yml` builds the site and publishes it at `https://<user>.github.io/aiag-scholar/` on every push. GitHub Pages only hosts the website itself, so it sends its AI and data requests to the Render server:
1. In the GitHub repo, go to **Settings → Secrets and variables → Actions → Variables** and add `API_BASE_URL` = your Render address (e.g. `https://aiag-scholar.onrender.com`).
2. On Render, `CORS_ORIGINS` must contain the Pages address (`https://<user>.github.io`). It is already set in `render.yaml`.
3. Re-run the "Deploy site to GitHub Pages" workflow (Actions tab).

Until `API_BASE_URL` is set, the Pages copy shows a notice that the server is not connected; the About page works.

Notes:
- The free Render plan sleeps after about 15 minutes without visitors; the first visit after that takes about a minute to wake up. Open the site a few minutes before a class or judging session.
- Protection for a public site is built in:
  - limits per device (new codes, AI requests, uploads)
  - a daily AI cap (`AI_DAILY_LIMIT`, default 1500 in `render.yaml`)
  - an IP block after 10 wrong teacher PINs
  - security headers
- A Gemini free-tier key allows only a few requests per day. For a class, enable billing on the key's Google project.
- Your `.env` and `data/` folder are never uploaded to GitHub (`.gitignore`).

## Link to the research paper

This app is the platform described in the team's ELO-Uni 2026 paper, *Differentiating AI Reading Scaffolds from Cognitive Offloading in EFL Tertiary Education* (The AI Avant-Garde, ELO-Uni-9, Irbid National University).

- **About page** (http://localhost:5173/#/about) shows the research questions, links each feature to its research basis, summarises the pilot results, and explains how the app addresses the pilot's limits. It is written for judges and visitors.
- **Questionnaire wording** follows the paper: confidence in "reading English textbooks without any translation tools", helpfulness "with long sentences and hard words", and the four strategies, including "rereading sentences".
- **Test blueprint** follows Table 5: Q1 word meaning, Q2 main claim, Q3 word meaning, Q4 pronoun, Q5 word meaning, Q6 noun phrase, Q7 detail, Q8 word meaning, Q9 inference, Q10 overall argument. AI-drafted tests use the same blueprint.
- **Dashboard analyses** follow Tables 3–5:
  - mean (SD), median and range
  - paired t-test with Cohen's d, and Wilcoxon
  - improved / dropped / no change counts
  - "began with 8 or more" and "7 or less" subgroups
  - largest gain and largest drop
  - correct answers per question as counts (e.g. 12/17)
  - a **"Leave out zero pre-test scores"** switch for the supplementary analysis (section 3.6)
- **Limits addressed** (sections 3.7 and 5.3):
  - Parallel post-test forms are available. To use the same questions as the pilot, leave the post-test empty.
  - Mental effort uses identical wording before and after.
  - Groups are randomised in balanced blocks.
  - A Welch t-test compares score change between groups once each has n ≥ 5.

## Study guide, hard words, pronunciation, file upload

These features are built so the AI never replaces the student's thinking:

- **File upload** (.pdf, .docx, .pptx, .txt) for practice texts and teacher passages. The text is extracted on the local server (`server/extract.js`):
  - PDF lines are rejoined into paragraphs.
  - Each PowerPoint slide becomes a paragraph.
  - Scanned (image) PDFs and old .doc/.ppt files get a clear message.
  - For long files, "Keep the first 3000 words" trims the text so it can be read in parts.
- **Easy English (B1 / A2)** (new reader tab): the text is grouped into **sections of about 150–300 words**. Small paragraphs, such as PDF slide lines, are joined; very long ones are split. You can:
  - click **"Simplify section"** under any section, or **"Simplify the whole text"** (section by section, with Stop / Continue);
  - in **practice mode only**, click **"Summarize in easy English"** for an immediate summary (general idea and main ideas) with sources. In the study, students still write their own summary first (Study guide), so the research comparison is unchanged.

  Slide notes are turned into connected sentences, and numbers and formulas are kept. Each simplified section shows:
  - the easy version, with the easier words highlighted and a 🔊 Listen button
  - a table of hard words and their easy replacements
  - "Now read the original paragraph again", with the hard words highlighted in the real text
  - the critical-thinking prompt

  Each paragraph and level is generated once and cached for everyone. Requests are logged (`simplify_paragraph`) and count toward the offloading index, since no own attempt comes first. The study guide's AI summary can also be written at B1 or A2.
- **Highlight hard words** (Words mode): the AI lists academic or hard-to-pronounce words in the text, and they are only underlined, with **no meanings**. The student still taps a word and guesses first. The list is generated once per passage and cached.
- **Pronunciation and simpler word**: after the guess, word help also shows an easy respelling (e.g. *dih-FYOOS*), the IPA, a 🔊 Listen button (the browser's own English voice, no API call), and a simpler word with the same meaning here.
- **Study guide** (new reader tab):
  1. The student writes the **General Idea (الفكرة العامة)** and **Main & Sub-Ideas (الأفكار الرئيسية والفرعية)**. Drafts are autosaved.
  2. **Compare with AI** unlocks only after one full sentence of general idea and at least one main idea; the server enforces this. The comparison shows the AI's version with "Where is this in the text?" for each idea, feedback (covered / look again for / not supported by the text), and the critical-thinking prompt.
  3. **Vocabulary & pronunciation (تبسيط الكلمات)** lists the words the student looked up, with pronunciation, simpler word and meaning.
  4. **Copy**, **Download .txt** and **Save as PDF** (through the browser's print dialog, which keeps Arabic text correct).
  - Each comparison is logged as help *after* an attempt, so it counts toward the scaffold index.

## Practise with your own text

From the welcome page, **Practise with my own text** gives a practice-only code. The user pastes a text or uploads a .pdf/.docx/.pptx/.txt file (30–3000 words) and reads it with all the scaffold tools: word help, sentence splitter, Socratic tutor, Check the AI, and own-words summary. Practice texts:

- are private to the code, and can be deleted with everything recorded about them;
- are **never** included in the dashboard, statistics or CSV exports;
- are available to study participants only **after they finish a study passage**, so practice cannot give either study group extra tool exposure before their tests. Practice-only codes cannot join the study.

## How a student session works

1. **Consent screen** with an information sheet and an Arabic summary. The student then gets an **anonymous code** (e.g. `SCH-7K3Q`). No names or emails are collected. The code lets them resume later.
2. **Random group assignment**: `scaffold` (AIAG tools) or `standard` (plain AI summary and translation). Assignment uses permuted blocks of 4, so the groups stay balanced.
3. For each passage the server enforces this order:
   1. **Confidence** rating (1–5).
   2. **Pre-test**: 10 multiple-choice questions with **no tool access**. The AI endpoints refuse requests outside the reading stage.
   3. **Mental effort** (1–5) and a yes/no check of 4 strategies: translating mentally, breaking long sentences, rereading, guessing from context.
   4. **Reading** with the group's tools.
   5. **Post-test**: **parallel** questions, with the same types in the same order but about different parts of the text. If a passage has no post-test, the pre-test is reused, and this is recorded.
   6. **Mental effort** again (identical wording, defined once in `shared/instruments.js`), **helpfulness** (1–5), "Which feature helped most?", and **confidence** again (same wording) so confidence change can be measured.

Scores are not shown to students during the study, to avoid test effects.

### Scaffold tools (treatment group)

| Feature | What the student does first | What the AI then does |
|---|---|---|
| **Words** | Taps a word and **guesses** its meaning from context (or says "I don't know", which is logged as no attempt) | Gives feedback on the guess, a simple English definition, the meaning in this sentence, and a new example. The **Arabic hint** stays on the server until the student asks for it. Words can be saved to **My words**. |
| **Long sentences** | Taps a sentence and **marks the main clause** | Shows the main clause with subject and verb, the parts and their connectors, how they connect, what each pronoun or noun phrase refers to, and a simpler version. The student's marking is scored against the AI's main clause. |
| **Ask the tutor** (Socratic) | Asks a question; suggested questions focus on main claim, overall argument and inference | Gives a guiding question, then hint level 1 **nudge**, 2 **clue**, 3 **explanation**. Each attempt gets feedback without the answer. **The answer unlocks only after ≥ 1 attempt and ≥ 1 hint.** The server enforces this and keeps the answer hidden until then. |
| **Think critically** (after every explanation) | "Do you agree? Where in the text is the evidence?" | **Check the AI** shows the exact source chunk(s) the answer was based on. |
| **Summary gate** | Writes a 1–2 sentence summary in their own words before the post-test | The server measures how much was copied from the passage (shared 4-word sequences) and warns at ≥ 50%. |

One interpretation to note: if a student answers a Socratic question **correctly** without any hint, they may compare with the model answer. They already have the answer, so this is not offloading. In every other case the attempt + hint rule applies.

### Standard AI (comparison group)

A plain **summary** of the passage and plain Arabic **translation** of a tapped sentence or paragraph. There is no guessing first, no hints, no critical prompts and no summary gate. The only addition is the "AI can be wrong" notice, which both groups see.

---

## RAG: how answers stay grounded in the passage

`server/rag.js`

1. **Chunking**: each paragraph is split into chunks of at most 3 sentences or about 90 words, labelled `C1, C2, …`.
2. **Index**: a local **BM25 keyword index** with light stemming and stop-words. It needs no API calls, costs nothing, and gives the same result every time.
3. **Retrieval before every AI call**:
   - Detail questions get the top 3 chunks.
   - Whole-passage questions (main claim, overall argument, purpose, gist) get every chunk, because their evidence is spread across the text.
   - Sentence and word help get the sentence's own chunk, the chunk before it (for pronoun antecedents), and the top BM25 hits.
4. **Prompt rules** (`server/prompts.js`): use **only** the excerpts, say so when the answer is not there, cite chunk IDs, reply in fixed JSON. Unknown chunk IDs from the model are dropped. Questions the passage does not answer get "Not in the passage" instead of a guess.

---

## Interaction log and indices

Every action is logged with a timestamp, anonymous code, session, group and passage (`server/logger.js`). Logged events include words looked up, Arabic hints, sentences split, Socratic questions, attempts, hints (with level), reveals (with attempts before reveal), critical responses, "Check the AI" clicks, saved words, the summary, and stage changes.

**Help requests** are vocabulary definitions, Arabic hints, sentence splits, Socratic hints, answer reveals, and Standard summaries/translations. Each one records whether the student had **attempted first**.

- **Offloading index** = help requests made *before* an own attempt ÷ all help requests
- **Scaffold index** = help requests made *after* an own attempt ÷ all help requests

Standard-group requests always count as "before attempt", since that mode has no attempt step.

---

## Teacher area (`#/teacher`)

**Passage library**
- Paste a text or upload a `.txt` file. Leave a blank line between paragraphs.
- **Generate draft tests with AI**: two parallel 10-item multiple-choice tests in the recommended type order (2 word meaning, 1 main claim, 1 noun phrase, 2 pronoun reference, 2 detail, 1 inference, 1 overall argument). **Review every item and its correct answer**, edit as needed, then click **Save and make available**. Students only see passages marked available.
- The default passage, *"Who Answers for the Algorithm? Bias and Accountability in Automated Decisions"* (C1, about 520 words), ships with hand-written parallel tests.

**Dashboard** (filter by passage)
- **Per group** (Scaffold / Standard / All): mean (SD) for pre, post and change in test score, mental effort and confidence. For **n ≥ 5** it also shows a **paired t-test** and a **Wilcoxon signed-rank test** (exact p for n ≤ 25 without ties, otherwise normal approximation with tie and continuity correction; zero differences dropped).
- Gain / drop / no-change counts, offloading and scaffold index, helpfulness, hints, attempts before reveal, words looked up, Arabic hints, sentences split.
- Strategy counts.
- **% correct per question** for each group, with the **hardest** item flagged, and accuracy by question type, pre → post.
- **Per student**: every measure, the summary (flagged if copied), and the answer to "Which feature helped most?".
- **Export CSV**: one row per student × passage (including per-item correctness), plus the raw event log. The files are UTF-8 with BOM, so Arabic opens correctly in Excel.
- A note that **small samples limit conclusions**.

The statistics code (`server/stats.js`) has no dependencies and is checked in `tests/stats.test.js` against closed-form t-distribution values and exact Wilcoxon counts.

---

## Safety and ethics

- Consent screen before any data is collected. Taking part is voluntary and does not affect grades.
- Anonymous random codes only. There are no personal fields anywhere in the data model.
- A standing **"AI can be wrong"** notice, plus "Check the AI" source views in the scaffold mode.
- Students are told that what they type is sent to Google Gemini and that they should not type personal information.
- **Rate limits**: per-student limit (`AI_REQUESTS_PER_MINUTE`). Gemini `429` and `5xx` responses are retried with backoff, then shown as friendly messages ("The AI tutor is getting too many requests… wait about 30 seconds"). The same applies to timeouts, a missing key, and a wrong model name.
- Locally the server binds to `127.0.0.1` only. Online (`HOST=0.0.0.0`) the teacher area stays locked until a PIN of 8+ characters is set, and an IP is blocked after 10 wrong PINs.

---

## Project structure

```
server/
  index.js            Express app (binds 127.0.0.1)
  config.js           .env loading
  db.js               JSON-file store (data/db.json, atomic writes)
  gemini.js           Gemini REST client, retries, friendly errors, per-student rate limit
  rag.js              chunking + BM25 retrieval
  prompts.js          all prompts (grounding rules, JSON shapes)
  logger.js           interaction log + which events are "help requests"
  metrics.js          per-session metrics and offloading/scaffold indices
  stats.js            mean, SD, paired t-test, Wilcoxon signed-rank
  seed.js, data/samplePassage.js   default passage + parallel tests
  routes/
    students.js       anonymous codes, random group assignment
    passages.js       student-facing passage library (no answer keys)
    sessions.js       study flow, stage enforcement, scoring, summary gate
    ai.js             splitter, vocabulary, Socratic, critical, standard AI, sources
    words.js          personal word list
    teacher.js        PIN, passage CRUD, AI test drafts, dashboard, CSV
shared/
  text.js             paragraph/sentence/word splitting (used by server AND browser)
  instruments.js      questionnaire wording (identical pre/post), question types, stages
src/                  React app (student/, teacher/, components/)
tests/                node:test suites (API with fake Gemini, RAG, statistics)
```

## Data and backups

All data is in `data/db.json`, which is created on first run and excluded from git. Copy that file to back up a study. Delete it to start fresh; the sample passage is re-created automatically.

## Limitations

- Main-clause scoring compares the words the student marked with the AI's main clause, so it is only as good as the AI's analysis. Students are prompted to check it.
- The copy check catches verbatim copying, not close paraphrase.
- BM25 matches words, not meaning. A question worded very differently from the text may retrieve the opening and closing chunks only. The model is then told to say if the answer is not in them.
- Small classes give unstable p-values. Treat the results as exploratory, as the dashboard says.
