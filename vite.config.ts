import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 前端固定 5180; 模拟接口固定 3301(可被 API_TARGET / API_PORT 覆盖)
const apiTarget = process.env.API_TARGET || 'http://127.0.0.1:3301'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5180,
    strictPort: true,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
  },
})
