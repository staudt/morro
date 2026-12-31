import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';
import { prepareMaps } from './tools/prepareMaps';

export default defineConfig({
  // Relative base, so the build works under https://staudt.github.io/morro/ and anywhere else.
  base: './',
  plugins: [prepareMaps()],
  server: { port: 5180, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // More workers than this share cores: the suite is no faster, and the slowest tests take nearly twice as long.
    maxWorkers: Math.min(6, Math.max(1, availableParallelism() - 1)),
  },
});
