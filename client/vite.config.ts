import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' makes the build work from any URL path, which is what GitHub Pages
// project sites (https://user.github.io/repo-name/) need. No router, so nothing else to configure.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5173 },
  // The 3D engine is one big chunk, loaded only when a match starts.
  build: { chunkSizeWarningLimit: 900 },
});
