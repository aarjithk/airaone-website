import { defineConfig } from 'vite';

export default defineConfig({
  // relative asset paths, so the built site works at any address (a GitHub Pages project path included)
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: { host: '127.0.0.1', port: 5180, strictPort: true },
});
