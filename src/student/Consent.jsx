/** Consent screen (ethics): information sheet + explicit agreement before a code is created. */
import { useState } from 'react';
import { api } from '../api.js';
import { Arabic, ErrorBox } from '../components/common.jsx';

export default function Consent({ onAccept, onDecline, practice = false }) {
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const accept = async () => {
    setBusy(true); setErr(null);
    try { onAccept(await api('POST', '/students', { consent: true, practiceOnly: practice })); } catch (x) { setErr(x); } finally { setBusy(false); }
  };

  if (practice) {
    return (
      <main className="page">
        <h1>Before you start</h1>
        <div className="card stack">
          <p>You will get an <b>anonymous code</b> so you can come back to your texts. We never ask for your name.</p>
          <ul>
            <li>Practice is <b>not</b> part of the study. Your texts are private to your code.</li>
            <li>The text you paste and what you type are sent to <b>Google's Gemini AI</b> to create explanations. <b>Do not paste personal information.</b></li>
            <li>You can delete your texts at any time.</li>
          </ul>
          <div className="alert warn"><b>AI can be wrong.</b> It can misread a text or oversimplify. Always check its answers against the text.</div>
          <Arabic>
            <p><b>بالعربية:</b> ستحصل على رمز مجهول للعودة إلى نصوصك، ولن نطلب اسمك. التدريب ليس جزءًا من الدراسة. يُرسَل النص الذي تلصقه إلى خدمة Gemini من Google لإنتاج الشروح، فلا تُدخل أي معلومات شخصية. قد يخطئ الذكاء الاصطناعي، فتحقّق دائمًا من النص.</p>
          </Arabic>
          <label className="opt" style={{ marginTop: 8 }}>
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>I understand. Give me a code.</span>
          </label>
          <ErrorBox error={err} />
          <div className="row">
            <button className="primary" disabled={!agree || busy} onClick={accept}>{busy ? 'Creating your code…' : 'Continue'}</button>
            <button className="ghost" onClick={onDecline}>Back</button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="page">
      <h1>Information and consent</h1>
      <div className="card stack">
        <h2>What is this study?</h2>
        <p>We are studying how AI reading tools can help university students understand difficult academic texts in English while still doing the thinking themselves.</p>
        <h3>What will I do? (about 40–60 minutes)</h3>
        <ol>
          <li>Rate how confident you feel.</li>
          <li>Answer 10 questions about a passage <b>without</b> any tools.</li>
          <li>Rate your mental effort and say which reading strategies you used.</li>
          <li>Read the passage again with an AI reading tool.</li>
          <li>Answer 10 similar questions, then a short questionnaire.</li>
        </ol>
        <p>You will be <b>randomly</b> given one of two versions of the tool. Both are useful; we want to compare them.</p>
        <h3>Your data</h3>
        <ul>
          <li><b>Anonymous:</b> you get a random code. We never ask for your name, email or student number.</li>
          <li>We save your answers, ratings, and how you use the tool (for example hints used and words looked up, with times).</li>
          <li>Results are reported only for groups, for research and teaching.</li>
          <li>What you type into the AI tool is sent to Google's Gemini AI service to create replies. <b>Do not type personal information.</b></li>
        </ul>
        <h3>Your rights</h3>
        <p>Taking part is voluntary. You can stop at any time. Taking part or not has no effect on your grades.</p>
        <div className="alert warn"><b>AI can be wrong.</b> It can misread a text or oversimplify. This tool will always ask you to check its answers against the passage.</div>
        <Arabic>
          <p><b>ملخّص بالعربية:</b> هذه دراسة عن كيفية مساعدة أدوات الذكاء الاصطناعي في فهم النصوص الأكاديمية الإنجليزية. مشاركتك طوعية، ويمكنك التوقف في أي وقت دون أي أثر على علاماتك. لن نطلب اسمك؛ ستحصل على رمز مجهول فقط. سنحفظ إجاباتك وتقييماتك وطريقة استخدامك للأداة لأغراض البحث فقط. ما تكتبه في الأداة يُرسَل إلى خدمة Gemini من Google لإنتاج الردود، فلا تكتب أي معلومات شخصية. تذكّر: قد يخطئ الذكاء الاصطناعي، فتحقّق دائمًا من النص.</p>
        </Arabic>
        <label className="opt" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>I have read this information. I agree to take part, and I know I can stop at any time.</span>
        </label>
        <ErrorBox error={err} />
        <div className="row">
          <button className="primary" disabled={!agree || busy} onClick={accept}>{busy ? 'Creating your code…' : 'I agree: give me my code'}</button>
          <button className="ghost" onClick={onDecline}>I do not want to take part</button>
        </div>
      </div>
    </main>
  );
}
