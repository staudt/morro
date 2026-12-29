import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base, so the build works under https://staudt.github.io/morro/ and anywhere else.
  base: './',
  server: { port: 5180, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
