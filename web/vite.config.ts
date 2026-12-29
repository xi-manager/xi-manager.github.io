/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { CSP } from './src/direct/csp';

// Build output goes to app/web/dist (served by app/server).
// Dev: /api is proxied to the BFF (PORT 8787 by default); with VITE_MOCK=1 no backend is needed.
export default defineConfig(({ mode }) => ({
  // GitHub Pages serves the app from /<repo>/: build with VITE_BASE=/<repo>/ . At a host's root the default '/' is right.
  base: process.env.VITE_BASE || '/',
  // `vite build --mode direct` = the public, no-server build: the app answers its own /api calls in the browser (src/direct).
  define: { 'import.meta.env.VITE_DIRECT': JSON.stringify(mode === 'direct' ? '1' : '0') },
  plugins: [
    react(),
    // the no-server build ships a strict CSP as the FIRST element of <head> (only for `vite build`, never for the dev server)
    {
      name: 'xim-csp',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler: (html: string) => (mode === 'direct' ? html.replace(/<head>/, `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`) : html),
      },
    },
  ],
  build: { outDir: 'dist', sourcemap: false, target: 'es2020' },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: { '/api': { target: process.env.BFF_URL || 'http://127.0.0.1:8787', changeOrigin: false } },
  },
  test: {
    environment: 'jsdom',
    globals: false,
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
}));
