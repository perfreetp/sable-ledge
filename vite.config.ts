import { defineConfig } from 'vite';

// 原生 TS + Web Components，无前端框架；Babylon.js 负责三维场景。
export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
    open: false,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2400,
    sourcemap: false,
  },
});
