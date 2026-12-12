/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serwuje aplikację pod https://zlenczyk.github.io/PDF-Insight/
export default defineConfig({
  base: '/PDF-Insight/',
  plugins: [react()],
  test: {
    include: ['src/**/*.test.ts', 'worker/**/*.test.ts'],
    environment: 'node',
    // The on-disk module cache got corrupted locally (all suites failed with "reading 'config'").
    fsModuleCache: false,
  },
});
