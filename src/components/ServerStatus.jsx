/**
 * Shows a banner when the AIAG Scholar server cannot be reached, e.g. on the
 * GitHub Pages copy before a server is connected, or while a free server wakes up.
 * Retries in the background (a sleeping free server needs ~1 minute to start).
 */
import { useEffect, useState } from 'react';
import { API_BASE, apiUrl, isStaticBuild } from '../api.js';

export default function ServerStatus() {
  const notConnected = isStaticBuild && !API_BASE;
  const [state, setState] = useState(notConnected ? 'none' : 'checking'); // checking | ok | waiting | none
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (notConnected) return undefined;
    let stop = false;
    let timer;
    const check = async (n) => {
      try {
        const r = await fetch(apiUrl('/health'), { signal: AbortSignal.timeout(20_000) });
        if (!r.ok) throw new Error();
        if (!stop) setState('ok');
      } catch {
        if (stop) return;
        setState('waiting');
        setTries(n + 1);
        if (n < 20) timer = setTimeout(() => check(n + 1), 8000);
      }
    };
    check(0);
    return () => { stop = true; clearTimeout(timer); };
  }, [notConnected]);

  if (state === 'ok' || state === 'checking') return null;
  return (
    <div className="alert warn" role="status" style={{ borderRadius: 0, borderInline: 0, textAlign: 'center' }}>
      {state === 'none' ? (
        <>This GitHub Pages copy is not connected to an AIAG Scholar server yet, so the reading tools cannot work here.
          The <a href="#/about">About the research</a> page works.</>
      ) : tries < 20 ? (
        <>Connecting to the AIAG Scholar server… If it was asleep, this can take up to a minute. Please wait.</>
      ) : (
        <>The AIAG Scholar server is not responding. Please try again later.</>
      )}
    </div>
  );
}
