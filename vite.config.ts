/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const devWithoutCsp = {
  name: 'dev-without-csp',
  apply: 'serve',
  transformIndexHtml: (html: string) =>
    html.replace(/\s*<meta\s+http-equiv="Content-Security-Policy"[^>]*>/, ''),
} as const;

// GitHub Pages serves the app at https://zlenczyk.github.io/PDF-Insight/
export default defineConfig({
  base: '/PDF-Insight/',
  plugins: [react(), devWithoutCsp],
  test: {
    include: ['src/**/*.test.ts', 'worker/**/*.test.ts'],
    environment: 'node',
    // The on-disk module cache got corrupted locally (all suites failed with "reading 'config'").
    fsModuleCache: false,
  },
});
