import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts'],
    // Whole fights and servers that start again take their time when every core is busy; the usual 5 seconds are for a test that hangs.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
