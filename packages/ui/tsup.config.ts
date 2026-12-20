import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/courses/index.ts'],
  format: ['cjs', 'esm'],
  dts: true,
  clean: true,
  sourcemap: true,
  treeshake: true
});
