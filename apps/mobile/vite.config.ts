import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 5175,
    host: true,
    proxy: {
      '/api': {
        target: 'http://39.105.131.16:3008',
        changeOrigin: true
      }
    }
  },
  build: {
    target: 'esnext',
    outDir: 'dist'
  }
});
