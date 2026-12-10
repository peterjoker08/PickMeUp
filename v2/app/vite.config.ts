import { defineConfig } from 'vite';

// base './' so the build works from any folder (GitHub Pages, a phone's local server, Capacitor).
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});
