/**
 * "Upload a file" button: .txt, .pdf, .docx, .pptx.
 * The file is sent to the local server, which extracts the text (server/extract.js).
 */
import { useRef, useState } from 'react';
import { Spinner } from './common.jsx';
import { apiUrl } from '../api.js';

export const ACCEPT = '.txt,.pdf,.docx,.pptx,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation';

export default function FileImport({ onText, onError, label = 'Upload a file' }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) { onError?.(new Error('That file is too large (maximum 15 MB).')); return; }
    setBusy(true); onError?.(null);
    try {
      const res = await fetch(apiUrl(`/extract?name=${encodeURIComponent(file.name)}`), {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'The file could not be read.');
      onText(data);
    } catch (x) {
      onError?.(x instanceof TypeError ? new Error('Cannot reach the AIAG Scholar server. Is it running?') : x);
    } finally { setBusy(false); }
  };

  return (
    <span className="row" style={{ gap: 8 }}>
      <button type="button" className="small" disabled={busy} onClick={() => input.current?.click()}>
        📄 {label} <small className="muted">(.pdf .docx .pptx .txt)</small>
      </button>
      {busy && <Spinner>Reading the file…</Spinner>}
      <input ref={input} type="file" accept={ACCEPT} onChange={pick} style={{ display: 'none' }} />
    </span>
  );
}
