import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Local development: the React app runs on http://localhost:5173 and proxies
// /api to the Express server (127.0.0.1:3001), so the API key stays server-side.
//
// GitHub Pages build (see .github/workflows/pages.yml):
//   VITE_BASE=/aiag-scholar/       the site lives under /<repository name>/
//   VITE_API_BASE=https://...      the online server (e.g. Render) that runs the API
export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  server: {
    host: 'localhost',
    port: 5173,
    proxy: { '/api': `http://127.0.0.1:${process.env.PORT || 3001}` },
  },
});
