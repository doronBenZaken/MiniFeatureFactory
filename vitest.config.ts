import { defineConfig } from 'vitest/config';

// Tests for the factory itself. Each starter app under apps/ has its own Vitest setup.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 60_000,
  },
});
