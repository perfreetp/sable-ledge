import { defineConfig } from 'vitest/config';

// 纯逻辑（geometry / ergonomics / annotation / conflicts）不依赖 canvas，在 node 环境单测
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
