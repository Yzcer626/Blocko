import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  clean: true,
  noExternal: ['@blocko/core', '@blocko/skins'],
  target: 'es2022'
});
