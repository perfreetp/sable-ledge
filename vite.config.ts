import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// paper 主入口为 UMD 风格 paper-full.js，预打包以规避 CJS 互操作问题
export default defineConfig({
  plugins: [svelte()],
  optimizeDeps: { include: ['paper'] },
});
