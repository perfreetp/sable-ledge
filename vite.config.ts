import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

// base './' keeps the built dist relocatable (also usable from static hosts / artifact folders)
export default defineConfig({
  plugins: [solid()],
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2500,
  },
});
