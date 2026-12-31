import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The office page is static. Live state and chat come from the Mastra server started by `pnpm dev`.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 4120,
    proxy: { '/office': { target: process.env.MASTRA_URL ?? 'http://localhost:4111', changeOrigin: true } },
  },
  build: { chunkSizeWarningLimit: 1200 },
  test: { include: ['tests/**/*.test.ts'] },
});
