/**
 * Top-level routing (hash based, no router dependency):
 *   #/teacher  -> teacher area (PIN protected)
 *   anything else -> student app
 */
import { useEffect, useState } from 'react';
import StudentApp from './student/StudentApp.jsx';
import TeacherApp from './teacher/TeacherApp.jsx';
import About from './About.jsx';
import ServerStatus from './components/ServerStatus.jsx';

const useHash = () => {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
};

export default function App() {
  const hash = useHash();
  if (hash.startsWith('#/about')) return <About />;
  return (
    <>
      <ServerStatus />
      {hash.startsWith('#/teacher') ? <TeacherApp /> : <StudentApp />}
    </>
  );
}
