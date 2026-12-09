import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Served from https://scolo1988.github.io/scottzdotz/
export default defineConfig({
  base: '/scottzdotz/',
  plugins: [react()],
  worker: { format: 'es' },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
