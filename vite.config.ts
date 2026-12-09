import { defineConfig } from 'vitest/config';
export default defineConfig({
  base: './',
  server: { port: 5199 },
  test: { exclude: ['tests/scratch/**', 'node_modules/**'], css: true, testTimeout: 30000 },
});
