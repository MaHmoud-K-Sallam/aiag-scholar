export default function TopBar({ children }) {
  return (
    <header className="topbar">
      <a href="#/" className="brand" style={{ textDecoration: 'none', color: 'inherit' }}>
        <span className="brand-mark" aria-hidden>AS</span> <span className="brand-text">AIAG Scholar</span>
      </a>
      <span className="spacer" />
      {children}
    </header>
  );
}
