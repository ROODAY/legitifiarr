import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Mirrors tsconfig "paths"; the dev server does not read them.
  resolve: { alias: { '@server': fileURLToPath(new URL('../server/src', import.meta.url)) } },
  // LEGITIFIARR_API points the dev server at another backend, e.g. http://localhost:9595.
  server: { proxy: { '/api': process.env.LEGITIFIARR_API ?? 'http://localhost:9393' } },
  test: { include: ['src/**/*.test.ts'] },
});
