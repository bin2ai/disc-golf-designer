import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  test: { globals: true, environment: 'node' },
  build: { chunkSizeWarningLimit: 900 },
} as any);
