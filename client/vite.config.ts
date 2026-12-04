import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { pwa } from './pwa/vitePwa';

// base './' makes the build work from any URL path, which is what GitHub Pages
// project sites (https://user.github.io/repo-name/) need. No router, so nothing else to configure.
export default defineConfig({
  base: './',
  plugins: [react(), pwa()], // pwa(): offline copy of the game, see pwa/vitePwa.ts
  server: { port: 5173 },
  // The 3D engine is one big chunk, loaded only when a match starts.
  build: { chunkSizeWarningLimit: 900 },
});
