import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const page = (f: string) => fileURLToPath(new URL(f, import.meta.url));

// base './' so the build works from any folder (GitHub Pages, a phone's local server, Capacitor).
// Two pages: the battle screen (index.html) and the opening (opening.html).
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: { main: page('./index.html'), opening: page('./opening.html') },
    },
  },
});
