import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The React app runs on http://localhost:5173 and proxies /api to the
// Express server (127.0.0.1:3001), so the API key stays server-side.
export default defineConfig({
  plugins: [react()],
  server: {
    host: 'localhost',
    port: 5173,
    proxy: { '/api': `http://127.0.0.1:${process.env.PORT || 3001}` },
  },
});
