import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  // Node cannot load RRule as a named ESM export from the package's CJS entry.
  noExternal: ['rrule'],
  dts: true,
  clean: true,
  sourcemap: true,
  treeshake: true
});
