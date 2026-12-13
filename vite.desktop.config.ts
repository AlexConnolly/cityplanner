import { defineConfig } from 'vite';

// Desktop build: one classic script that electron/compile.cjs turns into V8 bytecode, so the exe ships no JavaScript source.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist-desktop',
    lib: { entry: 'src/main.ts', formats: ['iife'], name: 'CF', fileName: () => 'game.js', cssFileName: 'game' },
  },
});
